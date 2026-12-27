use std::fs;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{mpsc, Mutex};

const CAPTION_WORKER_PY: &str = include_str!("../../sidecar/caption_worker.py");
const MAX_WORKER_LINE_BYTES: usize = 64 * 1024;

#[derive(Debug, PartialEq, Eq)]
enum WorkerEvent {
    Caption {
        confirmed: String,
        live: String,
        text: String,
    },
    Clear,
    Status {
        state: String,
        device: String,
        ready: bool,
    },
    Error {
        message: String,
    },
    Ignore,
}

fn classify_worker_event(line: &str) -> WorkerEvent {
    if line.len() > MAX_WORKER_LINE_BYTES {
        return WorkerEvent::Ignore;
    }
    let Ok(val) = serde_json::from_str::<serde_json::Value>(line) else {
        return WorkerEvent::Ignore;
    };
    match val.get("type").and_then(|v| v.as_str()) {
        Some("caption") => {
            if let Some(text) = val.get("text").and_then(|v| v.as_str()) {
                WorkerEvent::Caption {
                    confirmed: val
                        .get("confirmed")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    live: val
                        .get("live")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    text: text.to_string(),
                }
            } else {
                WorkerEvent::Ignore
            }
        }
        Some("clear") => WorkerEvent::Clear,
        Some("status") => {
            let state = val
                .get("state")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let device = val
                .get("device")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            WorkerEvent::Status {
                ready: state == "ready",
                state,
                device,
            }
        }
        Some("error") => WorkerEvent::Error {
            message: val
                .get("message")
                .and_then(|v| v.as_str())
                .unwrap_or("Caption error")
                .to_string(),
        },
        _ => WorkerEvent::Ignore,
    }
}

struct CaptionProc {
    child: Child,
    pcm_tx: mpsc::Sender<Vec<u8>>,
    model: String,
}

pub struct CaptionManager {
    lifecycle_mu: Mutex<()>,
    active: Mutex<Option<CaptionProc>>,
    gen: Arc<AtomicU64>,
    ready: Arc<AtomicBool>,
}

impl Default for CaptionManager {
    fn default() -> Self {
        Self::new()
    }
}

