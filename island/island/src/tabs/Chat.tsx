import { useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { notify, setState, useStore } from "../island/store";

/** Gemini / DeepSeek через отдельное окно WebView с обычным входом в аккаунт (без API-ключей).
 *  Промпт подставляется в страницу скриптом (селекторы могут устареть). Ответ читается в окне чата. */
export default function Chat() {
  const provider = useStore((s) => s.provider);
  const [text, setText] = useState("");
  const ta = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { // авто-высота при наборе
    const el = ta.current!; el.style.height = "0px"; el.style.height = Math.min(el.scrollHeight, 150) + "px";
  }, [text]);

  const send = async () => {
    if (!text.trim()) return;
    setState({ aiBusy: true });
    try { await invoke("chat_send", { provider, prompt: text }); setText(""); notify("Отправлено в чат"); }
    catch (e) { notify("Чат: ошибка"); }
    setTimeout(() => setState({ aiBusy: false }), 8000);   // ответ приходит в окне чата — «думаем» условно
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1">
        {(["gemini", "deepseek"] as const).map((p) => (
          <button key={p} onClick={() => setState({ provider: p })}
            className={`rounded-lg px-3 py-1 text-xs ${p === provider ? "bg-accent text-white" : "bg-fg/10"}`}>{p === "gemini" ? "Gemini" : "DeepSeek"}</button>
        ))}
        <button className="ml-auto rounded-lg bg-fg/10 px-3 py-1 text-xs" onClick={() => invoke("chat_show", { provider })}>Открыть окно / войти ⧉</button>
      </div>
      <div className="text-sm opacity-70">С возвращением, начинайте в любое время.</div>
      <div className="flex items-end gap-2 rounded-2xl bg-fg/10 p-2">
        <textarea ref={ta} value={text} rows={1} placeholder="Спросите что-нибудь…"
          className="max-h-40 flex-1 resize-none bg-transparent text-sm outline-none"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button onClick={send} className="h-7 w-7 rounded-full bg-accent text-white">↑</button>
      </div>
    </div>
  );
}
