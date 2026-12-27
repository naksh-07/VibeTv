use chrono::Local;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::io::AsyncWriteExt;
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;

use crate::store::{is_safe_dvr_file_path, AppStore, DvrRecording, USER_AGENT};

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
        .filter(|c| !c.is_control())
        .map(|c| match c {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').to_string();
    let capped: String = trimmed.chars().take(72).collect();
    if capped.is_empty() {
        return "VibeTV Recording".to_string();
    }
    // Prefix Windows reserved DOS device names (CON, PRN, AUX, NUL, COM1-9, LPT1-9)
    let upper = capped.split('.').next().unwrap_or("").to_uppercase();
    let reserved = matches!(
        upper.as_str(),
        "CON" | "PRN" | "AUX" | "NUL"
            | "COM1" | "COM2" | "COM3" | "COM4" | "COM5" | "COM6" | "COM7" | "COM8" | "COM9"
            | "LPT1" | "LPT2" | "LPT3" | "LPT4" | "LPT5" | "LPT6" | "LPT7" | "LPT8" | "LPT9"
    );
    if reserved {
        format!("_{capped}")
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

pub struct StartRecordingParams {
    pub channel_id: i32,
    pub channel_name: String,
    pub stream_url: String,
    pub show_title: String,
    pub retention_mode: String,
    pub max_duration_sec: u64,
    pub schedule_id: Option<String>,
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
    lifecycle_mu: Mutex<()>,
    timeshift_mu: Mutex<()>,
    active: Mutex<Option<RunningRecording>>,
    timeshift: Mutex<Option<Child>>,
    app_handle: std::sync::Mutex<Option<AppHandle>>,
    proxy_endpoint: std::sync::Mutex<Option<(u16, String)>>,
    quitting: std::sync::Mutex<Option<Arc<AtomicBool>>>,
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
            lifecycle_mu: Mutex::new(()),
            timeshift_mu: Mutex::new(()),
            active: Mutex::new(None),
            timeshift: Mutex::new(None),
            app_handle: std::sync::Mutex::new(None),
            proxy_endpoint: std::sync::Mutex::new(None),
            quitting: std::sync::Mutex::new(None),
        }
    }

    pub fn set_app_handle(&self, app: AppHandle) {
        if let Ok(mut g) = self.app_handle.lock() {
            *g = Some(app);
        }
    }

    pub fn set_proxy_endpoint(&self, port: u16, token: String) {
        if let Ok(mut g) = self.proxy_endpoint.lock() {
            *g = Some((port, token));
        }
    }

    pub fn set_quitting(&self, quitting: Arc<AtomicBool>) {
        if let Ok(mut g) = self.quitting.lock() {
            *g = Some(quitting);
        }
    }

    fn is_quitting(&self) -> bool {
        self.quitting
            .lock()
            .ok()
            .and_then(|g| g.as_ref().map(|a| a.load(Ordering::SeqCst)))
            .unwrap_or(false)
    }

    fn proxied_input_url(&self, raw_url: &str) -> Result<String, String> {
        if !crate::proxy::is_safe_remote_url(raw_url) {
            return Err("Blocked or invalid stream URL".to_string());
        }
        let ep = self.proxy_endpoint.lock().ok().and_then(|g| g.clone());
        match ep {
            Some((port, token)) => Ok(crate::proxy::proxy_url_for(port, &token, raw_url)),
            None => Err("Local proxy not ready".to_string()),
        }
    }

    pub fn clear_timeshift_dir(&self) {
        let dir = self.store.timeshift_dir();
        if let Ok(entries) = fs::read_dir(&dir) {
            for e in entries.flatten() {
                let _ = fs::remove_file(e.path());
            }
        }
    }

    fn finalize_record_meta(&self, mut meta: DvrRecording, started_at_ms: i64, schedule_id: Option<String>) -> Option<DvrRecording> {
        let elapsed_sec = ((now_ms() - started_at_ms).max(0) / 1000) as u64;
        let path = PathBuf::from(&meta.file_path);
        let size_bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);

        if size_bytes < 1024 {
            let _ = fs::remove_file(&path);
            if let Some(sid) = schedule_id {
                self.mark_schedule_status(&sid, "FAILED", None);
            }
            return None;
        }

        meta.size_bytes = size_bytes;
        meta.duration_sec = elapsed_sec.max(1);
        let saved = meta.clone();
        let _ = self.store.update_recordings(|list| {
            list.retain(|x| x.id != saved.id);
            list.insert(0, saved.clone());
        });
        if let Some(sid) = schedule_id {
            self.mark_schedule_status(&sid, "COMPLETED", Some(saved.id.clone()));
        }
        self.run_storage_janitor();
        Some(saved)
    }

    /// Reaps any finished/crashed FFmpeg child cleanly so status() and tray never stay stuck "recording".
    async fn reap_if_exited(&self) -> Option<DvrRecording> {
        let exited = {
            let mut g = self.active.lock().await;
            let is_done = match g.as_mut() {
                Some(r) => matches!(r.child.try_wait(), Ok(Some(_)) | Err(_)),
                None => false,
            };
            if is_done {
                g.take()
            } else {
                None
            }
        };
        let r = exited?;
        let show_title = r.meta.show_title.clone();
        let ch_name = r.meta.channel_name.clone();
        let saved = self.finalize_record_meta(r.meta, r.started_at_ms, r.schedule_id);
        let app_opt = self.app_handle.lock().ok().and_then(|g| g.clone());
        if let Some(app) = app_opt {
            // Re-check active recording under lock so we never clobber a newly started recording's tray/UI state
            if self.active.lock().await.is_none() {
                crate::update_tray_dvr_state(&app, false, None);
                let _ = app.emit("vibetv://dvr-changed", false);
            }
            if let Some(rec) = &saved {
                let _ = app
                    .notification()
                    .builder()
                    .title(format!("Saved: {}", rec.show_title))
                    .body(format!("{} · Saved to DVR folder", rec.channel_name))
                    .show();
            } else {
                let _ = app
                    .notification()
                    .builder()
                    .title(format!("Recording ended · {ch_name}"))
                    .body(format!("{show_title} stopped before enough data was captured"))
                    .show();
            }
        }
        saved
    }

    pub async fn status(&self) -> ActiveDvrStatus {
        let _ = self.reap_if_exited().await;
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
        let _ = self.reap_if_exited().await;
        self.active.lock().await.is_some()
    }

    /// Serialized via lifecycle_mu + kill_on_drop(true) so concurrent UI/Scheduler starts never leak zombie FFmpeg processes.
    pub async fn start_recording_if_idle(&self, req: StartRecordingParams) -> Result<ActiveDvrStatus, String> {
        self.start_recording_impl(req, false).await
    }

    pub async fn start_recording(&self, req: StartRecordingParams) -> Result<ActiveDvrStatus, String> {
        self.start_recording_impl(req, true).await
    }

    async fn start_recording_impl(
        &self,
        req: StartRecordingParams,
        allow_replace: bool,
    ) -> Result<ActiveDvrStatus, String> {
        let StartRecordingParams {
            channel_id,
            channel_name,
            stream_url,
            show_title,
            retention_mode,
            max_duration_sec,
            schedule_id,
        } = req;
        let _lg = self.lifecycle_mu.lock().await;
        if self.is_quitting() {
            return Err("App is shutting down".to_string());
        }
        if !allow_replace {
            let _ = self.reap_if_exited().await;
            if self.active.lock().await.is_some() {
                return Err("BUSY".to_string());
            }
        }
        let safe_input_url = self.proxied_input_url(&stream_url)?;
        if allow_replace {
            let _ = self.stop_recording_inner().await;
        }

        let settings = self.store.load_settings();
        let dir = self.store.ensure_dvr_dir_writable(&settings)?;
        let stamp = Local::now().format("%Y-%m-%d %H-%M").to_string();
        let safe_title = sanitize_filename(&show_title);
        // Use fragmented MP4 so even sudden power loss / crashes keep playable video up to the last keyframe!
        let mut out_path = dir.join(format!("{safe_title} - {stamp}.mp4"));
        let mut idx = 2;
        while out_path.exists() {
            out_path = dir.join(format!("{safe_title} - {stamp} ({idx}).mp4"));
            idx += 1;
        }

        let dur = max_duration_sec.clamp(30, 14_400);
        let mut cmd = Command::new(&self.ffmpeg_path);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(0x08000000);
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
                "-protocol_whitelist",
                "http,https,tcp,tls,crypto",
                "-i",
                &safe_input_url,
                "-t",
                &dur.to_string(),
                "-c",
                "copy",
                "-movflags",
                "frag_keyframe+empty_moov+default_base_moof",
                out_path.to_string_lossy().as_ref(),
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("Failed starting FFmpeg ({}): {e}", self.ffmpeg_path))?;

        let id = uuid::Uuid::new_v4().to_string();
        let started = now_ms();
        let meta = DvrRecording {
            id,
            channel_id,
            channel_name,
            show_title,
            file_path: out_path.to_string_lossy().to_string(),
            size_bytes: 0,
            duration_sec: 0,
            created_at: started,
            retention_mode,
            watched: false,
        };

        let status = ActiveDvrStatus {
            is_recording: true,
            id: Some(meta.id.clone()),
            channel_id: Some(meta.channel_id),
            channel_name: Some(meta.channel_name.clone()),
            show_title: Some(meta.show_title.clone()),
            elapsed_sec: 0,
            file_path: Some(meta.file_path.clone()),
        };

        *self.active.lock().await = Some(RunningRecording {
            meta,
            started_at_ms: started,
            child,
            schedule_id,
        });

        Ok(status)
    }

    async fn stop_recording_inner(&self) -> Result<Option<DvrRecording>, String> {
        let running = self.active.lock().await.take();
        let Some(mut r) = running else {
            return Ok(None);
        };

        if let Some(mut stdin) = r.child.stdin.take() {
            let _ = stdin.write_all(b"q\n").await;
            let _ = stdin.flush().await;
            drop(stdin);
        }
        let waited = tokio::time::timeout(std::time::Duration::from_secs(6), r.child.wait()).await;
        if waited.is_err() {
            let _ = r.child.kill().await;
            let _ = r.child.wait().await;
        }

        Ok(self.finalize_record_meta(r.meta, r.started_at_ms, r.schedule_id))
    }

    pub async fn stop_recording(&self) -> Result<Option<DvrRecording>, String> {
        let _lg = self.lifecycle_mu.lock().await;
        self.stop_recording_inner().await
    }

    fn mark_schedule_status(&self, schedule_id: &str, status: &str, rec_id: Option<String>) {
        let _ = self.store.update_scheduled(|list| {
            for s in list.iter_mut() {
                if s.id == schedule_id {
                    s.status = status.to_string();
                    if rec_id.is_some() {
                        s.recording_id = rec_id.clone();
                    }
                }
            }
        });
    }

    pub async fn start_timeshift(&self, stream_url: &str) -> Result<(), String> {
        let _tg = self.timeshift_mu.lock().await;
        if self.is_quitting() {
            return Err("App is shutting down".to_string());
        }
        let safe_input_url = self.proxied_input_url(stream_url)?;
        self.stop_timeshift_inner().await;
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
                "-protocol_whitelist",
                "http,https,tcp,tls,crypto",
                "-i",
                &safe_input_url,
                "-c",
                "copy",
                "-f",
                "hls",
                "-hls_time",
                "4",
                "-hls_list_size",
                "450",
                "-hls_flags",
                "delete_segments+omit_endlist+temp_file",
                "-hls_segment_filename",
                seg_pattern.to_string_lossy().as_ref(),
                playlist.to_string_lossy().as_ref(),
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("Timeshift FFmpeg failed: {e}"))?;

        *self.timeshift.lock().await = Some(child);
        Ok(())
    }

    async fn stop_timeshift_inner(&self) {
        if let Some(mut c) = self.timeshift.lock().await.take() {
            let _ = c.kill().await;
            let _ = c.wait().await;
        }
        self.clear_timeshift_dir();
    }

    pub async fn stop_timeshift(&self) {
        let _tg = self.timeshift_mu.lock().await;
        self.stop_timeshift_inner().await;
    }

    pub fn delete_recording(&self, id: &str) -> Result<(), String> {
        // Look up path first, verify containment inside dvr_dir, remove file OUTSIDE store.lock
        let settings = self.store.load_settings();
        let dvr_dir = self.store.resolve_dvr_dir(&settings);
        let file_path = self
            .store
            .load_recordings()
            .into_iter()
            .find(|r| r.id == id)
            .map(|r| r.file_path);
        if let Some(fp) = file_path {
            let p = Path::new(&fp);
            if is_safe_dvr_file_path(p, &dvr_dir) {
                if let Err(e) = fs::remove_file(p) {
                    if e.kind() != std::io::ErrorKind::NotFound {
                        return Err(format!("Cannot delete recording (file may be in use): {e}"));
                    }
                }
            }
        }
        self.store.update_recordings(|list| {
            list.retain(|r| r.id != id);
        })?;
        self.store.remove_dvr_bookmarks_for_ids(&[id.to_string()]);
        Ok(())
    }

    pub fn run_storage_janitor(&self) -> u64 {
        let settings = self.store.load_settings();
        let dvr_dir = self.store.resolve_dvr_dir(&settings);
        let now = now_ms();
        let mut freed: u64 = 0;
        let mut removed_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
        let mut updated_sizes: std::collections::HashMap<String, u64> = std::collections::HashMap::new();

        // Snapshot recordings and do ALL filesystem metadata/delete work OUTSIDE store.lock!
        let snapshot = self.store.load_recordings();
        let mut survivors: Vec<DvrRecording> = Vec::new();
        for mut rec in snapshot {
            let p = Path::new(&rec.file_path);
            if !is_safe_dvr_file_path(p, &dvr_dir) {
                let parent_reachable = p.parent().map(|d| d.exists()).unwrap_or(false);
                if !p.exists() && parent_reachable {
                    removed_ids.insert(rec.id.clone());
                }
                continue;
            }
            let Ok(meta) = fs::metadata(p) else {
                let parent_reachable = p.parent().map(|d| d.exists()).unwrap_or(false);
                if parent_reachable {
                    removed_ids.insert(rec.id.clone());
                }
                continue;
            };
            rec.size_bytes = meta.len();
            updated_sizes.insert(rec.id.clone(), rec.size_bytes);
            if rec.retention_mode == "PINNED" {
                survivors.push(rec);
                continue;
            }
            let age_ms = (now - rec.created_at).max(0);
            let max_age_ms = if rec.retention_mode == "TEMP_2H" {
                2 * 3600 * 1000
            } else {
                7 * 24 * 3600 * 1000
            };
            if age_ms > max_age_ms {
                match fs::remove_file(p) {
                    Ok(()) => {
                        freed = freed.saturating_add(rec.size_bytes);
                        removed_ids.insert(rec.id.clone());
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                        removed_ids.insert(rec.id.clone());
                    }
                    Err(_) => {
                        // Keep metadata when file is locked/in-use so user doesn't lose track of it
                        survivors.push(rec);
                    }
                }
            } else {
                survivors.push(rec);
            }
        }

        if settings.dvr_budget_gb > 0 {
            let cap_bytes = (settings.dvr_budget_gb as u64) * 1024 * 1024 * 1024;
            let mut total: u64 = survivors.iter().map(|r| r.size_bytes).sum();
            if total > cap_bytes {
                let mut candidates: Vec<(bool, i64, String, String, u64)> = survivors
                    .iter()
                    .filter(|r| r.retention_mode != "PINNED")
                    .map(|r| (!r.watched, r.created_at, r.id.clone(), r.file_path.clone(), r.size_bytes))
                    .collect();
                candidates.sort_by_key(|c| (c.0, c.1));
                for (_, _, id, fp, sz) in candidates {
                    if total <= cap_bytes {
                        break;
                    }
                    let p = Path::new(&fp);
                    if !is_safe_dvr_file_path(p, &dvr_dir) {
                        continue;
                    }
                    match fs::remove_file(p) {
                        Ok(()) => {
                            total = total.saturating_sub(sz);
                            freed = freed.saturating_add(sz);
                            removed_ids.insert(id);
                        }
                        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                            total = total.saturating_sub(sz);
                            removed_ids.insert(id);
                        }
                        Err(_) => {
                            // Keep locked file's metadata intact
                        }
                    }
                }
            }
        }

        if !removed_ids.is_empty() || !updated_sizes.is_empty() {
            let _ = self.store.update_recordings(|list| {
                list.retain(|r| !removed_ids.contains(&r.id));
                for r in list.iter_mut() {
                    if let Some(sz) = updated_sizes.get(&r.id) {
                        r.size_bytes = *sz;
                    }
                }
            });
        }
        if !removed_ids.is_empty() {
            let ids: Vec<String> = removed_ids.into_iter().collect();
            self.store.remove_dvr_bookmarks_for_ids(&ids);
        }
        let valid_ids: std::collections::HashSet<String> =
            self.store.load_recordings().into_iter().map(|r| r.id).collect();
        self.store.prune_orphan_dvr_bookmarks(&valid_ids);
        freed
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_windows_filenames_and_reserved_names() {
        assert_eq!(sanitize_filename("Wild: India/4K? *Live*"), "Wild- India-4K- -Live-");
        assert_eq!(sanitize_filename("CON"), "_CON");
        assert_eq!(sanitize_filename("nul.mp4"), "_nul.mp4");
        assert_eq!(sanitize_filename("   \r\n  "), "VibeTV Recording");
    }

    #[test]
    fn janitor_purges_temp_2h_keeps_pinned_and_cleans_orphan_bookmarks() {
        let base = std::env::temp_dir().join(format!("vibetv_dvr_test_{}", uuid::Uuid::new_v4()));
        let rec_dir = base.join("recs");
        fs::create_dir_all(&rec_dir).unwrap();
        let store = Arc::new(AppStore {
            data_dir: base.clone(),
            lock: std::sync::Mutex::new(()),
        });
        let settings = crate::store::AppSettings {
            dvr_dir: rec_dir.to_string_lossy().to_string(),
            dvr_budget_gb: 0,
            ..Default::default()
        };
        store.save_settings(&settings).unwrap();

        let expired_path = rec_dir.join("expired.mp4");
        let pinned_path = rec_dir.join("pinned.mp4");
        fs::write(&expired_path, vec![0u8; 4096]).unwrap();
        fs::write(&pinned_path, vec![0u8; 4096]).unwrap();

        let old_ts = now_ms() - 3 * 3600 * 1000;
        store
            .update_recordings(|list| {
                list.push(DvrRecording {
                    id: "rec_exp".to_string(),
                    channel_id: 506,
                    channel_name: "Travelxp HD".to_string(),
                    show_title: "Temp".to_string(),
                    file_path: expired_path.to_string_lossy().to_string(),
                    size_bytes: 4096,
                    duration_sec: 10,
                    created_at: old_ts,
                    retention_mode: "TEMP_2H".to_string(),
                    watched: false,
                });
                list.push(DvrRecording {
                    id: "rec_pin".to_string(),
                    channel_id: 480,
                    channel_name: "Sony BBC Earth HD".to_string(),
                    show_title: "Pinned".to_string(),
                    file_path: pinned_path.to_string_lossy().to_string(),
                    size_bytes: 4096,
                    duration_sec: 10,
                    created_at: old_ts,
                    retention_mode: "PINNED".to_string(),
                    watched: false,
                });
            })
            .unwrap();

        store.add_dvr_bookmark("rec_exp", 5_000, "Gone").unwrap();
        store.add_dvr_bookmark("rec_pin", 5_000, "Saved").unwrap();
        store.add_dvr_bookmark("rec_preexisting_orphan", 5_000, "Orphan").unwrap();

        let dvr = DvrManager::new(store.clone(), "ffmpeg".to_string());
        let freed = dvr.run_storage_janitor();
        assert_eq!(freed, 4096);
        assert!(!expired_path.exists());
        assert!(pinned_path.exists());
        assert_eq!(store.load_recordings().len(), 1);
        assert_eq!(store.load_recordings()[0].id, "rec_pin");
        assert!(store.get_dvr_bookmarks("rec_exp").is_empty());
        assert!(store.get_dvr_bookmarks("rec_preexisting_orphan").is_empty());
        assert_eq!(store.get_dvr_bookmarks("rec_pin").len(), 1);

        let _ = fs::remove_dir_all(&base);
    }
}
