//! Бэкенд острова: окно-оверлей, click-through, детект полноэкранных приложений,
//! адаптивный опрос курсора (спящий режим), медиа (GSMTC), Wi-Fi.
use serde::Serialize;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager, PhysicalPosition, State};

#[derive(Default)]
struct Rect { x: f64, y: f64, w: f64, h: f64 }
#[derive(Default)]
struct IslandRect(Mutex<Rect>);

#[tauri::command]
fn set_island_rect(state: State<IslandRect>, x: f64, y: f64, w: f64, h: f64) {
    *state.0.lock().unwrap() = Rect { x, y, w, h };
}

// ---------- Плеер ----------
mod audio;
mod bridge;
mod capture;
mod chat;
mod system;
mod media;

#[tauri::command] fn bridge_answer(id: String, decision: String) { bridge::answer(&id, decision) }
#[tauri::command] fn media_now() -> media::Track { media::now() }
#[tauri::command] fn media_cover() -> Option<String> { media::cover() }
#[tauri::command] fn set_player_volume(v: f32) { media::set_volume(v) }
#[tauri::command] fn set_visualizer(on: bool) { audio::ENABLED.store(on, std::sync::atomic::Ordering::Relaxed) }

// ---------- Wi-Fi ----------
#[derive(Serialize)]
struct Net { ssid: String, secured: bool }

fn netsh(args: &[&str]) -> String {
    let mut c = std::process::Command::new("netsh");
    c.args(args);
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); } // CREATE_NO_WINDOW
    c.output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default()
}

#[tauri::command]
fn wifi_scan() -> Vec<Net> {
    let out = netsh(&["wlan", "show", "networks"]);
    let mut v: Vec<Net> = vec![];
    for l in out.lines() {
        let l = l.trim();
        if l.starts_with("SSID") && l.contains(':') {
            v.push(Net { ssid: l.splitn(2, ':').nth(1).unwrap().trim().into(), secured: true });
        } else if (l.starts_with("Authentication") || l.starts_with("Проверка подлинности")) && (l.contains("Open") || l.contains("Открыт")) {
            if let Some(n) = v.last_mut() { n.secured = false; }
        }
    }
    v.retain(|n| !n.ssid.is_empty());
    v
}

