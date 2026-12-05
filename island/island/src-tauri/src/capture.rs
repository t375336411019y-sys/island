//! Скриншот (GDI) → полноэкранное окно-редактор; OCR через Windows.Media.Ocr.
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{sync::Mutex, time::Duration};
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder};

#[derive(Default)]
pub struct Shot(Mutex<Vec<u8>>);

#[cfg(windows)]
fn grab() -> Option<Vec<u8>> {
    use windows::Win32::{Foundation::HWND, Graphics::Gdi::*, UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN}};
    unsafe {
        let (w, h) = (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN));
        let hdc = GetDC(HWND(std::ptr::null_mut()));
        let mem = CreateCompatibleDC(hdc);
        let bmp = CreateCompatibleBitmap(hdc, w, h);
        let old = SelectObject(mem, HGDIOBJ(bmp.0));
        let ok = BitBlt(mem, 0, 0, w, h, hdc, 0, 0, SRCCOPY | CAPTUREBLT).is_ok();
        let mut bi = BITMAPINFO::default();
        bi.bmiHeader = BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h,
            biPlanes: 1, biBitCount: 32, biCompression: BI_RGB.0, ..Default::default()
        };
        let mut px = vec![0u8; (w * h * 4) as usize];
        let lines = GetDIBits(mem, bmp, 0, h as u32, Some(px.as_mut_ptr() as *mut _), &mut bi, DIB_RGB_COLORS);
        SelectObject(mem, old);
        let _ = DeleteObject(HGDIOBJ(bmp.0));
        let _ = DeleteDC(mem);
        ReleaseDC(HWND(std::ptr::null_mut()), hdc);
        if !ok || lines == 0 { return None; }
        for p in px.chunks_exact_mut(4) { p.swap(0, 2); p[3] = 255; } // BGRA → RGBA
        let mut out = Vec::new();
        {
            let mut e = png::Encoder::new(&mut out, w as u32, h as u32);
            e.set_color(png::ColorType::Rgba); e.set_depth(png::BitDepth::Eight); e.set_compression(png::Compression::Fast);
            e.write_header().ok()?.write_image_data(&px).ok()?;
        }
        Some(out)
    }
}
#[cfg(not(windows))]
fn grab() -> Option<Vec<u8>> { None }

/// async — создание окон из sync-команд на Windows может привести к deadlock.
#[tauri::command]
pub async fn capture_start(app: AppHandle, state: State<'_, Shot>, mode: String) -> Result<(), String> {
    if app.get_webview_window("capture").is_some() { return Ok(()); }
    let main = app.get_webview_window("main");
    if let Some(m) = &main { let _ = m.hide(); }               // остров не попадает в кадр
    tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_millis(150))).await.ok();
    let png = grab();
    if let Some(m) = &main { let _ = m.show(); }
    *state.0.lock().unwrap() = png.ok_or("capture failed")?;
    WebviewWindowBuilder::new(&app, "capture", WebviewUrl::App(format!("index.html?view=capture&mode={}", mode).into()))
        .decorations(false).always_on_top(true).skip_taskbar(true).fullscreen(true).focused(true)
        .build().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn capture_get(state: State<Shot>) -> String {
    format!("data:image/png;base64,{}", STANDARD.encode(&*state.0.lock().unwrap()))
}

#[tauri::command]
pub fn capture_close(app: AppHandle, state: State<Shot>) {
    state.0.lock().unwrap().clear(); state.0.lock().unwrap().shrink_to_fit();   // освобождаем ОЗУ
    if let Some(w) = app.get_webview_window("capture") { let _ = w.destroy(); }
}

#[tauri::command]
pub async fn ocr(png: String) -> Result<String, String> {
    let bytes = STANDARD.decode(png).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || ocr_png(&bytes)).await.map_err(|e| e.to_string())?
}

#[cfg(windows)]
fn ocr_png(b: &[u8]) -> Result<String, String> {
    use windows::{Graphics::Imaging::{BitmapAlphaMode, BitmapDecoder, BitmapPixelFormat}, Media::Ocr::OcrEngine,
        Storage::Streams::{DataWriter, InMemoryRandomAccessStream}};
    let f = || -> windows::core::Result<String> {
        let st = InMemoryRandomAccessStream::new()?;
        let w = DataWriter::CreateDataWriter(&st)?;
        w.WriteBytes(b)?; w.StoreAsync()?.get()?; w.FlushAsync()?.get()?;
        st.Seek(0)?;
        let dec = BitmapDecoder::CreateAsync(&st)?.get()?;
        let bmp = dec.GetSoftwareBitmapConvertedAsync(BitmapPixelFormat::Bgra8, BitmapAlphaMode::Premultiplied)?.get()?;
        let eng = OcrEngine::TryCreateFromUserProfileLanguages()?;
        Ok(eng.RecognizeAsync(&bmp)?.get()?.Text()?.to_string())
    };
    f().map_err(|e| e.to_string())
}
#[cfg(not(windows))]
fn ocr_png(_b: &[u8]) -> Result<String, String> { Err("windows only".into()) }
