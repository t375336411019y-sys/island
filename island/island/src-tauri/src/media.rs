//! Плеер: GSMTC (AIMP/Winamp с SMTC-плагином, Spotify, браузеры...) + независимая громкость через WASAPI-сессии.
use serde::Serialize;

#[derive(Serialize, Default)]
pub struct Track { pub title: String, pub artist: String, pub playing: bool, pub pos_ms: i64, pub dur_ms: i64 }

#[cfg(windows)]
pub fn now() -> Track {
    use windows::Media::Control::{GlobalSystemMediaPlaybackStatus as St, GlobalSystemMediaTransportControlsSessionManager as M};
    let run = || -> windows::core::Result<Track> {
        let s = M::RequestAsync()?.get()?.GetCurrentSession()?;
        let p = s.TryGetMediaPropertiesAsync()?.get()?;
        let tl = s.GetTimelineProperties()?;
        let ms = |t: windows::Foundation::TimeSpan| t.Duration / 10_000;
        Ok(Track {
            title: p.Title()?.to_string(), artist: p.Artist()?.to_string(),
            playing: s.GetPlaybackInfo()?.PlaybackStatus()? == St::Playing,
            pos_ms: ms(tl.Position()?), dur_ms: ms(tl.EndTime()?),
        })
    };
    run().unwrap_or_default()
}
#[cfg(not(windows))]
pub fn now() -> Track { Track::default() }

/// Обложка отдельно (тяжёлая): data-URL, вызывается только при смене трека.
#[cfg(windows)]
pub fn cover() -> Option<String> {
    use windows::{core::Interface, Media::Control::GlobalSystemMediaTransportControlsSessionManager as M,
        Storage::Streams::{DataReader, IRandomAccessStream}};
    let run = || -> windows::core::Result<String> {
        let s = M::RequestAsync()?.get()?.GetCurrentSession()?;
        let th = s.TryGetMediaPropertiesAsync()?.get()?.Thumbnail()?;
        let st = th.OpenReadAsync()?.get()?;
        let mime = st.ContentType()?.to_string();
        let ras: IRandomAccessStream = st.cast()?;
        let size = ras.Size()? as u32;
        let rd = DataReader::CreateDataReader(&ras.GetInputStreamAt(0)?)?;
        rd.LoadAsync(size)?.get()?;
        let mut buf = vec![0u8; size as usize];
        rd.ReadBytes(&mut buf)?;
        Ok(format!("data:{};base64,{}", mime, b64(&buf)))
    };
    run().ok()
}
#[cfg(not(windows))]
pub fn cover() -> Option<String> { None }

fn b64(d: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut o = String::with_capacity(d.len() * 4 / 3 + 4);
    for c in d.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        o.push(T[(n >> 18 & 63) as usize] as char); o.push(T[(n >> 12 & 63) as usize] as char);
        o.push(if c.len() > 1 { T[(n >> 6 & 63) as usize] as char } else { '=' });
        o.push(if c.len() > 2 { T[(n & 63) as usize] as char } else { '=' });
    }
    o
}

/// Громкость только процесса плеера (ISimpleAudioVolume), системный микшер не трогаем.
#[cfg(windows)]
pub fn set_volume(v: f32) {
    use windows::{core::Interface, Win32::{Foundation::CloseHandle, Media::Audio::*,
        System::{Com::*, Threading::*}}};
    const PLAYERS: [&str; 9] = ["aimp", "winamp", "spotify", "vlc", "foobar", "yandex", "chrome", "msedge", "firefox"];
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let run = || -> windows::core::Result<()> {
            let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let dev = en.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
            let mgr: IAudioSessionManager2 = dev.Activate(CLSCTX_ALL, None)?;
            let list = mgr.GetSessionEnumerator()?;
            for i in 0..list.GetCount()? {
                let ctl2: IAudioSessionControl2 = list.GetSession(i)?.cast()?;
                let pid = ctl2.GetProcessId()?;
                let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { continue };
                let mut buf = [0u16; 260]; let mut n = buf.len() as u32;
                let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_FORMAT(0), windows::core::PWSTR(buf.as_mut_ptr()), &mut n).is_ok();
                let _ = CloseHandle(h);
                if !ok { continue; }
                let name = String::from_utf16_lossy(&buf[..n as usize]).to_lowercase();
                if PLAYERS.iter().any(|p| name.contains(p)) {
                    let vol: ISimpleAudioVolume = ctl2.cast()?;
                    vol.SetMasterVolume(v.clamp(0.0, 1.0), std::ptr::null())?;
                }
            }
            Ok(())
        };
        let _ = run();
    }
}
#[cfg(not(windows))]
pub fn set_volume(_v: f32) {}
