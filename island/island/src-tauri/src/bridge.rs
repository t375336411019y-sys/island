//! Мост терминала: локальный TCP (только 127.0.0.1). Хук Claude Code / Open-Code шлёт одну JSON-строку
//! {"id","tool","text"} и блокируется до ответа пользователя на острове ("allow" | "deny" | "ask").
use std::{collections::HashMap, io::{BufRead, BufReader, Write}, net::TcpListener,
          sync::{mpsc::{channel, Sender}, Mutex}, time::Duration};
use tauri::{AppHandle, Emitter};

pub const PORT: u16 = 47831;
static WAITERS: Mutex<Option<HashMap<String, Sender<String>>>> = Mutex::new(None);

pub fn answer(id: &str, decision: String) {
    if let Some(m) = WAITERS.lock().unwrap().as_mut() {
        if let Some(tx) = m.remove(id) { let _ = tx.send(decision); }
    }
}

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        let Ok(l) = TcpListener::bind(("127.0.0.1", PORT)) else { return };
        for conn in l.incoming().flatten() {
            let app = app.clone();
            std::thread::spawn(move || {
                let mut line = String::new();
                let mut rd = BufReader::new(&conn);
                if rd.read_line(&mut line).is_err() { return; }
                let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) else { return };
                let id = v["id"].as_str().unwrap_or("0").to_string();
                let (tx, rx) = channel();
                WAITERS.lock().unwrap().get_or_insert_with(Default::default).insert(id.clone(), tx);
                let _ = app.emit("bridge-request", &v);
                // нет ответа 2 минуты → "ask": решение возвращается штатному запросу в терминале
                let d = rx.recv_timeout(Duration::from_secs(120)).unwrap_or_else(|_| "ask".into());
                WAITERS.lock().unwrap().as_mut().map(|m| m.remove(&id));
                let _ = (&conn).write_all(format!("{}\n", d).as_bytes());
            });
        }
    });
}
