pub mod captions;
pub mod dvr;
pub mod proxy;
pub mod scheduler;
pub mod store;

use captions::{CaptionManager, SharedCaptionManager};
use dvr::{resolve_ffmpeg_path, ActiveDvrStatus, DvrManager, StartRecordingParams};
use scheduler::SchedulerHandle;
use store::{AppSettings, AppStore, DvrBookmark, DvrRecording, ScheduledAlert, ScheduledRecording};

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, State, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_notification::NotificationExt;

#[derive(Clone)]
struct SavedBounds {
    width: i32,
    height: i32,
    x: i32,
    y: i32,
    maximized: bool,
}

pub struct AppState {
    pub store: Arc<AppStore>,
    pub dvr: Arc<DvrManager>,
    pub captions: SharedCaptionManager,
    pub proxy_port: u16,
    pub proxy_token: String,
    pub proxy_shutdown: tokio::sync::watch::Sender<bool>,
    pub scheduler: SchedulerHandle,
    pub quitting: Arc<AtomicBool>,
    pip_active: AtomicBool,
    saved_bounds: Mutex<Option<SavedBounds>>,
    stop_menu_item: Mutex<Option<tauri::menu::MenuItem<tauri::Wry>>>,
}

pub(crate) fn update_tray_dvr_state(app: &AppHandle, recording: bool, label: Option<&str>) {
    let st = app.state::<AppState>();
    if let Ok(guard) = st.stop_menu_item.lock() {
        if let Some(item) = guard.as_ref() {
            let _ = item.set_enabled(recording);
            let txt = if recording {
                format!("Stop & Save: {}", label.unwrap_or("Recording"))
            } else {
                "No Active Recording".to_string()
            };
            let _ = item.set_text(txt);
        }
    }
    if let Some(tray) = app.tray_by_id("main-tray") {
        let tip = if recording {
            format!("VibeTV · Recording {}", label.unwrap_or(""))
        } else {
            "VibeTV".to_string()
        };
        let _ = tray.set_tooltip(Some(tip));
    }
}

#[tauri::command]
fn get_proxy_port(state: State<'_, AppState>) -> u16 {
    state.proxy_port
}

#[tauri::command]
fn get_proxy_token(state: State<'_, AppState>) -> String {
    state.proxy_token.clone()
}

