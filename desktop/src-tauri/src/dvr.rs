use chrono::Local;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::io::AsyncWriteExt;
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

use crate::store::{AppStore, DvrRecording, USER_AGENT};

pub fn resolve_ffmpeg_path() -> String {
    let win_default = PathBuf::from(r"C:\ffmpeg\bin\ffmpeg.exe");
    if win_default.exists() {
        return win_default.to_string_lossy().to_string();
    }
    "ffmpeg".to_string()
}

pub fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').to_string();
    let capped: String = trimmed.chars().take(72).collect();
    if capped.is_empty() {
        "VibeTV Recording".to_string()
    } else {
        capped
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveDvrStatus {
    pub is_recording: bool,
    pub id: Option<String>,
    pub channel_id: Option<i32>,
    pub channel_name: Option<String>,
    pub show_title: Option<String>,
    pub elapsed_sec: u64,
    pub file_path: Option<String>,
}

struct RunningRecording {
    meta: DvrRecording,
    started_at_ms: i64,
    child: Child,
    schedule_id: Option<String>,
}

pub struct DvrManager {
    pub ffmpeg_path: String,
    pub store: Arc<AppStore>,
    active: Mutex<Option<RunningRecording>>,
    timeshift: Mutex<Option<Child>>,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

impl DvrManager {
    pub fn new(store: Arc<AppStore>, ffmpeg_path: String) -> Self {
        Self {
            ffmpeg_path,
            store,
            active: Mutex::new(None),
            timeshift: Mutex::new(None),
        }
    }

    pub async fn status(&self) -> ActiveDvrStatus {
        let g = self.active.lock().await;
        if let Some(r) = g.as_ref() {
            let elapsed = ((now_ms() - r.started_at_ms).max(0) / 1000) as u64;
            ActiveDvrStatus {
                is_recording: true,
                id: Some(r.meta.id.clone()),
                channel_id: Some(r.meta.channel_id),
                channel_name: Some(r.meta.channel_name.clone()),
                show_title: Some(r.meta.show_title.clone()),
                elapsed_sec: elapsed,
                file_path: Some(r.meta.file_path.clone()),
            }
        } else {
            ActiveDvrStatus {
                is_recording: false,
                id: None,
                channel_id: None,
                channel_name: None,
                show_title: None,
                elapsed_sec: 0,
                file_path: None,
            }
        }
    }

    pub async fn is_recording(&self) -> bool {
        self.active.lock().await.is_some()
    }

    /// Starts recording a live broadcast straight to plain .mp4 in Videos\VibeTV (zero CPU re-encode!).
    pub async fn start_recording(
        &self,
        channel_id: i32,
        channel_name: String,
        stream_url: String,
        show_title: String,
        retention_mode: String,
        max_duration_sec: u64,
        schedule_id: Option<String>,
    ) -> Result<ActiveDvrStatus, String> {
        // Stop any existing recording cleanly first
        if self.is_recording().await {
            let _ = self.stop_recording().await;
        }

        let settings = self.store.load_settings();
        let dir = self.store.resolve_dvr_dir(&settings);
        let stamp = Local::now().format("%Y-%m-%d %H-%M").to_string();
        let safe_title = sanitize_filename(&show_title);
        let mut out_path = dir.join(format!("{safe_title} - {stamp}.mp4"));
        let mut idx = 2;
        while out_path.exists() {
            out_path = dir.join(format!("{safe_title} - {stamp} ({idx}).mp4"));
            idx += 1;
        }

        let dur = max_duration_sec.clamp(30, 14_400);
        let mut cmd = Command::new(&self.ffmpeg_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
        let child = cmd
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-user_agent",
                USER_AGENT,
                "-reconnect",
                "1",
                "-reconnect_streamed",
                "1",
                "-reconnect_delay_max",
                "5",
                "-i",
                &stream_url,
                "-t",
                &dur.to_string(),
                "-c",
                "copy",
                "-bsf:a",
                "aac_adtstoasc",
                "-movflags",
                "+faststart",
                out_path.to_string_lossy().as_ref(),
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("Failed starting FFmpeg ({}): {e}", self.ffmpeg_path))?;

        let id = uuid::Uuid::new_v4().to_string();
        let started = now_ms();
        let meta = DvrRecording {
            id: id.clone(),
            channel_id,
            channel_name: channel_name.clone(),
            show_title: show_title.clone(),
            file_path: out_path.to_string_lossy().to_string(),
            size_bytes: 0,
            duration_sec: 0,
            created_at: started,
            retention_mode,
            watched: false,
        };

        let mut g = self.active.lock().await;
        *g = Some(RunningRecording {
            meta,
            started_at_ms: started,
            child,
            schedule_id,
        });
        drop(g);

        Ok(self.status().await)
    }

    /// Gracefully stops FFmpeg (writes 'q' to stdin so MP4 moov header finalizes cleanly for VLC & VibeTV!).
    pub async fn stop_recording(&self) -> Result<Option<DvrRecording>, String> {
        let running = self.active.lock().await.take();
        let Some(mut r) = running else {
            return Ok(None);
        };

        if let Some(mut stdin) = r.child.stdin.take() {
            let _ = stdin.write_all(b"q\n").await;
            let _ = stdin.flush().await;
        }
        let waited = tokio::time::timeout(std::time::Duration::from_secs(6), r.child.wait()).await;
        if waited.is_err() {
            let _ = r.child.kill().await;
        }

        let elapsed_sec = ((now_ms() - r.started_at_ms).max(0) / 1000) as u64;
        let path = PathBuf::from(&r.meta.file_path);
        let size_bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);

        if size_bytes < 1024 {
            let _ = fs::remove_file(&path);
            if let Some(sid) = r.schedule_id {
                self.mark_schedule_status(&sid, "FAILED", None);
            }
            return Ok(None);
        }

        let mut saved = r.meta;
        saved.size_bytes = size_bytes;
        saved.duration_sec = elapsed_sec.max(1);

        let mut list = self.store.load_recordings();
        list.insert(0, saved.clone());
        let _ = self.store.save_recordings(&list);

        if let Some(sid) = r.schedule_id {
            self.mark_schedule_status(&sid, "COMPLETED", Some(saved.id.clone()));
        }

        self.run_storage_janitor();
        Ok(Some(saved))
    }

    fn mark_schedule_status(&self, schedule_id: &str, status: &str, rec_id: Option<String>) {
        let list: Vec<_> = self
            .store
            .load_scheduled()
            .into_iter()
            .map(|mut s| {
                if s.id == schedule_id {
                    s.status = status.to_string();
                    if rec_id.is_some() {
                        s.recording_id = rec_id.clone();
                    }
                }
                s
            })
            .collect();
        let _ = self.store.save_scheduled(&list);
    }

    /// Starts rolling 30-min Live TV Pause buffer (450 x 4s segments in %APPDATA%\VibeTV\timeshift\).
    pub async fn start_timeshift(&self, stream_url: &str) -> Result<(), String> {
        self.stop_timeshift().await;
        let dir = self.store.timeshift_dir();
        let playlist = dir.join("live.m3u8");
        let seg_pattern = dir.join("seg_%04d.ts");

        let mut cmd = Command::new(&self.ffmpeg_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(0x08000000);
        let child = cmd
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-user_agent",
                USER_AGENT,
                "-reconnect",
                "1",
                "-reconnect_streamed",
                "1",
                "-i",
                stream_url,
                "-c",
                "copy",
                "-f",
                "hls",
                "-hls_time",
                "4",
                "-hls_list_size",
                "450", // 450 * 4s = 30 minutes rolling window
                "-hls_flags",
                "delete_segments+append_list+omit_endlist",
                "-hls_segment_filename",
                seg_pattern.to_string_lossy().as_ref(),
                playlist.to_string_lossy().as_ref(),
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("Timeshift FFmpeg failed: {e}"))?;

        *self.timeshift.lock().await = Some(child);
        Ok(())
    }

    pub async fn stop_timeshift(&self) {
        if let Some(mut c) = self.timeshift.lock().await.take() {
            let _ = c.kill().await;
            let _ = c.wait().await;
        }
        let dir = self.store.timeshift_dir();
        if let Ok(entries) = fs::read_dir(&dir) {
            for e in entries.flatten() {
                let _ = fs::remove_file(e.path());
            }
        }
    }

    pub fn delete_recording(&self, id: &str) -> Result<(), String> {
        let list = self.store.load_recordings();
        if let Some(rec) = list.iter().find(|r| r.id == id) {
            let _ = fs::remove_file(Path::new(&rec.file_path));
        }
        let remaining: Vec<_> = list.into_iter().filter(|r| r.id != id).collect();
        self.store.save_recordings(&remaining)
    }

    /// Enforces 7d Watch Later / 2h TEMP expiry + storage cap (5/10/20 GB; 0 = Unlimited).
    /// Always preserves PINNED items and deletes oldest watched items first.
    pub fn run_storage_janitor(&self) -> u64 {
        let settings = self.store.load_settings();
        let now = now_ms();
        let mut list = self.store.load_recordings();
        let mut freed: u64 = 0;

        // 1. Remove missing files & expired non-pinned items
        list.retain(|rec| {
            let p = Path::new(&rec.file_path);
            if !p.exists() {
                return false;
            }
            if rec.retention_mode == "PINNED" {
                return true;
            }
            let age_ms = (now - rec.created_at).max(0);
            let max_age_ms = if rec.retention_mode == "TEMP_2H" {
                2 * 3600 * 1000
            } else {
                7 * 24 * 3600 * 1000
            };
            if age_ms > max_age_ms {
                freed += rec.size_bytes;
                let _ = fs::remove_file(p);
                false
            } else {
                true
            }
        });

        // 2. Enforce storage cap (0 = Unlimited)
        if settings.dvr_budget_gb > 0 {
            let cap_bytes = (settings.dvr_budget_gb as u64) * 1024 * 1024 * 1024;
            let mut total: u64 = list.iter().map(|r| r.size_bytes).sum();
            if total > cap_bytes {
                // Sort candidate indices: watched first, then oldest
                let mut indices: Vec<usize> = list
                    .iter()
                    .enumerate()
                    .filter(|(_, r)| r.retention_mode != "PINNED")
                    .map(|(i, _)| i)
                    .collect();
                indices.sort_by_key(|&i| (!list[i].watched, list[i].created_at));

                let mut to_remove = std::collections::HashSet::new();
                for i in indices {
                    if total <= cap_bytes {
                        break;
                    }
                    let _ = fs::remove_file(Path::new(&list[i].file_path));
                    total = total.saturating_sub(list[i].size_bytes);
                    freed += list[i].size_bytes;
                    to_remove.insert(i);
                }
                let mut idx = 0;
                list.retain(|_| {
                    let keep = !to_remove.contains(&idx);
                    idx += 1;
                    keep
                });
            }
        }

        let _ = self.store.save_recordings(&list);
        freed
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_windows_filenames() {
        assert_eq!(sanitize_filename("Wild: India/4K? *Live*"), "Wild- India-4K- -Live-");
        assert_eq!(sanitize_filename("   "), "VibeTV Recording");
    }
}
