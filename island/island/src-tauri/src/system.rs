//! Системные команды: питание, Bluetooth, VPN, буфер обмена, открытие путей, запись экрана на диск.
use serde::Serialize;
use std::{fs::OpenOptions, io::Write, path::PathBuf, process::Command, sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, State};

fn run(cmd: &str, args: &[&str]) -> String {
    let mut c = Command::new(cmd);
    c.args(args);
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); } // CREATE_NO_WINDOW
    c.output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default()
}

#[tauri::command]
pub fn power(action: String) {
    match action.as_str() {
        "lock" => { run("rundll32.exe", &["user32.dll,LockWorkStation"]); }
        "sleep" => { run("rundll32.exe", &["powrprof.dll,SetSuspendState", "0,1,0"]); }
        "restart" => { run("shutdown", &["/r", "/t", "0"]); }
        "shutdown" => { run("shutdown", &["/s", "/t", "0"]); }
        _ => {}
    }
}

#[tauri::command]
pub fn open_path(path: String) { run("explorer.exe", &[&path]); }
#[tauri::command]
pub fn open_url(url: String) {
    // только ms-settings: и http(s) — произвольные схемы не запускаем
    if url.starts_with("ms-settings:") || url.starts_with("https://") || url.starts_with("http://") {
        run("explorer.exe", &[&url]);
    }
}

// ---------- Bluetooth (радио через WinRT) ----------
#[cfg(windows)]
#[tauri::command]
pub fn bt_get() -> Option<bool> {
    use windows::Devices::Radios::{Radio, RadioKind, RadioState};
    let radios = Radio::GetRadiosAsync().ok()?.get().ok()?;
    for r in radios {
        if r.Kind().ok()? == RadioKind::Bluetooth { return Some(r.State().ok()? == RadioState::On); }
    }
    None
}
#[cfg(not(windows))]
#[tauri::command]
pub fn bt_get() -> Option<bool> { None }

#[cfg(windows)]
#[tauri::command]
pub fn bt_set(on: bool) -> Result<(), String> {
    use windows::Devices::Radios::{Radio, RadioKind, RadioState};
    let e = |e: windows::core::Error| e.to_string();
    let _ = Radio::RequestAccessAsync().map_err(e)?.get();
    for r in Radio::GetRadiosAsync().map_err(e)?.get().map_err(e)? {
        if r.Kind().map_err(e)? == RadioKind::Bluetooth {
            r.SetStateAsync(if on { RadioState::On } else { RadioState::Off }).map_err(e)?.get().map_err(e)?;
        }
    }
    Ok(())
}
#[cfg(not(windows))]
#[tauri::command]
pub fn bt_set(_on: bool) -> Result<(), String> { Err("windows only".into()) }

// ---------- VPN (встроенные Windows-подключения) ----------
#[derive(Serialize)]
pub struct Vpn { name: String, connected: bool }

#[tauri::command]
pub fn vpn_list() -> Vec<Vpn> {
    let out = run("powershell", &["-NoProfile", "-Command",
        "Get-VpnConnection | Select-Object Name,ConnectionStatus | ConvertTo-Json -Compress"]);
    let v: serde_json::Value = serde_json::from_str(out.trim()).unwrap_or(serde_json::Value::Null);
    let items = match v { serde_json::Value::Array(a) => a, serde_json::Value::Null => vec![], o => vec![o] };
    items.iter().filter_map(|i| Some(Vpn {
        name: i["Name"].as_str()?.to_string(),
        connected: i["ConnectionStatus"].as_str() == Some("Connected") || i["ConnectionStatus"].as_i64() == Some(1),
    })).collect()
}

#[tauri::command]
pub fn vpn_toggle(name: String, on: bool) {
    if on { run("rasdial", &[&name]); } else { run("rasdial", &[&name, "/disconnect"]); }
}

