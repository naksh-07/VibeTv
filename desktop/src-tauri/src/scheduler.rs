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

/// Zero-polling event-driven scheduler (0.0% idle CPU!).
/// Uses atomic AppStore::update_* closures so overlapping UI/DVR writes never clobber state.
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

            // 1. Drain due 5m pre-show alerts atomically and remember fired IDs for 24h (no spam!)
            let fired_before = store.load_fired_alert_ids();
            let mut fired_alerts = Vec::new();
            let _ = store.update_alerts(|list| {
                let before = list.len();
                let mut keep = Vec::with_capacity(before);
                for a in list.drain(..) {
                    if fired_before.contains_key(&a.id) {
                        continue;
                    }
                    if a.trigger_epoch <= now + 2_000 {
                        if now - a.trigger_epoch <= 10 * 60 * 1000 {
                            fired_alerts.push(a);
                        }
                    } else {
                        next_wake_ms = Some(next_wake_ms.map_or(a.trigger_epoch, |m| m.min(a.trigger_epoch)));
                        keep.push(a);
                    }
                }
                *list = keep;
            });

            if !fired_alerts.is_empty() {
                let ids: Vec<String> = fired_alerts.iter().map(|a| a.id.clone()).collect();
                let _ = store.mark_alerts_fired(&ids, now);
                for a in fired_alerts {
                    let _ = app
                        .notification()
                        .builder()
                        .title(format!("Starting in 5m · {}", a.channel_name))
                        .body(a.show_title.clone())
                        .show();
                    let _ = app.emit("vibetv://alert-fired", &a);
                }
            }

            // 2. Snapshot due Scheduled Auto-Records (do NOT overwrite whole list after start_recording!)
            let snapshot = store.load_scheduled();
            let mut to_cancel = Vec::new();
            let mut to_start = Vec::new();

            for s in snapshot {
                if s.status != "PENDING" {
                    continue;
                }
                if s.end_epoch <= now {
                    to_cancel.push(s.id);
                    continue;
                }
                if s.start_epoch <= now + 3_000 {
                    to_start.push(s);
                } else {
                    next_wake_ms = Some(next_wake_ms.map_or(s.start_epoch, |m| m.min(s.start_epoch)));
                }
            }

            if !to_cancel.is_empty() {
                let _ = store.update_scheduled(|list| {
                    for item in list.iter_mut() {
                        if to_cancel.contains(&item.id) {
                            item.status = "CANCELLED".to_string();
                        }
                    }
                });
            }

            for s in to_start {
                // Never kill an already-running recording when two schedules overlap!
                if dvr.is_recording().await {
                    let sid = s.id.clone();
                    let _ = store.update_scheduled(|list| {
                        if let Some(x) = list.iter_mut().find(|x| x.id == sid && x.status == "PENDING") {
                            x.status = "CANCELLED".to_string();
                        }
                    });
                    let _ = app
                        .notification()
                        .builder()
                        .title(format!("Skipped overlap · {}", s.channel_name))
                        .body(format!("{} skipped because another recording is active", s.show_title))
                        .show();
                    continue;
                }

                let ch_url = channels_json
                    .iter()
                    .find(|c| c.get("id").and_then(|v| v.as_i64()) == Some(s.channel_id as i64))
                    .and_then(|c| c.get("streamUrl").and_then(|v| v.as_str()))
                    .map(|u| u.to_string());

                let Some(url) = ch_url else {
                    let sid = s.id.clone();
                    let _ = store.update_scheduled(|list| {
                        if let Some(x) = list.iter_mut().find(|x| x.id == sid) {
                            x.status = "FAILED".to_string();
                        }
                    });
                    continue;
                };

                let dur_sec = ((s.end_epoch - now).max(60_000) / 1000) as u64;
                let ok = dvr
                    .start_recording(
                        s.channel_id,
                        s.channel_name.clone(),
                        url,
                        s.show_title.clone(),
                        "WATCH_LATER".to_string(),
                        dur_sec,
                        Some(s.id.clone()),
                    )
                    .await
                    .is_ok();

                let sid = s.id.clone();
                let new_status = if ok { "RECORDING" } else { "FAILED" };
                let _ = store.update_scheduled(|list| {
                    if let Some(x) = list.iter_mut().find(|x| x.id == sid && x.status == "PENDING") {
                        x.status = new_status.to_string();
                    }
                });

                if ok {
                    crate::update_tray_dvr_state(&app, true, Some(&s.show_title));
                    let _ = app
                        .notification()
                        .builder()
                        .title(format!("Auto-Recording · {}", s.channel_name))
                        .body(s.show_title.clone())
                        .show();
                    let _ = app.emit("vibetv://dvr-changed", true);
                }
            }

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
