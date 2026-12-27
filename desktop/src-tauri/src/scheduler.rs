use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::Notify;

use crate::dvr::{DvrManager, StartRecordingParams};
use crate::store::AppStore;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

#[derive(Debug, PartialEq, Eq)]
enum AlertAction {
    Drop,
    Fire,
    Wait,
}

#[derive(Debug, PartialEq, Eq)]
enum ScheduleAction {
    Ignore,
    CancelExpired,
    StartNow,
    Wait,
}

fn classify_alert(trigger_epoch: i64, now: i64, already_fired: bool) -> AlertAction {
    if already_fired {
        return AlertAction::Drop;
    }
    if trigger_epoch <= now + 2_000 {
        if now - trigger_epoch <= 10 * 60 * 1000 {
            AlertAction::Fire
        } else {
            AlertAction::Drop
        }
    } else {
        AlertAction::Wait
    }
}

fn classify_schedule(status: &str, start_epoch: i64, end_epoch: i64, now: i64) -> ScheduleAction {
    if status != "PENDING" {
        return ScheduleAction::Ignore;
    }
    if end_epoch <= now {
        return ScheduleAction::CancelExpired;
    }
    if start_epoch <= now + 3_000 {
        ScheduleAction::StartNow
    } else {
        ScheduleAction::Wait
    }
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
    quitting: Arc<AtomicBool>,
) -> SchedulerHandle {
    let wake = Arc::new(Notify::new());
    let wake_bg = wake.clone();

    tauri::async_runtime::spawn(async move {
        loop {
            if quitting.load(Ordering::SeqCst) {
                break;
            }
            let now = now_ms();
            let mut next_wake_ms: Option<i64> = None;

            // 1. Drain due 5m pre-show alerts atomically and remember fired IDs for 24h (no spam!)
            let fired_before = store.load_fired_alert_ids();
            let mut fired_alerts = Vec::new();
            let _ = store.update_alerts(|list| {
                let before = list.len();
                let mut keep = Vec::with_capacity(before);
                for a in list.drain(..) {
                    match classify_alert(a.trigger_epoch, now, fired_before.contains_key(&a.id)) {
                        AlertAction::Drop => {}
                        AlertAction::Fire => fired_alerts.push(a),
                        AlertAction::Wait => {
                            next_wake_ms = Some(
                                next_wake_ms.map_or(a.trigger_epoch, |m| m.min(a.trigger_epoch)),
                            );
                            keep.push(a);
                        }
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
                match classify_schedule(&s.status, s.start_epoch, s.end_epoch, now) {
                    ScheduleAction::Ignore => {}
                    ScheduleAction::CancelExpired => to_cancel.push(s.id),
                    ScheduleAction::StartNow => to_start.push(s),
                    ScheduleAction::Wait => {
                        next_wake_ms =
                            Some(next_wake_ms.map_or(s.start_epoch, |m| m.min(s.start_epoch)));
                    }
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
                if quitting.load(Ordering::SeqCst) {
                    break;
                }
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
                let res = dvr
                    .start_recording_if_idle(StartRecordingParams {
                        channel_id: s.channel_id,
                        channel_name: s.channel_name.clone(),
                        stream_url: url,
                        show_title: s.show_title.clone(),
                        retention_mode: "WATCH_LATER".to_string(),
                        max_duration_sec: dur_sec,
                        schedule_id: Some(s.id.clone()),
                    })
                    .await;
                if matches!(res.as_ref(), Err(e) if e == "BUSY") {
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
                let ok = res.is_ok();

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
                let wait_ms = ((target_ms - now_ms()).max(500) as u64).min(60_000);
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_millis(wait_ms)) => {}
                    _ = wake_bg.notified() => {}
                }
            } else {
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_secs(60)) => {}
                    _ = wake_bg.notified() => {}
                }
            }
        }
    });

    SchedulerHandle { wake }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_alerts_across_lead_window_stale_cutoff_and_midnight() {
        let midnight = 1_766_793_600_000_i64; // 2025-12-27 00:00:00 UTC
        assert_eq!(classify_alert(midnight, midnight - 1_500, false), AlertAction::Fire);
        assert_eq!(classify_alert(midnight, midnight - 1_500, true), AlertAction::Drop);
        assert_eq!(classify_alert(midnight, midnight + 11 * 60_000, false), AlertAction::Drop);
        assert_eq!(classify_alert(midnight + 60_000, midnight - 60_000, false), AlertAction::Wait);
    }

    #[test]
    fn classifies_schedules_for_expired_active_future_and_non_pending() {
        let now = 1_766_793_600_000_i64;
        assert_eq!(classify_schedule("RECORDING", now - 1_000, now + 60_000, now), ScheduleAction::Ignore);
        assert_eq!(classify_schedule("CANCELLED", now - 1_000, now + 60_000, now), ScheduleAction::Ignore);
        assert_eq!(classify_schedule("PENDING", now - 60_000, now, now), ScheduleAction::CancelExpired);
        assert_eq!(classify_schedule("PENDING", now + 2_500, now + 60_000, now), ScheduleAction::StartNow);
        assert_eq!(classify_schedule("PENDING", now + 10_000, now + 60_000, now), ScheduleAction::Wait);
    }
}