#[tauri::command]
fn wifi_connect(ssid: String, password: Option<String>) -> Result<(), String> {
    if let Some(pw) = password {
        let esc = |s: &str| s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
        let xml = format!(r#"<?xml version="1.0"?><WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1"><name>{0}</name><SSIDConfig><SSID><name>{0}</name></SSID></SSIDConfig><connectionType>ESS</connectionType><connectionMode>auto</connectionMode><MSM><security><authEncryption><authentication>WPA2PSK</authentication><encryption>AES</encryption><useOneX>false</useOneX></authEncryption><sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>{1}</keyMaterial></sharedKey></security></MSM></WLANProfile>"#, esc(&ssid), esc(&pw));
        let p = std::env::temp_dir().join("island_wifi.xml");
        std::fs::write(&p, xml).map_err(|e| e.to_string())?;
        netsh(&["wlan", "add", "profile", &format!("filename={}", p.display())]);
        let _ = std::fs::remove_file(p);                 // пароль на диске не оставляем
    }
    netsh(&["wlan", "connect", &format!("name={}", ssid)]);
    Ok(())
}

// ---------- Заглушки модулей (подключаются отдельными крейтами/фичами) ----------

// ---------- Системные проверки ----------
#[cfg(windows)]
fn cursor_pos() -> Option<(i32, i32)> {
    use windows::Win32::{Foundation::POINT, UI::WindowsAndMessaging::GetCursorPos};
    let mut p = POINT::default();
    unsafe { GetCursorPos(&mut p).ok()?; }
    Some((p.x, p.y))
}
#[cfg(not(windows))]
fn cursor_pos() -> Option<(i32, i32)> { None }

#[cfg(windows)]
fn is_fullscreen_app() -> bool {
    use windows::Win32::UI::Shell::SHQueryUserNotificationState;
    // 2 = BUSY (полноэкранное приложение), 3 = D3D fullscreen (игра), 4 = презентация
    unsafe { SHQueryUserNotificationState().map(|s| matches!(s.0, 2 | 3 | 4)).unwrap_or(false) }
}
#[cfg(not(windows))]
fn is_fullscreen_app() -> bool { false }

/// Один поток-«сторож»: 16 мс только при движении мыши, иначе 150 мс; fullscreen — раз в секунду.
fn spawn_watcher(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        let win = app.get_webview_window("main").unwrap();
        let (mut last, mut last_move) = ((i32::MIN, i32::MIN), Instant::now());
        let (mut inside_prev, mut fs_prev, mut ignoring) = (false, false, true);
        let mut fs_checked = Instant::now() - Duration::from_secs(5);
        let _ = win.set_ignore_cursor_events(true);

        loop {
            let moving = last_move.elapsed() < Duration::from_millis(1500);
            std::thread::sleep(Duration::from_millis(if moving { 16 } else { 150 }));

            if fs_checked.elapsed() > Duration::from_secs(1) {
                fs_checked = Instant::now();
                let fs = is_fullscreen_app();
                if fs != fs_prev { fs_prev = fs; let _ = app.emit("fullscreen", fs); }
            }

            let Some((cx, cy)) = cursor_pos() else { continue };
            if (cx, cy) == last { continue; }
            last = (cx, cy); last_move = Instant::now();

            let (Ok(pos), Ok(scale)) = (win.outer_position(), win.scale_factor()) else { continue };
            let (lx, ly) = ((cx - pos.x) as f64, (cy - pos.y) as f64);

            // взгляд персонажа: нормализуем относительно центра верхней части окна
            let _ = app.emit("cursor", serde_json::json!({
                "nx": (lx / 600.0 / scale).clamp(-1.0, 1.0), "ny": (ly / 300.0 / scale).clamp(-1.0, 1.0)
            }));

            // автопоказ при наведении на самый верх экрана (в режиме полноэкранного приложения)
            if cy <= 1 && lx > 0.0 && lx < 640.0 * scale { let _ = app.emit("edge-hover", ()); }

            let r = app.state::<IslandRect>(); let r = r.0.lock().unwrap();
            let inside = lx >= r.x * scale && lx <= (r.x + r.w) * scale && ly >= r.y * scale && ly <= (r.y + r.h) * scale;
            drop(r);
            if inside == ignoring { ignoring = !inside; let _ = win.set_ignore_cursor_events(ignoring); }
            if inside != inside_prev { inside_prev = inside; let _ = app.emit("hover", inside); }
        }
    });
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(IslandRect::default())
        .manage(capture::Shot::default())
        .manage(system::RecPath::default())
        .setup(|app| {
            let win = app.get_webview_window("main").unwrap();
            if let Ok(Some(m)) = win.primary_monitor() {
                let w = win.outer_size().map(|s| s.width as i32).unwrap_or(640);
                let x = m.position().x + (m.size().width as i32 - w) / 2;
                let _ = win.set_position(PhysicalPosition::new(x, m.position().y));
            }
            // Иконка в трее — единственный способ выйти (окно без рамки и без значка в панели задач)
            {
                use tauri::{menu::{Menu, MenuItem}, tray::TrayIconBuilder};
                let toggle = MenuItem::with_id(app, "toggle", "Показать / свернуть", true, None::<&str>)?;
                let quit = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
                let menu = Menu::with_items(app, &[&toggle, &quit])?;
                let mut tb = TrayIconBuilder::new().menu(&menu).tooltip("Island").on_menu_event(|app, e| match e.id.as_ref() {
                    "quit" => app.exit(0),
                    "toggle" => { let _ = app.emit("toggle", ()); }
                    _ => {}
                });
                if let Some(i) = app.default_window_icon() { tb = tb.icon(i.clone()); }
                tb.build(app)?;
            }
            spawn_watcher(app.handle().clone());
            audio::spawn(app.handle().clone());
            bridge::spawn(app.handle().clone());
            system::spawn_clip(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            set_island_rect, media_now, media_cover, set_player_volume, set_visualizer, bridge_answer, wifi_scan, wifi_connect,
            chat::chat_send, chat::chat_show,
            capture::capture_start, capture::capture_get, capture::capture_close, capture::ocr,
            system::power, system::open_path, system::open_url, system::bt_get, system::bt_set,
            system::vpn_list, system::vpn_toggle, system::clip_set, system::clip_set_image,
            system::rec_start, system::rec_append, system::rec_finish,
            system::autostart_get, system::autostart_set
        ])
        .run(tauri::generate_context!())
        .expect("island failed");
}
