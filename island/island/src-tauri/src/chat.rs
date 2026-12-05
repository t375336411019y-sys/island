//! ИИ-чат: отдельное окно WebView с обычным логином в аккаунт (Gemini / DeepSeek), без API-ключей.
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0";

fn site(p: &str) -> (&'static str, &'static str) {
    if p == "deepseek" { ("chat-deepseek", "https://chat.deepseek.com/") } else { ("chat-gemini", "https://gemini.google.com/app") }
}

async fn ensure(app: &AppHandle, provider: &str, visible: bool) -> Result<(WebviewWindow, bool), String> {
    let (label, url) = site(provider);
    if let Some(w) = app.get_webview_window(label) { return Ok((w, false)); }
    let w = WebviewWindowBuilder::new(app, label, WebviewUrl::External(url.parse().unwrap()))
        .title("Island Chat").inner_size(460.0, 720.0).visible(visible).user_agent(UA)
        .build().map_err(|e| e.to_string())?;
    Ok((w, true))
}

#[tauri::command]
pub async fn chat_show(app: AppHandle, provider: String) -> Result<(), String> {
    let (w, _) = ensure(&app, &provider, true).await?;
    let _ = w.show(); let _ = w.set_focus();
    Ok(())
}

/// Подставляет текст в поле ввода страницы и жмёт «отправить». Селекторы best-effort — сайты их меняют.
#[tauri::command]
pub async fn chat_send(app: AppHandle, provider: String, prompt: String) -> Result<(), String> {
    let (w, fresh) = ensure(&app, &provider, false).await?;
    if fresh { tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_secs(5))).await.ok(); }
    let js = format!(r#"(()=>{{
  const t={};
  const el=document.querySelector('rich-textarea .ql-editor, div.ql-editor, textarea, [contenteditable="true"]');
  if(!el) return; el.focus();
  if(el.tagName==='TEXTAREA'){{ Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,t); el.dispatchEvent(new Event('input',{{bubbles:true}})); }}
  else {{ document.execCommand('selectAll'); document.execCommand('insertText',false,t); }}
  setTimeout(()=>{{
    const b=document.querySelector('button.send-button, button[aria-label*="Send" i], button[aria-label*="Отправ" i]');
    if(b) b.click(); else el.dispatchEvent(new KeyboardEvent('keydown',{{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}}));
  }},300);
}})()"#, serde_json::to_string(&prompt).map_err(|e| e.to_string())?);
    w.eval(&js).map_err(|e| e.to_string())
}
