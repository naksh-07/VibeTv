use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

pub const DEFAULT_WORKER_URL: &str = "https://vibetv-backend.riyasaksena502.workers.dev";
pub const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_worker_url")]
    pub worker_base_url: String,
    #[serde(default = "default_proxy_mode")]
    pub proxy_shield_mode: String, // "AUTO" | "FORCE_PROXY" | "DIRECT_ONLY"
    #[serde(default)]
    pub worker_api_key: String,
    #[serde(default = "default_theme_mode")]
    pub theme_mode: String, // "system" | "light" | "dark" (no AMOLED on PC)
    #[serde(default = "default_audio_dsp_mode")]
    pub audio_dsp_mode: String, // "off" | "dialogue" | "night"
    #[serde(default)]
    pub data_saver_height: u32, // 0 = Auto HD, 480, 720, 1080
    #[serde(default)]
    pub auto_cc_on_mute: bool,
    #[serde(default)]
    pub sync_code: String,
    #[serde(default)]
    pub last_sync_at: i64,
    #[serde(default)]
    pub last_ai_sync_date: String,
    #[serde(default)]
    pub last_ai_sync_status: String,
    #[serde(default = "default_session_budget")]
    pub session_budget_min: u32,
    #[serde(default = "default_wind_down")]
    pub wind_down_hour: i32,
    #[serde(default = "default_dvr_budget")]
    pub dvr_budget_gb: u32, // 0 = Unlimited, 5, 10, 20
    #[serde(default)]
    pub dvr_dir: String,
    #[serde(default)]
    pub start_with_windows: bool,
    #[serde(default)]
    pub favorite_channel_ids: Vec<i32>,
    #[serde(default)]
    pub notified_channel_ids: Vec<i32>,
    #[serde(default)]
    pub followed_shows: Vec<String>,
    #[serde(default)]
    pub auto_record_shows: Vec<String>,
    #[serde(default)]
    pub dismissed_shows: std::collections::HashMap<String, i64>,
    #[serde(default)]
    pub last_channel_id: Option<i32>,
    #[serde(default = "default_volume")]
    pub volume: f32,
    #[serde(default)]
    pub ai_captions_enabled: bool,
    #[serde(default = "default_caption_model")]
    pub caption_model: String, // "distil-medium.en" | "small.en" | "base.en"
}