// ---------- Буфер обмена ----------
#[tauri::command]
pub fn clip_set(app: AppHandle, text: String) {
    if let Ok(mut c) = arboard::Clipboard::new() { let _ = c.set_text(text); }
    let _ = app.emit("toast", "Скопировано");
}

#[tauri::command]
pub fn clip_set_image(app: AppHandle, png: String) -> Result<(), String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let bytes = STANDARD.decode(png).map_err(|e| e.to_string())?;
    let mut r = png::Decoder::new(std::io::Cursor::new(bytes)).read_info().map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; r.output_buffer_size()];
    let info = r.next_frame(&mut buf).map_err(|e| e.to_string())?;
    buf.truncate(info.buffer_size());
    let rgba: Vec<u8> = match info.color_type {
        png::ColorType::Rgba => buf,
        png::ColorType::Rgb => buf.chunks(3).flat_map(|p| [p[0], p[1], p[2], 255]).collect(),
        _ => return Err("unsupported png".into()),
    };
    let mut c = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    c.set_image(arboard::ImageData { width: info.width as usize, height: info.height as usize, bytes: rgba.into() })
        .map_err(|e| e.to_string())?;
    let _ = app.emit("toast", "Скопировано");
    Ok(())
}

/// История буфера: опрашиваем только счётчик изменений (дёшево), текст читаем при изменении.
#[cfg(windows)]
pub fn spawn_clip(app: AppHandle) {
    use windows::Win32::System::DataExchange::GetClipboardSequenceNumber;
    std::thread::spawn(move || {
        let mut last = unsafe { GetClipboardSequenceNumber() };
        loop {
            std::thread::sleep(Duration::from_millis(1000));
            let seq = unsafe { GetClipboardSequenceNumber() };
            if seq == last { continue; }
            last = seq;
            if let Ok(mut c) = arboard::Clipboard::new() {
                if let Ok(t) = c.get_text() {
                    let t: String = t.chars().take(2000).collect();
                    if !t.trim().is_empty() { let _ = app.emit("clip", t); }
                }
            }
        }
    });
}
#[cfg(not(windows))]
pub fn spawn_clip(_app: AppHandle) {}

// ---------- Запись экрана: файл на диске, куски приходят от фронтенда ----------
#[derive(Default)]
pub struct RecPath(Mutex<Option<PathBuf>>);

#[tauri::command]
pub fn rec_start(state: State<RecPath>) -> Result<String, String> {
    let dir = PathBuf::from(std::env::var("USERPROFILE").unwrap_or_else(|_| ".".into())).join("Videos").join("Island");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let p = dir.join(format!("rec-{}.webm", secs));
    std::fs::File::create(&p).map_err(|e| e.to_string())?;
    *state.0.lock().unwrap() = Some(p.clone());
    Ok(p.display().to_string())
}

#[tauri::command]
pub fn rec_append(request: tauri::ipc::Request<'_>, state: State<'_, RecPath>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else { return Err("raw body expected".into()) };
    let p = state.0.lock().unwrap().clone().ok_or("no recording")?;
    OpenOptions::new().append(true).open(p).and_then(|mut f| f.write_all(data)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn rec_finish(state: State<RecPath>) -> String {
    let p = state.0.lock().unwrap().take();
    if let Some(p) = &p { run("explorer.exe", &["/select,", &p.display().to_string()]); }
    p.map(|p| p.display().to_string()).unwrap_or_default()
}

// ---------- Автозапуск с Windows (HKCU\\...\\Run, без прав администратора) ----------
const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
#[tauri::command]
pub fn autostart_get() -> bool { run("reg", &["query", RUN_KEY, "/v", "Island"]).contains("Island") }
#[tauri::command]
pub fn autostart_set(on: bool) {
    if on {
        if let Ok(exe) = std::env::current_exe() {
            run("reg", &["add", RUN_KEY, "/v", "Island", "/t", "REG_SZ", "/d", &format!("\"{}\"", exe.display()), "/f"]);
        }
    } else {
        run("reg", &["delete", RUN_KEY, "/v", "Island", "/f"]);
    }
}
