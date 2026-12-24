use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

pub const DEFAULT_WORKER_URL: &str = "https://vibetv-backend.riyasaksena502.workers.dev";
pub const DEFAULT_GEMINI_MODEL: &str = "gemini-3.5-flash-lite";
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
    #[serde(default)]
    pub ai_enabled: bool,
    #[serde(default)]
    pub gemini_api_key: String,
    #[serde(default = "default_gemini_model")]
    pub gemini_model: String,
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
    pub caption_model: String, // "small.en" | "base.en"
}

fn default_worker_url() -> String { DEFAULT_WORKER_URL.to_string() }
fn default_proxy_mode() -> String { "AUTO".to_string() }
fn default_gemini_model() -> String { DEFAULT_GEMINI_MODEL.to_string() }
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
            ai_enabled: false,
            gemini_api_key: String::new(),
            gemini_model: default_gemini_model(),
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

pub struct AppStore {
    pub data_dir: PathBuf,
    pub lock: Mutex<()>,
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

    fn read_json_or_backup<T: serde::de::DeserializeOwned + Default>(path: &Path) -> T {
        let Ok(raw) = fs::read_to_string(path) else {
            return T::default();
        };
        let cleaned = raw.trim_start_matches('\u{feff}');
        if cleaned.trim().is_empty() {
            return T::default();
        }
        match serde_json::from_str::<T>(cleaned) {
            Ok(val) => val,
            Err(e) => {
                // Preserve corrupt file for recovery instead of silently wiping on next save!
                let bak = path.with_extension("json.bak");
                let _ = fs::copy(path, &bak);
                eprintln!("VibeTV store warning: failed to parse {:?} ({e}); backed up to {:?}", path, bak);
                T::default()
            }
        }
    }

    fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let tmp = path.with_extension("json.tmp");
        let body = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
        fs::write(&tmp, &body).map_err(|e| e.to_string())?;
        if fs::rename(&tmp, path).is_err() {
            fs::write(path, &body).map_err(|e| e.to_string())?;
            let _ = fs::remove_file(&tmp);
        }
        Ok(())
    }

    fn normalize_settings(&self, s: &mut AppSettings) {
        if s.dvr_dir.trim().is_empty() {
            s.dvr_dir = self.default_dvr_dir().to_string_lossy().to_string();
        }
        let retired = [
            "gemini-2.5-flash",
            "gemini-2.0-flash",
            "gemini-2.0-flash-exp",
            "gemini-1.5-flash",
            "gemini-1.5-flash-latest",
        ];
        if retired.contains(&s.gemini_model.trim()) || s.gemini_model.trim().is_empty() {
            s.gemini_model = DEFAULT_GEMINI_MODEL.to_string();
        }
        s.volume = s.volume.clamp(0.0, 1.0);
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
        s.gemini_api_key.clear();
        s.worker_api_key.clear();
        serde_json::to_string_pretty(&s).map_err(|e| e.to_string())
    }

    pub fn import_settings_json(&self, raw_json: &str) -> Result<AppSettings, String> {
        let _g = self.acquire();
        let path = self.data_dir.join("settings.json");
        let current: AppSettings = Self::read_json_or_backup(&path);
        let cleaned = raw_json.trim_start_matches('\u{feff}');
        let mut incoming: AppSettings =
            serde_json::from_str(cleaned).map_err(|e| format!("Invalid backup JSON: {e}"))?;
        if incoming.gemini_api_key.trim().is_empty() {
            incoming.gemini_api_key = current.gemini_api_key;
        }
        if incoming.worker_api_key.trim().is_empty() {
            incoming.worker_api_key = current.worker_api_key;
        }
        if incoming.dvr_dir.trim().is_empty() {
            incoming.dvr_dir = current.dvr_dir;
        }
        self.normalize_settings(&mut incoming);
        Self::write_json_atomic(&path, &incoming)?;
        Ok(incoming)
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
        let mut list: Vec<DvrRecording> = Self::read_json_or_backup(&path);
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
        let mut list: Vec<ScheduledRecording> = Self::read_json_or_backup(&path);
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
        let mut list: Vec<ScheduledAlert> = Self::read_json_or_backup(&path);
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
        let _g = self.acquire();
        let path = self.data_dir.join("ai_curation.json");
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, raw_json).map_err(|e| e.to_string())?;
        if fs::rename(&tmp, &path).is_err() {
            fs::write(&path, raw_json).map_err(|e| e.to_string())?;
            let _ = fs::remove_file(&tmp);
        }
        Ok(())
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
        let mut s = AppSettings::default();
        s.gemini_api_key = "SECRET_TEST_KEY".to_string();
        s.worker_api_key = "SECRET_WORKER_KEY".to_string();
        s.favorite_channel_ids = vec![506, 480];
        store.save_settings(&s).unwrap();

        let exported = store.export_settings_sanitized().unwrap();
        assert!(!exported.contains("SECRET_TEST_KEY"));
        assert!(!exported.contains("SECRET_WORKER_KEY"));
        assert!(exported.contains("506"));

        let imported = store.import_settings_json(&exported).unwrap();
        assert_eq!(imported.gemini_api_key, "SECRET_TEST_KEY");
        assert_eq!(imported.favorite_channel_ids, vec![506, 480]);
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
}
