use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::Notify;

use crate::dvr::DvrManager;
use crate::store::AppStore;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

#[derive(Clone)]
pub struct SchedulerHandle {
    pub wake: Arc<Notify>,
}

/// Zero-polling event-driven Tokio scheduler (0.0% idle CPU!).
/// Sleeps precisely until the next scheduled 5m show alert or Auto-Record start time.
pub fn spawn_scheduler(
    app: AppHandle,
    store: Arc<AppStore>,
    dvr: Arc<DvrManager>,
    channels_json: Arc<Vec<serde_json::Value>>,
) -> SchedulerHandle {
    let wake = Arc::new(Notify::new());
    let wake_bg = wake.clone();

    tauri::async_runtime::spawn(async move {
        loop {
            let now = now_ms();
            let mut next_wake_ms: Option<i64> = None;

            // 1. Fire due 5m pre-show toast alerts
            let alerts = store.load_alerts();
            let mut remaining_alerts = Vec::new();
            for a in alerts {
                if a.trigger_epoch <= now + 2_000 {
                    // Skip stale alerts older than 10 minutes
                    if now - a.trigger_epoch <= 10 * 60 * 1000 {
                        let _ = app
                            .notification()
                            .builder()
                            .title(format!("Starting in 5m · {}", a.channel_name))
                            .body(a.show_title.clone())
                            .show();
                        let _ = app.emit("vibetv://alert-fired", &a);
                    }
                } else {
                    next_wake_ms = Some(next_wake_ms.map_or(a.trigger_epoch, |m| m.min(a.trigger_epoch)));
                    remaining_alerts.push(a);
                }
            }
            let _ = store.save_alerts(&remaining_alerts);

            // 2. Start due Scheduled Auto-Records
            let mut scheduled = store.load_scheduled();
            let mut changed = false;
            for s in &mut scheduled {
                if s.status != "PENDING" {
                    continue;
                }
                if s.end_epoch <= now {
                    s.status = "CANCELLED".to_string();
                    changed = true;
                    continue;
                }
                if s.start_epoch <= now + 3_000 {
                    if let Some(ch) = channels_json
                        .iter()
                        .find(|c| c.get("id").and_then(|v| v.as_i64()) == Some(s.channel_id as i64))
                    {
                        if let Some(url) = ch.get("streamUrl").and_then(|v| v.as_str()) {
                            let dur_sec = ((s.end_epoch - now).max(60_000) / 1000) as u64;
                            match dvr
                                .start_recording(
                                    s.channel_id,
                                    s.channel_name.clone(),
                                    url.to_string(),
                                    s.show_title.clone(),
                                    "WATCH_LATER".to_string(),
                                    dur_sec,
                                    Some(s.id.clone()),
                                )
                                .await
                            {
                                Ok(_) => {
                                    s.status = "RECORDING".to_string();
                                    let _ = app
                                        .notification()
                                        .builder()
                                        .title(format!("Auto-Recording · {}", s.channel_name))
                                        .body(s.show_title.clone())
                                        .show();
                                    let _ = app.emit("vibetv://dvr-changed", true);
                                }
                                Err(_) => {
                                    s.status = "FAILED".to_string();
                                }
                            }
                            changed = true;
                        }
                    }
                } else {
                    next_wake_ms = Some(next_wake_ms.map_or(s.start_epoch, |m| m.min(s.start_epoch)));
                }
            }
            if changed {
                let _ = store.save_scheduled(&scheduled);
            }

            // Sleep until exact next trigger (or wait passively for notify() when queue is empty!)
            if let Some(target_ms) = next_wake_ms {
                let wait_ms = (target_ms - now_ms()).max(500) as u64;
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_millis(wait_ms)) => {}
                    _ = wake_bg.notified() => {}
                }
            } else {
                wake_bg.notified().await;
            }
        }
    });

    SchedulerHandle { wake }
}
