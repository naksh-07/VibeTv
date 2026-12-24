pub mod dvr;
pub mod proxy;
pub mod scheduler;
pub mod store;

use dvr::{resolve_ffmpeg_path, ActiveDvrStatus, DvrManager};
use scheduler::SchedulerHandle;
use store::{AppSettings, AppStore, DvrRecording, ScheduledAlert, ScheduledRecording};

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::sync::Mutex;
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_notification::NotificationExt;

#[derive(Clone)]
struct SavedBounds {
    width: f64,
    height: f64,
    x: f64,
    y: f64,
    maximized: bool,
}

pub struct AppState {
    pub store: Arc<AppStore>,
    pub dvr: Arc<DvrManager>,
    pub proxy_port: u16,
    pub scheduler: SchedulerHandle,
    pub quitting: AtomicBool,
    pip_active: AtomicBool,
    saved_bounds: Mutex<Option<SavedBounds>>,
}

#[tauri::command]
fn get_proxy_port(state: State<'_, AppState>) -> u16 {
    state.proxy_port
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
    state.store.save_settings(&settings)?;
    if prev.start_with_windows != settings.start_with_windows {
        let al = app.autolaunch();
        if settings.start_with_windows {
            let _ = al.enable();
        } else {
            let _ = al.disable();
        }
    }
    state.scheduler.wake.notify_one();
    Ok(())
}

#[tauri::command]
fn export_settings_json(state: State<'_, AppState>) -> Result<String, String> {
    state.store.export_settings_sanitized()
}

#[tauri::command]
fn import_settings_json(state: State<'_, AppState>, raw_json: String) -> Result<AppSettings, String> {
    let updated = state.store.import_settings_json(&raw_json)?;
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
    let res = state
        .dvr
        .start_recording(
            channel_id,
            channel_name,
            stream_url,
            show_title,
            retention_mode.unwrap_or_else(|| "WATCH_LATER".to_string()),
            max_duration_sec.unwrap_or(7200),
            None,
        )
        .await?;
    let _ = app.emit("vibetv://dvr-changed", true);
    Ok(res)
}