fn default_worker_url() -> String { DEFAULT_WORKER_URL.to_string() }
fn default_proxy_mode() -> String { "AUTO".to_string() }
fn default_theme_mode() -> String { "system".to_string() }
fn default_audio_dsp_mode() -> String { "dialogue".to_string() }
fn default_session_budget() -> u32 { 45 }
fn default_wind_down() -> i32 { 23 }
fn default_dvr_budget() -> u32 { 10 }
fn default_volume() -> f32 { 1.0 }
fn default_caption_model() -> String { "distil-medium.en".to_string() }

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            worker_base_url: default_worker_url(),
            proxy_shield_mode: default_proxy_mode(),
            worker_api_key: String::new(),
            theme_mode: default_theme_mode(),
            audio_dsp_mode: default_audio_dsp_mode(),
            data_saver_height: 0,
            auto_cc_on_mute: false,
            sync_code: String::new(),
            last_sync_at: 0,
            last_ai_sync_date: String::new(),
            last_ai_sync_status: String::new(),
            session_budget_min: 45,
            wind_down_hour: 23,
            dvr_budget_gb: 10,
            dvr_dir: String::new(),
            start_with_windows: false,
            favorite_channel_ids: vec![],
            notified_channel_ids: vec![],
            followed_shows: vec![],
            auto_record_shows: vec![],
            dismissed_shows: std::collections::HashMap::new(),
            last_channel_id: None,
            volume: 1.0,
            ai_captions_enabled: false,
            caption_model: default_caption_model(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DvrBookmark {
    pub id: String,
    pub position_ms: u64,
    pub label: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DvrRecording {
    pub id: String,
    pub channel_id: i32,
    pub channel_name: String,
    pub show_title: String,
    pub file_path: String,
    pub size_bytes: u64,
    pub duration_sec: u64,
    pub created_at: i64,
    pub retention_mode: String, // "WATCH_LATER" | "PINNED" | "TEMP_2H"
    pub watched: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduledRecording {
    pub id: String,
    pub channel_id: i32,
    pub channel_name: String,
    pub show_title: String,
    pub start_epoch: i64,
    pub end_epoch: i64,
    pub source: String,
    pub status: String, // "PENDING" | "RECORDING" | "COMPLETED" | "FAILED" | "CANCELLED"
    pub recording_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduledAlert {
    pub id: String,
    pub channel_id: i32,
    pub channel_name: String,
    pub show_title: String,
    pub start_epoch: i64,
    pub end_epoch: i64,
    pub trigger_epoch: i64,
    pub reason: String,
}

pub fn is_unc_path(raw: &str) -> bool {
    let t = raw.trim();
    if t.starts_with(r"\\") || t.starts_with("//") || t.starts_with(r"\/") || t.starts_with(r"/\") {
        return true;
    }
    matches!(
        Path::new(t).components().next(),
        Some(std::path::Component::Prefix(p))
            if matches!(p.kind(), std::path::Prefix::UNC(_, _) | std::path::Prefix::VerbatimUNC(_, _))
    )
}

pub fn is_safe_dvr_file_path(file_path: &Path, dvr_dir: &Path) -> bool {
    let ext_ok = file_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| matches!(e.to_ascii_lowercase().as_str(), "mp4" | "mkv" | "ts"))
        .unwrap_or(false);
    if !ext_ok {
        return false;
    }
    let (Ok(canon_file), Ok(canon_dir)) = (fs::canonicalize(file_path), fs::canonicalize(dvr_dir)) else {
        return false;
    };
    canon_file.starts_with(&canon_dir)
}

fn is_valid_https_worker_url(raw: &str) -> bool {
    let Ok(parsed) = url::Url::parse(raw) else {
        return false;
    };
    parsed.scheme() == "https"
        && parsed.host_str().map(|h| !h.is_empty()).unwrap_or(false)
        && parsed.username().is_empty()
        && parsed.password().is_none()
        && parsed.query().is_none()
        && parsed.fragment().is_none()
}

pub struct AppStore {
    pub data_dir: PathBuf,
    pub lock: Mutex<()>,
}

impl Default for AppStore {
    fn default() -> Self {
        Self::new()
    }
}

impl AppStore {
    pub fn new() -> Self {
        let base = dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("VibeTV");
        let _ = fs::create_dir_all(&base);
        Self {
            data_dir: base,
            lock: Mutex::new(()),
        }
    }

    fn acquire(&self) -> MutexGuard<'_, ()> {
        self.lock.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn default_dvr_dir(&self) -> PathBuf {
        dirs::video_dir()
            .or_else(|| dirs::home_dir().map(|h| h.join("Videos")))
            .unwrap_or_else(|| self.data_dir.clone())
            .join("VibeTV")
    }

    pub fn resolve_dvr_dir(&self, settings: &AppSettings) -> PathBuf {
        let dir = if settings.dvr_dir.trim().is_empty() {
            self.default_dvr_dir()
        } else {
            PathBuf::from(settings.dvr_dir.trim())
        };
        let _ = fs::create_dir_all(&dir);
        dir
    }

    pub fn ensure_dvr_dir_writable(&self, settings: &AppSettings) -> Result<PathBuf, String> {
        let dir = if settings.dvr_dir.trim().is_empty() {
            self.default_dvr_dir()
        } else {
            PathBuf::from(settings.dvr_dir.trim())
        };
        fs::create_dir_all(&dir)
            .map_err(|e| format!("DVR folder is unavailable ({}): {e}", dir.display()))?;
        let probe = dir.join(format!(
            ".vibetv_write_{}.tmp",
            &uuid::Uuid::new_v4().simple().to_string()[..8]
        ));
        fs::write(&probe, b"")
            .map_err(|e| format!("DVR folder is not writable ({}): {e}", dir.display()))?;
        let _ = fs::remove_file(&probe);
        Ok(dir)
    }

    /// Store bulky rolling timeshift segments in local cache dir instead of Roaming AppData.
    pub fn timeshift_dir(&self) -> PathBuf {
        let dir = dirs::cache_dir()
            .or_else(dirs::data_local_dir)
            .unwrap_or_else(|| self.data_dir.clone())
            .join("VibeTV")
            .join("timeshift");
        let _ = fs::create_dir_all(&dir);
        dir
    }

    /// Reads JSON file cleanly: returns T::default() only on NotFound or corrupt JSON (backed up to .json.bak).
    /// Retries transient read errors (AV/sharing locks) and returns Err so mutators NEVER wipe real data.
    fn read_json_checked<T: serde::de::DeserializeOwned + Default>(path: &Path) -> Result<T, String> {
        let mut raw_opt = None;
        for attempt in 0..3 {
            match fs::read_to_string(path) {
                Ok(r) => {
                    raw_opt = Some(r);
                    break;
                }
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                    return Ok(T::default());
                }
                Err(e) => {
                    if attempt == 2 {
                        return Err(format!("Failed reading {:?}: {e}", path));
                    }
                    std::thread::sleep(std::time::Duration::from_millis(25 * (attempt + 1)));
                }
            }
        }
        let raw = raw_opt.unwrap_or_default();
        let cleaned = raw.trim_start_matches('\u{feff}');
        if cleaned.trim().is_empty() {
            return Ok(T::default());
        }
        match serde_json::from_str::<T>(cleaned) {
            Ok(val) => Ok(val),
            Err(e) => {
                let bak = path.with_extension("json.bak");
                let _ = fs::copy(path, &bak);
                eprintln!("VibeTV store warning: failed to parse {:?} ({e}); backed up to {:?}", path, bak);
                Ok(T::default())
            }
        }
    }

    fn read_json_or_backup<T: serde::de::DeserializeOwned + Default>(path: &Path) -> T {
        Self::read_json_checked(path).unwrap_or_default()
    }

    fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let uniq = &uuid::Uuid::new_v4().simple().to_string()[..8];
        let tmp = path.with_extension(format!("json.{uniq}.tmp"));
        let body = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
        {
            use std::io::Write;
            let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
            f.write_all(body.as_bytes()).map_err(|e| e.to_string())?;
            let _ = f.sync_all();
        }
        let mut last_err = None;
        for attempt in 0..3 {
            match fs::rename(&tmp, path) {
                Ok(()) => {
                    last_err = None;
                    break;
                }
                Err(e) => {
                    last_err = Some(e);
                    if attempt < 2 {
                        std::thread::sleep(std::time::Duration::from_millis(25 * (attempt + 1)));
                    }
                }
            }
        }
        if let Some(e) = last_err {
            let _ = fs::remove_file(&tmp);
            return Err(format!("Atomic write failed for {:?}: {e}", path));
        }
        Ok(())
    }

    fn normalize_settings(&self, s: &mut AppSettings) {
        if s.dvr_dir.trim().is_empty() || is_unc_path(&s.dvr_dir) {
            s.dvr_dir = self.default_dvr_dir().to_string_lossy().to_string();
        }
        let wurl = s.worker_base_url.trim().trim_end_matches('/');
        if !is_valid_https_worker_url(wurl) {
            s.worker_base_url = DEFAULT_WORKER_URL.to_string();
        } else {
            s.worker_base_url = wurl.to_string();
        }
        s.proxy_shield_mode = match s.proxy_shield_mode.trim().to_uppercase().as_str() {
            "FORCE_PROXY" => "FORCE_PROXY".to_string(),
            "DIRECT_ONLY" => "DIRECT_ONLY".to_string(),
            _ => "AUTO".to_string(),
        };
        // PC supports system / light / dark only (map incoming "amoled" cleanly to "dark")
        s.theme_mode = match s.theme_mode.trim().to_lowercase().as_str() {
            "light" => "light".to_string(),
            "dark" | "amoled" => "dark".to_string(),
            _ => "system".to_string(),
        };
        s.audio_dsp_mode = match s.audio_dsp_mode.trim().to_lowercase().as_str() {
            "off" => "off".to_string(),
            "night" => "night".to_string(),
            _ => "dialogue".to_string(),
        };
        if !matches!(s.data_saver_height, 0 | 480 | 720 | 1080) {
            s.data_saver_height = 0;
        }
        s.session_budget_min = s.session_budget_min.min(240);
        s.wind_down_hour = s.wind_down_hour.clamp(-1, 23);
        s.dvr_budget_gb = s.dvr_budget_gb.min(100);
        let cleaned_code = s.sync_code.trim().to_uppercase();
        if cleaned_code.len() == 6 && cleaned_code.bytes().all(|b| b.is_ascii_alphanumeric()) {
            s.sync_code = cleaned_code;
        } else {
            s.sync_code.clear();
        }
        if !s.volume.is_finite() {
            s.volume = 1.0;
        } else {
            s.volume = s.volume.clamp(0.0, 1.0);
        }
        s.caption_model = match s.caption_model.trim() {
            "base.en" | "tiny.en" | "small.en" | "distil-small.en" | "distil-medium.en" | "medium.en" | "large-v3-turbo" => {
                s.caption_model.trim().to_string()
            }
            _ => default_caption_model(),
        };
    }

    pub fn load_settings(&self) -> AppSettings {
        let _g = self.acquire();
        let path = self.data_dir.join("settings.json");
        let mut s: AppSettings = Self::read_json_or_backup(&path);
        self.normalize_settings(&mut s);
        s
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let _g = self.acquire();
        let mut s = settings.clone();
        self.normalize_settings(&mut s);
        Self::write_json_atomic(&self.data_dir.join("settings.json"), &s)
    }

    pub fn export_settings_sanitized(&self) -> Result<String, String> {
        let mut s = self.load_settings();
        s.worker_api_key.clear();
        s.sync_code.clear();
        s.last_sync_at = 0;
        serde_json::to_string_pretty(&s).map_err(|e| e.to_string())
    }

    pub fn import_settings_json(&self, raw_json: &str) -> Result<AppSettings, String> {
        let _g = self.acquire();
        let path = self.data_dir.join("settings.json");
        let current: AppSettings = Self::read_json_checked(&path)?;
        let cleaned = raw_json.trim_start_matches('\u{feff}');
        let mut incoming: AppSettings =
            serde_json::from_str(cleaned).map_err(|e| format!("Invalid backup JSON: {e}"))?;
        // Preserve security-sensitive & machine-local fields on backup import
        incoming.worker_base_url = current.worker_base_url;
        incoming.worker_api_key = current.worker_api_key;
        incoming.sync_code = current.sync_code;
        incoming.last_sync_at = current.last_sync_at;
        incoming.dvr_dir = current.dvr_dir;
        incoming.start_with_windows = current.start_with_windows;
        self.normalize_settings(&mut incoming);
        Self::write_json_atomic(&path, &incoming)?;
        Ok(incoming)
    }

    pub fn load_all_dvr_bookmarks(&self) -> std::collections::HashMap<String, Vec<DvrBookmark>> {
        let _g = self.acquire();
        Self::read_json_or_backup(&self.data_dir.join("dvr_bookmarks.json"))
    }

    pub fn get_dvr_bookmarks(&self, recording_id: &str) -> Vec<DvrBookmark> {
        let _g = self.acquire();
        let map: std::collections::HashMap<String, Vec<DvrBookmark>> =
            Self::read_json_or_backup(&self.data_dir.join("dvr_bookmarks.json"));
        let mut list = map.get(recording_id).cloned().unwrap_or_default();
        list.sort_by_key(|b| b.position_ms);
        list
    }

    pub fn add_dvr_bookmark(
        &self,
        recording_id: &str,
        position_ms: u64,
        label: &str,
    ) -> Result<Vec<DvrBookmark>, String> {
        let rec_id = recording_id.trim();
        if rec_id.is_empty() || rec_id.len() > 128 {
            return Err("Invalid recording id".to_string());
        }
        let _g = self.acquire();
        let path = self.data_dir.join("dvr_bookmarks.json");
        let mut map: std::collections::HashMap<String, Vec<DvrBookmark>> =
            Self::read_json_checked(&path)?;
        let total: usize = map.values().map(|v| v.len()).sum();
        if total >= 2000 {
            return Err("Bookmark storage limit reached".to_string());
        }
        let list = map.entry(rec_id.to_string()).or_default();
        if list.len() >= 100 {
            return Err("Max 100 bookmarks per recording".to_string());
        }
        let now_ms = chrono::Utc::now().timestamp_millis();
        let clean_label: String = label
            .chars()
            .filter(|c| !c.is_control() && !matches!(*c, '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}'))
            .collect::<String>()
            .trim()
            .chars()
            .take(80)
            .collect();
        let final_label = if clean_label.is_empty() {
            "Moment".to_string()
        } else {
            clean_label
        };
        // Avoid duplicates within 3 seconds of an existing bookmark
        list.retain(|b| b.position_ms.abs_diff(position_ms) >= 3_000);
        list.push(DvrBookmark {
            id: format!("bm_{}_{}", now_ms, &uuid::Uuid::new_v4().simple().to_string()[..6]),
            position_ms,
            label: final_label,
            created_at_ms: now_ms,
        });
        list.sort_by_key(|b| b.position_ms);
        let out = list.clone();
        Self::write_json_atomic(&path, &map)?;
        Ok(out)
    }

    pub fn remove_dvr_bookmarks_for_ids(&self, ids: &[String]) {
        if ids.is_empty() {
            return;
        }
        let _g = self.acquire();
        let path = self.data_dir.join("dvr_bookmarks.json");
        let Ok(mut map): Result<std::collections::HashMap<String, Vec<DvrBookmark>>, String> =
            Self::read_json_checked(&path)
        else {
            return;
        };
        let before = map.len();
        for id in ids {
            map.remove(id);
        }
        if map.len() != before {
            let _ = Self::write_json_atomic(&path, &map);
        }
    }

    pub fn prune_orphan_dvr_bookmarks(&self, valid_ids: &std::collections::HashSet<String>) {
        let _g = self.acquire();
        let path = self.data_dir.join("dvr_bookmarks.json");
        let Ok(mut map): Result<std::collections::HashMap<String, Vec<DvrBookmark>>, String> =
            Self::read_json_checked(&path)
        else {
            return;
        };
        let before = map.len();
        map.retain(|id, _| valid_ids.contains(id));
        if map.len() != before {
            let _ = Self::write_json_atomic(&path, &map);
        }
    }

    pub fn remove_dvr_bookmark(
        &self,
        recording_id: &str,
        bookmark_id: &str,
    ) -> Result<Vec<DvrBookmark>, String> {
        let _g = self.acquire();
        let path = self.data_dir.join("dvr_bookmarks.json");
        let mut map: std::collections::HashMap<String, Vec<DvrBookmark>> =
            Self::read_json_checked(&path)?;
        let out = if let Some(list) = map.get_mut(recording_id) {
            list.retain(|b| b.id != bookmark_id);
            list.sort_by_key(|b| b.position_ms);
            let res = list.clone();
            if list.is_empty() {
                map.remove(recording_id);
            }
            res
        } else {
            Vec::new()
        };
        Self::write_json_atomic(&path, &map)?;
        Ok(out)
    }

    pub fn load_recordings(&self) -> Vec<DvrRecording> {
        let _g = self.acquire();
        Self::read_json_or_backup(&self.data_dir.join("recordings.json"))
    }

    pub fn update_recordings<F, R>(&self, f: F) -> Result<R, String>
    where
        F: FnOnce(&mut Vec<DvrRecording>) -> R,
    {
        let _g = self.acquire();
        let path = self.data_dir.join("recordings.json");
        let mut list: Vec<DvrRecording> = Self::read_json_checked(&path)?;
        let out = f(&mut list);
        Self::write_json_atomic(&path, &list)?;
        Ok(out)
    }

    pub fn load_scheduled(&self) -> Vec<ScheduledRecording> {
        let _g = self.acquire();
        Self::read_json_or_backup(&self.data_dir.join("scheduled_recordings.json"))
    }

    pub fn update_scheduled<F, R>(&self, f: F) -> Result<R, String>
    where
        F: FnOnce(&mut Vec<ScheduledRecording>) -> R,
    {
        let _g = self.acquire();
        let path = self.data_dir.join("scheduled_recordings.json");
        let mut list: Vec<ScheduledRecording> = Self::read_json_checked(&path)?;
        let out = f(&mut list);
        Self::write_json_atomic(&path, &list)?;
        Ok(out)
    }

    pub fn load_alerts(&self) -> Vec<ScheduledAlert> {
        let _g = self.acquire();
        Self::read_json_or_backup(&self.data_dir.join("scheduled_alerts.json"))
    }

    pub fn update_alerts<F, R>(&self, f: F) -> Result<R, String>
    where
        F: FnOnce(&mut Vec<ScheduledAlert>) -> R,
    {
        let _g = self.acquire();
        let path = self.data_dir.join("scheduled_alerts.json");
        let mut list: Vec<ScheduledAlert> = Self::read_json_checked(&path)?;
        let out = f(&mut list);
        Self::write_json_atomic(&path, &list)?;
        Ok(out)
    }

    pub fn load_fired_alert_ids(&self) -> std::collections::HashMap<String, i64> {
        let _g = self.acquire();
        Self::read_json_or_backup(&self.data_dir.join("fired_alerts.json"))
    }

    pub fn mark_alerts_fired(&self, ids: &[String], now_ms: i64) -> Result<(), String> {
        let _g = self.acquire();
        let path = self.data_dir.join("fired_alerts.json");
        let mut map: std::collections::HashMap<String, i64> = Self::read_json_or_backup(&path);
        // Prune entries older than 24 hours
        map.retain(|_, ts| now_ms - *ts < 24 * 3600 * 1000);
        for id in ids {
            map.insert(id.clone(), now_ms);
        }
        Self::write_json_atomic(&path, &map)
    }

    pub fn load_ai_cache(&self) -> Option<String> {
        let _g = self.acquire();
        fs::read_to_string(self.data_dir.join("ai_curation.json"))
            .ok()
            .map(|s| s.trim_start_matches('\u{feff}').to_string())
    }

    pub fn save_ai_cache(&self, raw_json: &str) -> Result<(), String> {
        if raw_json.len() > 512 * 1024 {
            return Err("AI cache payload too large".to_string());
        }
        let parsed: serde_json::Value =
            serde_json::from_str(raw_json).map_err(|e| format!("Invalid AI cache JSON: {e}"))?;
        let _g = self.acquire();
        let path = self.data_dir.join("ai_curation.json");
        Self::write_json_atomic(&path, &parsed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn export_strips_secrets() {
        let tmp_dir = std::env::temp_dir().join(format!("vibetv_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let store = AppStore {
            data_dir: tmp_dir.clone(),
            lock: Mutex::new(()),
        };
        let mut s = AppSettings {
            worker_api_key: "SECRET_WORKER_KEY".to_string(),
            sync_code: "K7M4P9".to_string(),
            last_sync_at: 1_700_000_000_000,
            favorite_channel_ids: vec![506, 480],
            ..Default::default()
        };
        s.volume = f32::NAN;
        store.save_settings(&s).unwrap();

        let exported = store.export_settings_sanitized().unwrap();
        assert!(!exported.contains("SECRET_WORKER_KEY"));
        assert!(!exported.contains("K7M4P9"));
        assert!(exported.contains("\"lastSyncAt\": 0"));
        assert!(exported.contains("506"));

        let imported = store.import_settings_json(&exported).unwrap();
        assert_eq!(imported.worker_api_key, "SECRET_WORKER_KEY");
        assert_eq!(imported.sync_code, "K7M4P9");
        assert_eq!(imported.last_sync_at, 1_700_000_000_000);
        assert_eq!(imported.favorite_channel_ids, vec![506, 480]);
        assert!((imported.volume - 1.0).abs() < 0.001);
        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn migrates_v241_settings_without_losing_favorites() {
        let tmp_dir = std::env::temp_dir().join(format!("vibetv_mig_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let path = tmp_dir.join("settings.json");
        let legacy = r#"{
            "geminiApiKey": "OLD_GEMINI_KEY",
            "geminiModel": "gemini-3.5-flash-lite",
            "aiEnabled": true,
            "favoriteChannelIds": [127, 506],
            "followedShows": ["Planet Earth"],
            "volume": 0.75
        }"#;
        fs::write(&path, legacy).unwrap();
        let store = AppStore { data_dir: tmp_dir.clone(), lock: Mutex::new(()) };
        let loaded = store.load_settings();
        assert_eq!(loaded.favorite_channel_ids, vec![127, 506]);
        assert_eq!(loaded.followed_shows, vec!["Planet Earth"]);
        assert_eq!(loaded.theme_mode, "system");
        assert_eq!(loaded.audio_dsp_mode, "dialogue");
        assert_eq!(loaded.data_saver_height, 0);
        assert!(!loaded.auto_cc_on_mute);
        assert_eq!(loaded.sync_code, "");
        assert!((loaded.volume - 0.75).abs() < 0.001);

        // Save strips legacy gemini keys cleanly
        store.save_settings(&loaded).unwrap();
        let saved_raw = fs::read_to_string(&path).unwrap();
        assert!(!saved_raw.contains("geminiApiKey"));
        assert!(!saved_raw.contains("OLD_GEMINI_KEY"));
        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn dvr_bookmarks_dedupe_within_3s_and_sort() {
        let tmp_dir = std::env::temp_dir().join(format!("vibetv_bm_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let store = AppStore { data_dir: tmp_dir.clone(), lock: Mutex::new(()) };

        store.add_dvr_bookmark("rec_1", 15_000, "First").unwrap();
        let after_dedupe = store.add_dvr_bookmark("rec_1", 16_500, "Updated").unwrap();
        assert_eq!(after_dedupe.len(), 1);
        assert_eq!(after_dedupe[0].label, "Updated");

        let sorted = store.add_dvr_bookmark("rec_1", 5_000, "Intro").unwrap();
        assert_eq!(sorted.len(), 2);
        assert_eq!(sorted[0].position_ms, 5_000);
        assert_eq!(sorted[1].position_ms, 16_500);

        let after_rm = store.remove_dvr_bookmark("rec_1", &sorted[0].id).unwrap();
        assert_eq!(after_rm.len(), 1);
        assert_eq!(after_rm[0].label, "Updated");

        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn corrupt_json_creates_backup() {
        let tmp_dir = std::env::temp_dir().join(format!("vibetv_bak_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let path = tmp_dir.join("settings.json");
        fs::write(&path, "{broken json").unwrap();
        let store = AppStore { data_dir: tmp_dir.clone(), lock: Mutex::new(()) };
        let loaded = store.load_settings();
        assert_eq!(loaded.session_budget_min, 45);
        assert!(tmp_dir.join("settings.json.bak").exists());
        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn normalizes_amoled_and_prunes_orphan_bookmarks() {
        let tmp_dir = std::env::temp_dir().join(format!("vibetv_norm_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let store = AppStore { data_dir: tmp_dir.clone(), lock: Mutex::new(()) };
        let s = AppSettings {
            theme_mode: "amoled".to_string(),
            caption_model: "bogus-model".to_string(),
            ..Default::default()
        };
        store.save_settings(&s).unwrap();
        let loaded = store.load_settings();
        assert_eq!(loaded.theme_mode, "dark");
        assert_eq!(loaded.caption_model, "distil-medium.en");

        store.add_dvr_bookmark("keep_rec", 4_000, "Keep").unwrap();
        store.add_dvr_bookmark("orphan_rec", 8_000, "Drop").unwrap();
        let valid: std::collections::HashSet<String> = ["keep_rec".to_string()].into_iter().collect();
        store.prune_orphan_dvr_bookmarks(&valid);
        assert_eq!(store.get_dvr_bookmarks("keep_rec").len(), 1);
        assert!(store.get_dvr_bookmarks("orphan_rec").is_empty());
        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn ensure_dvr_dir_writable_validates_dir_and_rejects_file() {
        let tmp_dir = std::env::temp_dir().join(format!("vibetv_wr_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let store = AppStore { data_dir: tmp_dir.clone(), lock: Mutex::new(()) };

        let target_dir = tmp_dir.join("recordings");
        let ok_settings = AppSettings {
            dvr_dir: target_dir.to_string_lossy().to_string(),
            ..Default::default()
        };
        let resolved = store.ensure_dvr_dir_writable(&ok_settings).unwrap();
        assert_eq!(resolved, target_dir);
        assert!(target_dir.is_dir());

        let blocker = tmp_dir.join("not_a_dir");
        fs::write(&blocker, b"x").unwrap();
        let bad_settings = AppSettings {
            dvr_dir: blocker.to_string_lossy().to_string(),
            ..Default::default()
        };
        assert!(store.ensure_dvr_dir_writable(&bad_settings).is_err());

        let _ = fs::remove_dir_all(&tmp_dir);
    }
}
