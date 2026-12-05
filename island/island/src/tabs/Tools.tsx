import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getState, notify, setState, useStore, type Pane } from "../island/store";

const PANES: [Pane, string][] = [["clip", "Буфер"], ["shelf", "Полка"], ["notes", "Заметки"], ["timer", "Таймер"], ["text", "Команды"]];
const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,./`QWERTYUIOP{}ASDFGHJKL:\"ZXCVBNM<>?~";
const RU = "йцукенгшщзхъфывапролджэячсмитьбю.ёЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ,Ё";
const swap = (s: string) => [...s].map((c) => { const i = EN.indexOf(c); if (i >= 0) return RU[i]; const j = RU.indexOf(c); return j >= 0 ? EN[j] : c; }).join("");
const CMDS: [string, (s: string) => string][] = [
  ["ВЕРХНИЙ", (s) => s.toUpperCase()], ["нижний", (s) => s.toLowerCase()],
  ["Каждое Слово", (s) => s.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase())],
  ["Раскладка RU↔EN", swap], ["Лишние пробелы", (s) => s.replace(/[ \t]+/g, " ").replace(/^ +| +$/gm, "")],
  ["JSON красиво", (s) => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } }],
  ["JSON в строку", (s) => { try { return JSON.stringify(JSON.parse(s)); } catch { return s; } }],
  ["Сортировка строк", (s) => s.split("\n").sort((a, b) => a.localeCompare(b)).join("\n")],
  ["Убрать дубли", (s) => [...new Set(s.split("\n"))].join("\n")], ["В одну строку", (s) => s.replace(/\s*\n\s*/g, " ")]
];
const copy = (t: string) => invoke("clip_set", { text: t }).then(() => notify("Скопировано"));

export default function Tools() {
  const pane = useStore((s) => s.pane), clips = useStore((s) => s.clips), shelf = useStore((s) => s.shelf), reminders = useStore((s) => s.reminders);
  const [note, setNote] = useState(() => { try { return localStorage.getItem("island.note") ?? ""; } catch { return ""; } });
  const [txt, setTxt] = useState("");
  const [min, setMin] = useState(5);
  const [left, setLeft] = useState<number | null>(null);
  const end = useRef(0);
  const [rText, setRText] = useState(""); const [rAt, setRAt] = useState("");

  useEffect(() => { // тик раз в секунду только пока идёт таймер
    if (left === null) return;
    const id = setInterval(() => {
      const r = Math.max(0, Math.round((end.current - Date.now()) / 1000));
      setLeft(r);
      if (r === 0) {
        clearInterval(id); setLeft(null); setState({ timerFired: true }); notify("Таймер!", 8000);
        setTimeout(() => setState({ timerFired: false }), 8000);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [left === null]);

  const saveNote = (v: string) => { setNote(v); try { localStorage.setItem("island.note", v); } catch {} };
  const addRem = () => {
    const at = new Date(rAt).getTime(); if (!at || at < Date.now()) return notify("Укажите время в будущем");
    setState({ reminders: [...getState().reminders, { id: String(at) + Math.random().toString(36).slice(2, 5), at, text: rText }] }); setRText(""); setRAt("");
  };
  const btn = "rounded-lg bg-fg/10 px-2 py-1 hover:bg-accent hover:text-white";

  return (
    <div className="text-xs">
      <div className="mb-2 flex gap-1">
        {PANES.map(([p, l]) => <button key={p} onClick={() => setState({ pane: p })} className={`rounded-lg px-2 py-1 ${p === pane ? "bg-accent text-white" : "bg-fg/10"}`}>{l}</button>)}
      </div>

      {pane === "clip" && (
        <div className="space-y-1">
          {clips.length === 0 && <div className="opacity-50">История пуста — скопируйте текст</div>}
          {clips.slice(0, 8).map((c, i) => <button key={i} onClick={() => copy(c)} className="block w-full truncate rounded-lg bg-fg/10 px-2 py-1 text-left">{c}</button>)}
          {clips.length > 0 && <button className={btn} onClick={() => setState({ clips: [] })}>Очистить</button>}
        </div>
      )}

      {pane === "shelf" && (
        <div className="space-y-1">
          {shelf.length === 0 && <div className="opacity-50">Перетащите файлы на остров</div>}
          {shelf.map((p) => (
            <div key={p} className="flex items-center gap-2 rounded-lg bg-fg/10 px-2 py-1">
              <button className="flex-1 truncate text-left" title={p} onClick={() => invoke("open_path", { path: p })}>{p.split(/[\\/]/).pop()}</button>
              <button onClick={() => setState({ shelf: shelf.filter((x) => x !== p) })}>✕</button>
            </div>
          ))}
        </div>
      )}

      {pane === "notes" && <textarea value={note} onChange={(e) => saveNote(e.target.value)} placeholder="Заметки…" className="h-40 w-full resize-none rounded-xl bg-fg/10 p-2 outline-none" />}

      {pane === "timer" && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            {left === null
              ? <><input type="number" min={1} value={min} onChange={(e) => setMin(+e.target.value || 1)} className="w-14 rounded bg-fg/10 px-1" /> мин
                  <button className={btn} onClick={() => { end.current = Date.now() + min * 60000; setLeft(min * 60); }}>Старт</button></>
              : <><b className="text-lg">{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</b><button className={btn} onClick={() => setLeft(null)}>Стоп</button></>}
          </div>
          <div className="flex gap-1">
            <input value={rText} onChange={(e) => setRText(e.target.value)} placeholder="Напоминание" className="flex-1 rounded bg-fg/10 px-2 py-1 outline-none" />
            <input type="datetime-local" value={rAt} onChange={(e) => setRAt(e.target.value)} className="rounded bg-fg/10 px-1" />
            <button className={btn} onClick={addRem}>+</button>
          </div>
          {reminders.map((r) => (
            <div key={r.id} className="flex justify-between rounded-lg bg-fg/10 px-2 py-1">
              <span>{new Date(r.at).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })} · {r.text}</span>
              <button onClick={() => setState({ reminders: reminders.filter((x) => x.id !== r.id) })}>✕</button>
            </div>
          ))}
        </div>
      )}

      {pane === "text" && (
        <div className="space-y-1">
          <textarea value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Текст…" className="h-20 w-full resize-none rounded-xl bg-fg/10 p-2 outline-none" />
          <div className="flex flex-wrap gap-1">
            <button className={btn} onClick={() => setTxt(clips[0] ?? "")}>Из буфера</button>
            {CMDS.map(([l, f]) => <button key={l} className={btn} onClick={() => setTxt(f(txt))}>{l}</button>)}
            <button className="rounded-lg bg-accent px-2 py-1 text-white" onClick={() => copy(txt)}>Копировать</button>
          </div>
        </div>
      )}
    </div>
  );
}
