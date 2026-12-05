//! Визуализатор: loopback системного звука (cpal/WASAPI) → 8 полос (Goertzel) → событие "audio".
//! Поток захвата стоит на паузе, пока визуализатор не нужен (0% CPU).
use std::sync::{atomic::{AtomicBool, Ordering}, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

pub static ENABLED: AtomicBool = AtomicBool::new(false);
const FREQS: [f32; 8] = [60.0, 120.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0];

fn goertzel(x: &[f32], f: f32, sr: f32) -> f32 {
    let w = 2.0 * std::f32::consts::PI * f / sr; let c = 2.0 * w.cos();
    let (mut s1, mut s2) = (0.0f32, 0.0f32);
    for &v in x { let s = v + c * s1 - s2; s2 = s1; s1 = s; }
    ((s1 * s1 + s2 * s2 - c * s1 * s2).max(0.0)).sqrt() / x.len() as f32
}

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
        let Some(dev) = cpal::default_host().default_output_device() else { return };
        let Ok(cfg) = dev.default_output_config() else { return };
        if cfg.sample_format() != cpal::SampleFormat::F32 { return; }
        let (sr, ch) = (cfg.sample_rate().0 as f32, cfg.channels() as usize);
        let buf = std::sync::Arc::new(Mutex::new(Vec::<f32>::with_capacity(2048)));
        let (b2, mut last) = (buf.clone(), Instant::now());
        let a2 = app.clone();
        let stream = dev.build_input_stream(&cfg.into(), move |d: &[f32], _| {
            if !ENABLED.load(Ordering::Relaxed) { return; }
            let mut b = b2.lock().unwrap();
            b.extend(d.chunks(ch).map(|f| f.iter().sum::<f32>() / ch as f32));
            if b.len() >= 1024 && last.elapsed() >= Duration::from_millis(33) {   // ≤30 к/с
                last = Instant::now();
                let n = b.len(); let win = &b[n - 1024..];
                let bands: Vec<f32> = FREQS.iter().map(|&f| (goertzel(win, f, sr) * 40.0).min(1.0)).collect();
                let _ = a2.emit("audio", bands);
            }
            if b.len() > 2048 { let k = b.len() - 1024; b.drain(..k); }
        }, |_| {}, None);
        let Ok(stream) = stream else { return };
        let mut playing = false;
        loop {
            let want = ENABLED.load(Ordering::Relaxed);
            if want != playing { playing = want; let _ = if want { stream.play() } else { stream.pause() }; }
            std::thread::sleep(Duration::from_millis(200));
        }
    });
}
