use std::fs;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{mpsc, Mutex};

const CAPTION_WORKER_PY: &str = include_str!("../../sidecar/caption_worker.py");

struct CaptionProc {
    child: Child,
    pcm_tx: mpsc::Sender<Vec<u8>>,
    model: String,
}

pub struct CaptionManager {
    active: Mutex<Option<CaptionProc>>,
}

impl CaptionManager {
    pub fn new() -> Self {
        Self {
            active: Mutex::new(None),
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

    fn ensure_worker_script() -> Result<PathBuf, String> {
        let base = dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("VibeTV");
        fs::create_dir_all(&base).map_err(|e| e.to_string())?;
        let script = base.join("caption_worker.py");
        fs::write(&script, CAPTION_WORKER_PY).map_err(|e| e.to_string())?;
        Ok(script)
    }

    pub async fn start(&self, app: AppHandle, model: String) -> Result<String, String> {
        let clean_model = match model.trim() {
            "base.en" | "tiny.en" | "small.en" | "distil-small.en" | "distil-medium.en" | "medium.en" | "large-v3-turbo" => {
                model.trim().to_string()
            }
            _ => "distil-medium.en".to_string(),
        };

        let mut guard = self.active.lock().await;
        if let Some(existing) = guard.as_mut() {
            let alive = matches!(existing.child.try_wait(), Ok(None));
            if alive && existing.model == clean_model {
                return Ok(clean_model);
            }
            let _ = existing.child.kill().await;
            let _ = existing.child.wait().await;
            *guard = None;
        }

        let Some(python_exe) = Self::resolve_python_path() else {
            return Err("AI Caption engine not installed at %LOCALAPPDATA%\\VibeTV\\captions-venv".to_string());
        };
        let script = Self::ensure_worker_script()?;

        let mut cmd = Command::new(&python_exe);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(0x08000000);
        let mut child = cmd
            .args([
                "-u",
                script.to_string_lossy().as_ref(),
                "--model",
                &clean_model,
                "--threads",
                "6",
            ])
            .env("PYTHONUNBUFFERED", "1")
            .env("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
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

        let (pcm_tx, mut pcm_rx) = mpsc::channel::<Vec<u8>>(64);

        // Writer task: streams raw 16kHz mono s16le PCM to Python stdin cleanly
        tokio::spawn(async move {
            while let Some(chunk) = pcm_rx.recv().await {
                if stdin.write_all(&chunk).await.is_err() {
                    break;
                }
            }
        });

        // Reader task: emits JSON-line caption events straight to the WebView2 UI
        let app_c = app.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let Ok(val) = serde_json::from_str::<serde_json::Value>(&line) else {
                    continue;
                };
                match val.get("type").and_then(|v| v.as_str()) {
                    Some("caption") => {
                        if val.get("text").and_then(|v| v.as_str()).is_some() {
                            let _ = app_c.emit("vibetv://caption", &val);
                        }
                    }
                    Some("clear") => {
                        let _ = app_c.emit("vibetv://caption-clear", true);
                    }
                    Some("status") => {
                        let _ = app_c.emit("vibetv://caption-status", &val);
                    }
                    Some("error") => {
                        let _ = app_c.emit("vibetv://caption-status", &val);
                    }
                    _ => {}
                }
            }
            let _ = app_c.emit("vibetv://caption-clear", true);
        });

        *guard = Some(CaptionProc {
            child,
            pcm_tx,
            model: clean_model.clone(),
        });
        Ok(clean_model)
    }

    pub async fn stop(&self, app: Option<&AppHandle>) {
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

    pub async fn push_pcm(&self, chunk: Vec<u8>) -> bool {
        let tx = {
            let guard = self.active.lock().await;
            guard.as_ref().map(|p| p.pcm_tx.clone())
        };
        if let Some(sender) = tx {
            // Non-blocking try_send drops oldest burst gracefully instead of stalling audio playback!
            return sender.try_send(chunk).is_ok();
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