impl CaptionManager {
    pub fn new() -> Self {
        Self {
            lifecycle_mu: Mutex::new(()),
            active: Mutex::new(None),
            gen: Arc::new(AtomicU64::new(0)),
            ready: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn resolve_python_path() -> Option<PathBuf> {
        let local = dirs::data_local_dir()?;
        let p = local.join("VibeTV").join("captions-venv").join("Scripts").join("python.exe");
        if p.exists() {
            Some(p)
        } else {
            None
        }
    }

    fn worker_dir() -> Result<PathBuf, String> {
        let local = dirs::data_local_dir()
            .ok_or_else(|| "LOCALAPPDATA directory unavailable".to_string())?;
        let base = local.join("VibeTV");
        fs::create_dir_all(&base).map_err(|e| e.to_string())?;
        Ok(base)
    }

    fn ensure_worker_script() -> Result<(PathBuf, PathBuf), String> {
        let base = Self::worker_dir()?;
        let script = base.join("caption_worker.py");
        if let Ok(meta) = fs::symlink_metadata(&script) {
            if meta.file_type().is_symlink() {
                return Err("Refusing to write caption worker to a symlink".to_string());
            }
        }
        fs::write(&script, CAPTION_WORKER_PY).map_err(|e| e.to_string())?;
        let reset_file = base.join("caption_reset.sig");
        Ok((script, reset_file))
    }

    pub fn signal_reset(&self) {
        if let Ok(base) = Self::worker_dir() {
            let sig = base.join("caption_reset.sig");
            if let Ok(meta) = fs::symlink_metadata(&sig) {
                if meta.file_type().is_symlink() {
                    return;
                }
            }
            let _ = fs::write(&sig, b"1");
        }
    }

    pub async fn start(&self, app: AppHandle, model: String) -> Result<String, String> {
        let clean_model = match model.trim() {
            "base.en" | "tiny.en" | "small.en" | "distil-small.en" | "distil-medium.en" | "medium.en" | "large-v3-turbo" => {
                model.trim().to_string()
            }
            _ => "distil-medium.en".to_string(),
        };

        let _lg = self.lifecycle_mu.lock().await;
        let old = {
            let mut guard = self.active.lock().await;
            if let Some(existing) = guard.as_mut() {
                let alive = matches!(existing.child.try_wait(), Ok(None));
                if alive && existing.model == clean_model {
                    let st = if self.ready.load(Ordering::SeqCst) { "ready" } else { "loading" };
                    let _ = app.emit("vibetv://caption-status", &serde_json::json!({ "state": st }));
                    return Ok(clean_model);
                }
            }
            self.ready.store(false, Ordering::SeqCst);
            guard.take()
        };
        if let Some(mut prev) = old {
            drop(prev.pcm_tx);
            let _ = prev.child.kill().await;
            let _ = prev.child.wait().await;
        }

        let Some(python_exe) = Self::resolve_python_path() else {
            return Err("AI Caption engine not installed at %LOCALAPPDATA%\\VibeTV\\captions-venv".to_string());
        };
        let (script, reset_file) = Self::ensure_worker_script()?;
        let _ = fs::remove_file(&reset_file);

        let mut cmd = Command::new(&python_exe);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(0x08000000);
        let mut child = cmd
            .args([
                "-E",
                "-s",
                "-u",
                script.to_string_lossy().as_ref(),
                "--model",
                &clean_model,
                "--threads",
                "6",
                "--reset-file",
                reset_file.to_string_lossy().as_ref(),
            ])
            .env("PYTHONUNBUFFERED", "1")
            .env("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("Failed starting AI Caption worker: {e}"))?;

        let Some(mut stdin) = child.stdin.take() else {
            let _ = child.kill().await;
            return Err("Caption worker stdin unavailable".to_string());
        };
        let Some(stdout) = child.stdout.take() else {
            let _ = child.kill().await;
            return Err("Caption worker stdout unavailable".to_string());
        };
        let stderr = child.stderr.take();

        let (pcm_tx, mut pcm_rx) = mpsc::channel::<Vec<u8>>(64);

        // Writer task: streams raw 16kHz mono s16le PCM to Python stdin cleanly
        tokio::spawn(async move {
            while let Some(chunk) = pcm_rx.recv().await {
                if stdin.write_all(&chunk).await.is_err() {
                    break;
                }
            }
        });

        // Drain stderr continuously into a bounded tail buffer (prevents pipe deadlock on verbose CUDA/HF warnings)
        let stderr_tail = Arc::new(std::sync::Mutex::new(String::new()));
        if let Some(mut err_pipe) = stderr {
            let tail_ref = stderr_tail.clone();
            tokio::spawn(async move {
                use tokio::io::AsyncReadExt;
                let mut buf = [0u8; 512];
                while let Ok(n) = err_pipe.read(&mut buf).await {
                    if n == 0 {
                        break;
                    }
                    let chunk = String::from_utf8_lossy(&buf[..n]);
                    if let Ok(mut g) = tail_ref.lock() {
                        g.push_str(&chunk);
                        if g.len() > 1024 {
                            let trim = g.len() - 1024;
                            let mut cut = trim;
                            while cut < g.len() && !g.is_char_boundary(cut) {
                                cut += 1;
                            }
                            g.drain(..cut);
                        }
                    }
                }
            });
        }

        // Reader task: emits JSON-line caption events straight to the WebView2 UI
        let my_gen = self.gen.fetch_add(1, Ordering::SeqCst) + 1;
        let gen_ref = self.gen.clone();
        let ready_ref = self.ready.clone();
        let app_c = app.clone();
        let tail_for_reader = stderr_tail.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            let mut saw_error = false;
            while let Ok(Some(line)) = lines.next_line().await {
                if gen_ref.load(Ordering::SeqCst) != my_gen {
                    break;
                }
                match classify_worker_event(&line) {
                    WorkerEvent::Caption {
                        confirmed,
                        live,
                        text,
                    } => {
                        let safe = serde_json::json!({
                            "confirmed": confirmed,
                            "live": live,
                            "text": text,
                        });
                        let _ = app_c.emit("vibetv://caption", &safe);
                    }
                    WorkerEvent::Clear => {
                        let _ = app_c.emit("vibetv://caption-clear", true);
                    }
                    WorkerEvent::Status {
                        state,
                        device,
                        ready,
                    } => {
                        if ready {
                            ready_ref.store(true, Ordering::SeqCst);
                        }
                        let safe = serde_json::json!({
                            "state": state,
                            "device": device,
                        });
                        let _ = app_c.emit("vibetv://caption-status", &safe);
                    }
                    WorkerEvent::Error { message } => {
                        saw_error = true;
                        let safe = serde_json::json!({ "message": message });
                        let _ = app_c.emit("vibetv://caption-status", &safe);
                    }
                    WorkerEvent::Ignore => {}
                }
            }
            if gen_ref.load(Ordering::SeqCst) == my_gen {
                ready_ref.store(false, Ordering::SeqCst);
                let _ = app_c.emit("vibetv://caption-clear", true);
                if !saw_error {
                    let snippet = tail_for_reader
                        .lock()
                        .ok()
                        .map(|s| s.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("").trim().to_string())
                        .unwrap_or_default();
                    let msg = if snippet.is_empty() {
                        "Caption engine exited unexpectedly — toggle V to retry".to_string()
                    } else {
                        let short: String = snippet.chars().take(160).collect();
                        format!("Caption engine stopped: {short}")
                    };
                    let _ = app_c.emit("vibetv://caption-status", &serde_json::json!({ "message": msg }));
                }
            }
        });

        *self.active.lock().await = Some(CaptionProc {
            child,
            pcm_tx,
            model: clean_model.clone(),
        });
        Ok(clean_model)
    }

    pub async fn stop(&self, app: Option<&AppHandle>) {
        let _lg = self.lifecycle_mu.lock().await;
        self.gen.fetch_add(1, Ordering::SeqCst);
        self.ready.store(false, Ordering::SeqCst);
        let old = self.active.lock().await.take();
        if let Some(mut p) = old {
            drop(p.pcm_tx);
            let _ = p.child.kill().await;
            let _ = p.child.wait().await;
        }
        if let Some(a) = app {
            let _ = a.emit("vibetv://caption-clear", true);
        }
    }

    pub fn push_pcm(&self, chunk: Vec<u8>) -> bool {
        // Drop startup audio burst until Whisper finishes loading the model
        if !self.ready.load(Ordering::SeqCst) {
            return false;
        }
        let Ok(guard) = self.active.try_lock() else {
            return false;
        };
        if let Some(p) = guard.as_ref() {
            // Non-blocking try_send drops oldest burst gracefully instead of stalling audio playback!
            return p.pcm_tx.try_send(chunk).is_ok();
        }
        false
    }

    pub async fn is_running(&self) -> bool {
        let mut guard = self.active.lock().await;
        match guard.as_mut() {
            Some(p) => matches!(p.child.try_wait(), Ok(None)),
            None => false,
        }
    }
}

pub type SharedCaptionManager = Arc<CaptionManager>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_utf8_caption_status_error_and_clear_events() {
        assert_eq!(
            classify_worker_event(
                r#"{"type":"caption","confirmed":"Namaste duniya","live":"bharat","text":"Namaste duniya bharat"}"#
            ),
            WorkerEvent::Caption {
                confirmed: "Namaste duniya".to_string(),
                live: "bharat".to_string(),
                text: "Namaste duniya bharat".to_string(),
            }
        );
        assert_eq!(
            classify_worker_event(r#"{"type":"status","state":"ready","device":"cuda"}"#),
            WorkerEvent::Status {
                state: "ready".to_string(),
                device: "cuda".to_string(),
                ready: true,
            }
        );
        assert_eq!(
            classify_worker_event(r#"{"type":"status","state":"loading","device":"cpu"}"#),
            WorkerEvent::Status {
                state: "loading".to_string(),
                device: "cpu".to_string(),
                ready: false,
            }
        );
        assert_eq!(
            classify_worker_event(r#"{"type":"error"}"#),
            WorkerEvent::Error {
                message: "Caption error".to_string(),
            }
        );
        assert_eq!(classify_worker_event(r#"{"type":"clear"}"#), WorkerEvent::Clear);
    }

    #[test]
    fn ignores_malformed_and_oversized_worker_lines() {
        assert_eq!(classify_worker_event("CUDA warning: non-json line"), WorkerEvent::Ignore);
        assert_eq!(classify_worker_event(r#"{"type":"caption"}"#), WorkerEvent::Ignore);
        let huge = "a".repeat(MAX_WORKER_LINE_BYTES + 1);
        assert_eq!(classify_worker_event(&huge), WorkerEvent::Ignore);
    }
}