#[tauri::command]
fn reset_captions(state: State<'_, AppState>) {
    state.captions.signal_reset();
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> AppSettings {
    state.store.load_settings()
}

#[tauri::command]
fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<(), String> {
    let prev = state.store.load_settings();
    if prev.start_with_windows != settings.start_with_windows {
        let al = app.autolaunch();
        let res = if settings.start_with_windows { al.enable() } else { al.disable() };
        if let Err(e) = res {
            return Err(format!("Autostart update failed: {e}"));
        }
    }
    state.store.save_settings(&settings)?;
    state.scheduler.wake.notify_one();
    Ok(())
}

#[tauri::command]
fn export_settings_json(state: State<'_, AppState>) -> Result<String, String> {
    state.store.export_settings_sanitized()
}

#[tauri::command]
fn import_settings_json(
    app: AppHandle,
    state: State<'_, AppState>,
    raw_json: String,
) -> Result<AppSettings, String> {
    let prev = state.store.load_settings();
    let updated = state.store.import_settings_json(&raw_json)?;
    if prev.start_with_windows != updated.start_with_windows {
        let al = app.autolaunch();
        let res = if updated.start_with_windows { al.enable() } else { al.disable() };
        if let Err(e) = res {
            let _ = state.store.save_settings(&prev);
            return Err(format!("Autostart update failed during import: {e}"));
        }
    }
    state.scheduler.wake.notify_one();
    Ok(updated)
}

#[tauri::command]
fn get_recordings(state: State<'_, AppState>) -> Vec<DvrRecording> {
    state.store.load_recordings()
}

#[tauri::command]
async fn get_dvr_status(state: State<'_, AppState>) -> Result<ActiveDvrStatus, String> {
    Ok(state.dvr.status().await)
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn start_dvr_recording(
    app: AppHandle,
    state: State<'_, AppState>,
    channel_id: i32,
    channel_name: String,
    stream_url: String,
    show_title: String,
    retention_mode: Option<String>,
    max_duration_sec: Option<u64>,
) -> Result<ActiveDvrStatus, String> {
    let title_for_tray = show_title.clone();
    let res = state
        .dvr
        .start_recording(StartRecordingParams {
            channel_id,
            channel_name,
            stream_url,
            show_title,
            retention_mode: retention_mode.unwrap_or_else(|| "WATCH_LATER".to_string()),
            max_duration_sec: max_duration_sec.unwrap_or(7200),
            schedule_id: None,
        })
        .await?;
    update_tray_dvr_state(&app, true, Some(&title_for_tray));
    let _ = app.emit("vibetv://dvr-changed", true);
    Ok(res)
}

#[tauri::command]
async fn stop_dvr_recording(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<DvrRecording>, String> {
    let rec = state.dvr.stop_recording().await?;
    update_tray_dvr_state(&app, false, None);
    if let Some(r) = &rec {
        let _ = app
            .notification()
            .builder()
            .title(format!("Saved: {}", r.show_title))
            .body(format!("{} · Saved to DVR folder", r.channel_name))
            .show();
    }
    let _ = app.emit("vibetv://dvr-changed", false);
    Ok(rec)
}

#[tauri::command]
fn delete_dvr_recording(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.dvr.delete_recording(&id)
}

#[tauri::command]
fn update_recording_meta(
    state: State<'_, AppState>,
    id: String,
    retention_mode: Option<String>,
    watched: Option<bool>,
) -> Result<Vec<DvrRecording>, String> {
    state.store.update_recordings(|list| {
        for r in list.iter_mut() {
            if r.id == id {
                if let Some(m) = &retention_mode {
                    r.retention_mode = m.clone();
                }
                if let Some(w) = watched {
                    r.watched = w;
                }
            }
        }
        list.clone()
    })
}

#[tauri::command]
fn clean_dvr_storage(state: State<'_, AppState>) -> u64 {
    state.dvr.run_storage_janitor()
}

#[tauri::command]
async fn start_timeshift(state: State<'_, AppState>, stream_url: String) -> Result<(), String> {
    state.dvr.start_timeshift(&stream_url).await
}

#[tauri::command]
async fn stop_timeshift(state: State<'_, AppState>) -> Result<(), String> {
    state.dvr.stop_timeshift().await;
    Ok(())
}

#[tauri::command]
fn open_dvr_folder(state: State<'_, AppState>, file_path: Option<String>) -> Result<(), String> {
    let dvr_dir = state.store.resolve_dvr_dir(&state.store.load_settings());
    if let Some(fp) = file_path {
        let p = std::path::PathBuf::from(&fp);
        if let (Ok(canon_p), Ok(canon_dir)) = (std::fs::canonicalize(&p), std::fs::canonicalize(&dvr_dir)) {
            let in_dvr_dir = canon_p.starts_with(&canon_dir);
            let is_known_rec = state
                .store
                .load_recordings()
                .iter()
                .any(|r| std::fs::canonicalize(&r.file_path).ok().as_ref() == Some(&canon_p));
            if in_dvr_dir || is_known_rec {
                #[cfg(target_os = "windows")]
                {
                    use std::os::windows::process::CommandExt;
                    let raw = canon_p.to_string_lossy();
                    let clean = if let Some(local) = raw.strip_prefix(r"\\?\") {
                        local.to_string()
                    } else {
                        raw.to_string()
                    };
                    if crate::store::is_unc_path(&clean)
                        || clean.contains('"')
                        || clean.chars().any(|c| c.is_control())
                    {
                        return Err("Unsafe recording path".to_string());
                    }
                    let explorer = std::env::var_os("SystemRoot")
                        .map(|r| std::path::PathBuf::from(r).join("explorer.exe"))
                        .filter(|p| p.exists())
                        .unwrap_or_else(|| std::path::PathBuf::from(r"C:\Windows\explorer.exe"));
                    std::process::Command::new(explorer)
                        .raw_arg(format!(r#"/select,"{clean}""#))
                        .spawn()
                        .map_err(|e| e.to_string())?;
                    return Ok(());
                }
            }
        }
    }
    #[cfg(target_os = "windows")]
    {
        let dir_str = dvr_dir.to_string_lossy();
        if crate::store::is_unc_path(&dir_str) {
            return Err("Unsafe DVR directory".to_string());
        }
        let explorer = std::env::var_os("SystemRoot")
            .map(|r| std::path::PathBuf::from(r).join("explorer.exe"))
            .filter(|p| p.exists())
            .unwrap_or_else(|| std::path::PathBuf::from(r"C:\Windows\explorer.exe"));
        std::process::Command::new(explorer)
            .arg(dir_str.as_ref())
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn get_scheduled(state: State<'_, AppState>) -> Vec<ScheduledRecording> {
    state.store.load_scheduled()
}

#[tauri::command]
fn schedule_recording(
    state: State<'_, AppState>,
    item: ScheduledRecording,
) -> Result<Vec<ScheduledRecording>, String> {
    let res = state.store.update_scheduled(|list| {
        list.retain(|x| x.id != item.id);
        list.push(item);
        list.clone()
    })?;
    state.scheduler.wake.notify_one();
    Ok(res)
}

#[tauri::command]
fn cancel_scheduled(state: State<'_, AppState>, id: String) -> Result<Vec<ScheduledRecording>, String> {
    let res = state.store.update_scheduled(|list| {
        for x in list.iter_mut() {
            if x.id == id {
                x.status = "CANCELLED".to_string();
            }
        }
        list.clone()
    })?;
    state.scheduler.wake.notify_one();
    Ok(res)
}

#[tauri::command]
fn get_alerts(state: State<'_, AppState>) -> Vec<ScheduledAlert> {
    state.store.load_alerts()
}

#[tauri::command]
fn save_alerts(state: State<'_, AppState>, alerts: Vec<ScheduledAlert>) -> Result<(), String> {
    state.store.update_alerts(|list| {
        *list = alerts;
    })?;
    state.scheduler.wake.notify_one();
    Ok(())
}

#[tauri::command]
fn get_all_dvr_bookmarks(
    state: State<'_, AppState>,
) -> std::collections::HashMap<String, Vec<DvrBookmark>> {
    state.store.load_all_dvr_bookmarks()
}

#[tauri::command]
fn get_dvr_bookmarks(state: State<'_, AppState>, recording_id: String) -> Vec<DvrBookmark> {
    state.store.get_dvr_bookmarks(&recording_id)
}

#[tauri::command]
fn add_dvr_bookmark(
    state: State<'_, AppState>,
    recording_id: String,
    position_ms: u64,
    label: String,
) -> Result<Vec<DvrBookmark>, String> {
    state.store.add_dvr_bookmark(&recording_id, position_ms, &label)
}

#[tauri::command]
fn remove_dvr_bookmark(
    state: State<'_, AppState>,
    recording_id: String,
    bookmark_id: String,
) -> Result<Vec<DvrBookmark>, String> {
    state.store.remove_dvr_bookmark(&recording_id, &bookmark_id)
}

#[tauri::command]
fn set_window_theme(app: AppHandle, theme: String) -> Result<(), String> {
    let win = app.get_webview_window("main").ok_or("No main window")?;
    #[cfg(target_os = "windows")]
    {
        let _ = window_vibrancy::clear_acrylic(&win);
        let _ = window_vibrancy::clear_blur(&win);
        let tint = match theme.trim().to_lowercase().as_str() {
            "light" => Some((236, 230, 220, 235)),
            _ => Some((10, 10, 14, 175)),
        };
        if window_vibrancy::apply_acrylic(&win, tint).is_err() {
            let _ = window_vibrancy::apply_blur(&win, tint);
        }
    }
    let _ = theme;
    Ok(())
}

#[tauri::command]
fn get_ai_cache(state: State<'_, AppState>) -> Option<String> {
    state.store.load_ai_cache()
}

#[tauri::command]
fn save_ai_cache(state: State<'_, AppState>, raw_json: String) -> Result<(), String> {
    state.store.save_ai_cache(&raw_json)
}

#[tauri::command]
fn send_toast(app: AppHandle, title: String, body: String) {
    let _ = app.notification().builder().title(title).body(body).show();
}

#[tauri::command]
fn is_captions_available() -> bool {
    CaptionManager::resolve_python_path().is_some()
}

#[tauri::command]
async fn start_captions(
    app: AppHandle,
    state: State<'_, AppState>,
    model: Option<String>,
) -> Result<String, String> {
    let chosen = model.unwrap_or_else(|| state.store.load_settings().caption_model);
    state.captions.start(app, chosen).await
}

#[tauri::command]
async fn stop_captions(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.captions.stop(Some(&app)).await;
    Ok(())
}

#[tauri::command]
fn toggle_pip(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let window = app.get_webview_window("main").ok_or("No main window")?;
    let entering = !state.pip_active.load(Ordering::SeqCst);

    if entering {
        // Exit fullscreen first so Windows accepts shrinking to Mini PiP!
        if window.is_fullscreen().unwrap_or(false) {
            let _ = window.set_fullscreen(false);
        }
        let maximized = window.is_maximized().unwrap_or(false);
        let sz = window.outer_size().map_err(|e| e.to_string())?;
        let pos = window.outer_position().map_err(|e| e.to_string())?;
        if let Ok(mut guard) = state.saved_bounds.lock() {
            *guard = Some(SavedBounds {
                width: sz.width as i32,
                height: sz.height as i32,
                x: pos.x,
                y: pos.y,
                maximized,
            });
        }
        if maximized {
            let _ = window.unmaximize();
        }
        let _ = window.set_min_size(Some(LogicalSize::new(320.0, 180.0)));
        let _ = window.set_always_on_top(true);

        // Use physical coordinates directly so mixed-DPI multi-monitor virtual desktops align accurately!
        if let Ok(Some(mon)) = window.current_monitor() {
            let ms = mon.scale_factor();
            let wa = mon.work_area();
            let pip_w = (480.0 * ms).round() as i32;
            let pip_h = (270.0 * ms).round() as i32;
            let pad = (16.0 * ms).round() as i32;
            let _ = window.set_size(PhysicalSize::new(pip_w as u32, pip_h as u32));
            let _ = window.set_position(PhysicalPosition::new(
                wa.position.x + wa.size.width as i32 - pip_w - pad,
                wa.position.y + wa.size.height as i32 - pip_h - pad,
            ));
        } else {
            let _ = window.set_size(LogicalSize::new(480.0, 270.0));
        }
        state.pip_active.store(true, Ordering::SeqCst);
    } else {
        let _ = window.set_always_on_top(false);
        let _ = window.set_min_size(Some(LogicalSize::new(960.0, 600.0)));
        let saved = state.saved_bounds.lock().ok().and_then(|mut g| g.take());
        if let Some(b) = saved {
            let _ = window.set_size(PhysicalSize::new(b.width.max(960) as u32, b.height.max(600) as u32));
            let on_screen = window
                .available_monitors()
                .ok()
                .map(|mons| {
                    mons.iter().any(|m| {
                        let mp = m.position();
                        let sz = m.size();
                        b.x + 120 > mp.x && b.x < mp.x + sz.width as i32 - 80
                            && b.y + 80 > mp.y && b.y < mp.y + sz.height as i32 - 60
                    })
                })
                .unwrap_or(false);
            if on_screen {
                let _ = window.set_position(PhysicalPosition::new(b.x, b.y));
            } else {
                let _ = window.center();
            }
            if b.maximized {
                let _ = window.maximize();
            }
        } else {
            let _ = window.set_size(LogicalSize::new(1360.0, 840.0));
            let _ = window.center();
        }
        state.pip_active.store(false, Ordering::SeqCst);
    }
    Ok(entering)
}

/// Async quit avoids deadlocking/freezing the UI thread during FFmpeg / caption shutdown.
#[tauri::command]
async fn quit_app(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.quitting.store(true, Ordering::SeqCst);
    state.scheduler.wake.notify_one();
    let _ = state.proxy_shutdown.send(true);
    state.captions.stop(None).await;
    let dvr = state.dvr.clone();
    dvr.stop_timeshift().await;
    if dvr.is_recording().await {
        let _ = dvr.stop_recording().await;
    }
    app.exit(0);
    Ok(())
}

pub fn run() {
    let store = Arc::new(AppStore::new());
    let ffmpeg_path = resolve_ffmpeg_path();
    let dvr = Arc::new(DvrManager::new(store.clone(), ffmpeg_path.clone()));
    let captions: SharedCaptionManager = Arc::new(CaptionManager::new());
    let quitting = Arc::new(AtomicBool::new(false));
    dvr.set_quitting(quitting.clone());
    dvr.clear_timeshift_dir();
    dvr.run_storage_janitor();
    // Clear any stale RECORDING schedule rows left over from an unclean exit/crash
    let _ = store.update_scheduled(|list| {
        for s in list.iter_mut() {
            if s.status == "RECORDING" {
                s.status = "FAILED".to_string();
            }
        }
    });

    let proxy_handle = tauri::async_runtime::block_on(proxy::start_proxy_server(
        store.clone(),
        captions.clone(),
        ffmpeg_path,
    ))
    .expect("Failed to start VibeTV localhost proxy");
    let proxy_port = proxy_handle.port;
    let proxy_token = proxy_handle.token.clone();
    let proxy_shutdown = proxy_handle.shutdown.clone();
    dvr.set_proxy_endpoint(proxy_port, proxy_token.clone());

    let channels_val: Vec<serde_json::Value> =
        serde_json::from_str(include_str!("../../public/channels.json")).unwrap_or_default();
    let channels_arc = Arc::new(channels_val);

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .setup(move |app| {
            let show_item = MenuItemBuilder::with_id("show", "Show VibeTV").build(app)?;
            let stop_item = MenuItemBuilder::with_id("stop_dvr", "No Active Recording")
                .enabled(false)
                .build(app)?;
            let quit_item = MenuItemBuilder::with_id("quit", "Quit VibeTV").build(app)?;
            let menu = MenuBuilder::new(app)
                .items(&[&show_item, &stop_item, &quit_item])
                .build()?;

            dvr.set_app_handle(app.handle().clone());

            let sched = scheduler::spawn_scheduler(
                app.handle().clone(),
                store.clone(),
                dvr.clone(),
                channels_arc.clone(),
                quitting.clone(),
            );

            app.manage(AppState {
                store: store.clone(),
                dvr: dvr.clone(),
                captions: captions.clone(),
                proxy_port,
                proxy_token,
                proxy_shutdown,
                scheduler: sched,
                quitting: quitting.clone(),
                pip_active: AtomicBool::new(false),
                saved_bounds: Mutex::new(None),
                stop_menu_item: Mutex::new(Some(stop_item)),
            });

            if let Some(win) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                {
                    let init_theme = store.load_settings().theme_mode;
                    let use_light = init_theme == "light"
                        || (init_theme == "system" && matches!(win.theme(), Ok(tauri::Theme::Light)));
                    let tint = if use_light {
                        Some((236, 230, 220, 235))
                    } else {
                        Some((10, 10, 14, 175))
                    };
                    if window_vibrancy::apply_acrylic(&win, tint).is_err() {
                        let _ = window_vibrancy::apply_blur(&win, tint);
                    }
                }
                if std::env::args().any(|a| a == "--minimized") {
                    let _ = win.hide();
                }
            }

            let tray_icon = tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?;
            let _tray = TrayIconBuilder::with_id("main-tray")
                .icon(tray_icon)
                .tooltip("VibeTV")
                .menu(&menu)
                .on_menu_event(|app, ev| match ev.id().as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    }
                    "stop_dvr" => {
                        let st = app.state::<AppState>();
                        let dvr = st.dvr.clone();
                        let app_c = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let res = dvr.stop_recording().await;
                            update_tray_dvr_state(&app_c, false, None);
                            let _ = app_c.emit("vibetv://dvr-changed", false);
                            if let Ok(Some(r)) = res {
                                let _ = app_c
                                    .notification()
                                    .builder()
                                    .title(format!("Saved: {}", r.show_title))
                                    .body(format!("{} · Saved to DVR folder", r.channel_name))
                                    .show();
                            }
                        });
                    }
                    "quit" => {
                        let st = app.state::<AppState>();
                        st.quitting.store(true, Ordering::SeqCst);
                        st.scheduler.wake.notify_one();
                        let _ = st.proxy_shutdown.send(true);
                        let dvr = st.dvr.clone();
                        let caps = st.captions.clone();
                        let app_c = app.clone();
                        tauri::async_runtime::spawn(async move {
                            caps.stop(None).await;
                            dvr.stop_timeshift().await;
                            if dvr.is_recording().await {
                                let _ = dvr.stop_recording().await;
                            }
                            app_c.exit(0);
                        });
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(w) = tray.app_handle().get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let st = window.app_handle().state::<AppState>();
                if !st.quitting.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_proxy_port,
            get_proxy_token,
            get_settings,
            save_settings,
            export_settings_json,
            import_settings_json,
            get_recordings,
            get_dvr_status,
            start_dvr_recording,
            stop_dvr_recording,
            delete_dvr_recording,
            update_recording_meta,
            clean_dvr_storage,
            start_timeshift,
            stop_timeshift,
            open_dvr_folder,
            get_scheduled,
            schedule_recording,
            cancel_scheduled,
            get_alerts,
            save_alerts,
            get_all_dvr_bookmarks,
            get_dvr_bookmarks,
            add_dvr_bookmark,
            remove_dvr_bookmark,
            set_window_theme,
            get_ai_cache,
            save_ai_cache,
            send_toast,
            is_captions_available,
            start_captions,
            stop_captions,
            reset_captions,
            toggle_pip,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running VibeTV desktop");
}