#[tauri::command]
async fn stop_dvr_recording(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<DvrRecording>, String> {
    let rec = state.dvr.stop_recording().await?;
    if let Some(r) = &rec {
        let _ = app
            .notification()
            .builder()
            .title(format!("Saved: {}", r.show_title))
            .body(format!("{} · Saved to Videos\\VibeTV", r.channel_name))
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
    let mut list = state.store.load_recordings();
    for r in &mut list {
        if r.id == id {
            if let Some(m) = &retention_mode {
                r.retention_mode = m.clone();
            }
            if let Some(w) = watched {
                r.watched = w;
            }
        }
    }
    state.store.save_recordings(&list)?;
    Ok(list)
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
    let target = if let Some(fp) = file_path {
        let p = std::path::PathBuf::from(&fp);
        if p.exists() {
            #[cfg(target_os = "windows")]
            {
                let _ = std::process::Command::new("explorer")
                    .args(["/select,", &fp])
                    .spawn();
                return Ok(());
            }
            #[cfg(not(target_os = "windows"))]
            p
        } else {
            state.store.resolve_dvr_dir(&state.store.load_settings())
        }
    } else {
        state.store.resolve_dvr_dir(&state.store.load_settings())
    };
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("explorer")
            .arg(target.to_string_lossy().as_ref())
            .spawn();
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
    let mut list: Vec<_> = state
        .store
        .load_scheduled()
        .into_iter()
        .filter(|x| x.id != item.id)
        .collect();
    list.push(item);
    state.store.save_scheduled(&list)?;
    state.scheduler.wake.notify_one();
    Ok(list)
}

#[tauri::command]
fn cancel_scheduled(state: State<'_, AppState>, id: String) -> Result<Vec<ScheduledRecording>, String> {
    let list: Vec<_> = state
        .store
        .load_scheduled()
        .into_iter()
        .map(|mut x| {
            if x.id == id {
                x.status = "CANCELLED".to_string();
            }
            x
        })
        .collect();
    state.store.save_scheduled(&list)?;
    state.scheduler.wake.notify_one();
    Ok(list)
}

#[tauri::command]
fn get_alerts(state: State<'_, AppState>) -> Vec<ScheduledAlert> {
    state.store.load_alerts()
}

#[tauri::command]
fn save_alerts(state: State<'_, AppState>, alerts: Vec<ScheduledAlert>) -> Result<(), String> {
    state.store.save_alerts(&alerts)?;
    state.scheduler.wake.notify_one();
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
fn toggle_pip(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let window = app.get_webview_window("main").ok_or("No main window")?;
    let entering = !state.pip_active.load(Ordering::SeqCst);

    if entering {
        let maximized = window.is_maximized().unwrap_or(false);
        let scale = window.scale_factor().unwrap_or(1.0);
        let sz = window.outer_size().map_err(|e| e.to_string())?.to_logical::<f64>(scale);
        let pos = window.outer_position().map_err(|e| e.to_string())?.to_logical::<f64>(scale);
        *state.saved_bounds.lock().unwrap() = Some(SavedBounds {
            width: sz.width,
            height: sz.height,
            x: pos.x,
            y: pos.y,
            maximized,
        });
        if maximized {
            let _ = window.unmaximize();
        }
        let _ = window.set_min_size(Some(LogicalSize::new(320.0, 180.0)));
        let _ = window.set_size(LogicalSize::new(480.0, 270.0));
        let _ = window.set_always_on_top(true);
        if let Ok(Some(mon)) = window.primary_monitor() {
            let ms = mon.scale_factor();
            let msize = mon.size().to_logical::<f64>(ms);
            let _ = window.set_position(LogicalPosition::new(msize.width - 504.0, msize.height - 340.0));
        }
        state.pip_active.store(true, Ordering::SeqCst);
    } else {
        let _ = window.set_always_on_top(false);
        let _ = window.set_min_size(Some(LogicalSize::new(960.0, 600.0)));
        if let Some(b) = state.saved_bounds.lock().unwrap().take() {
            let _ = window.set_size(LogicalSize::new(b.width, b.height));
            let _ = window.set_position(LogicalPosition::new(b.x, b.y));
            if b.maximized {
                let _ = window.maximize();
            }
        } else {
            let _ = window.set_size(LogicalSize::new(1360.0, 840.0));
        }
        state.pip_active.store(false, Ordering::SeqCst);
    }
    Ok(entering)
}

#[tauri::command]
fn quit_app(app: AppHandle, state: State<'_, AppState>) {
    state.quitting.store(true, Ordering::SeqCst);
    let dvr = state.dvr.clone();
    tauri::async_runtime::block_on(async move {
        dvr.stop_timeshift().await;
        if dvr.is_recording().await {
            let _ = dvr.stop_recording().await;
        }
    });
    app.exit(0);
}

pub fn run() {
    let store = Arc::new(AppStore::new());
    let ffmpeg_path = resolve_ffmpeg_path();
    let dvr = Arc::new(DvrManager::new(store.clone(), ffmpeg_path.clone()));
    // Clean expired / missing DVR entries silently on startup
    dvr.run_storage_janitor();

    let proxy_port = tauri::async_runtime::block_on(proxy::start_proxy_server(
        store.clone(),
        ffmpeg_path,
    ))
    .expect("Failed to start VibeTV localhost proxy");

    // Load bundled channels.json for scheduler auto-record URL lookup
    let channels_val: Vec<serde_json::Value> = serde_json::from_str(include_str!("../../public/channels.json"))
        .unwrap_or_default();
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
            let sched = scheduler::spawn_scheduler(
                app.handle().clone(),
                store.clone(),
                dvr.clone(),
                channels_arc.clone(),
            );

            app.manage(AppState {
                store: store.clone(),
                dvr: dvr.clone(),
                proxy_port,
                scheduler: sched,
                quitting: AtomicBool::new(false),
                pip_active: AtomicBool::new(false),
                saved_bounds: Mutex::new(None),
            });

            // Apply subtle Windows 11 DWM acrylic blur (safe no-op if unavailable)
            if let Some(win) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                {
                    let _ = window_vibrancy::apply_acrylic(&win, Some((10, 10, 14, 215)));
                }
                if std::env::args().any(|a| a == "--minimized") {
                    let _ = win.hide();
                }
            }

            // System Tray with quick Show / Stop & Save / Quit
            let show_item = MenuItemBuilder::with_id("show", "Show VibeTV").build(app)?;
            let stop_item = MenuItemBuilder::with_id("stop_dvr", "Stop & Save Recording").build(app)?;
            let quit_item = MenuItemBuilder::with_id("quit", "Quit VibeTV").build(app)?;
            let menu = MenuBuilder::new(app)
                .items(&[&show_item, &stop_item, &quit_item])
                .build()?;

            let tray_icon = tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?;
            let _tray = TrayIconBuilder::new()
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
                            if let Ok(Some(r)) = dvr.stop_recording().await {
                                let _ = app_c
                                    .notification()
                                    .builder()
                                    .title(format!("Saved: {}", r.show_title))
                                    .body(format!("{} · Videos\\VibeTV", r.channel_name))
                                    .show();
                                let _ = app_c.emit("vibetv://dvr-changed", false);
                            }
                        });
                    }
                    "quit" => {
                        let st = app.state::<AppState>();
                        st.quitting.store(true, Ordering::SeqCst);
                        let dvr = st.dvr.clone();
                        tauri::async_runtime::block_on(async move {
                            dvr.stop_timeshift().await;
                            if dvr.is_recording().await {
                                let _ = dvr.stop_recording().await;
                            }
                        });
                        app.exit(0);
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
            // Close-to-Tray: keep silent background Auto-Record & 5m alerts alive!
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
            get_ai_cache,
            save_ai_cache,
            send_toast,
            toggle_pip,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running VibeTV desktop");
}
