import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import jsQR from "jsqr";

type Tool = "arrow" | "rect" | "text" | "blur";
interface Shape { t: Tool; x1: number; y1: number; x2: number; y2: number; c: string; text?: string }
interface Rect { x: number; y: number; w: number; h: number }
const COLORS = ["#ff3b30", "#ffcc00", "#34c759", "#0a84ff", "#ffffff", "#000000"];
const mode = new URLSearchParams(location.search).get("mode") ?? "area";

function drawShapes(ctx: CanvasRenderingContext2D, list: Shape[], img: HTMLImageElement, kk: number) {
  for (const s of list) {
    const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2), w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
    ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.lineCap = "round";
    if (s.t === "rect") ctx.strokeRect(x, y, w, h);
    else if (s.t === "arrow") {
      const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s.x2, s.y2);
      ctx.lineTo(s.x2 - 14 * Math.cos(a - 0.4), s.y2 - 14 * Math.sin(a - 0.4));
      ctx.lineTo(s.x2 - 14 * Math.cos(a + 0.4), s.y2 - 14 * Math.sin(a + 0.4));
      ctx.closePath(); ctx.fill();
    } else if (s.t === "text") {
      ctx.font = "600 18px 'Segoe UI', sans-serif"; ctx.textBaseline = "top"; ctx.fillText(s.text ?? "", s.x1, s.y1);
    } else if (s.t === "blur" && w > 2 && h > 2) { // пикселизация скрываемой области
      const sw = Math.max(1, Math.round(w / 9)), sh = Math.max(1, Math.round(h / 9));
      const o = document.createElement("canvas"); o.width = sw; o.height = sh;
      o.getContext("2d")!.drawImage(img, x * kk, y * kk, w * kk, h * kk, 0, 0, sw, sh);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(o, 0, 0, sw, sh, x, y, w, h); ctx.imageSmoothingEnabled = true;
    }
  }
}

export default function Capture() {
  const cv = useRef<HTMLCanvasElement>(null);
  const img = useRef<HTMLImageElement>(new Image());
  const selR = useRef<Rect | null>(null);
  const shapes = useRef<Shape[]>([]);
  const cur = useRef<Shape | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [phase, setPhase] = useState<"select" | "edit">("select");
  const [sel, setSel] = useState<Rect | null>(null);
  const [tool, setTool] = useState<Tool>("arrow");
  const [color, setColor] = useState(COLORS[0]);
  const [textIn, setTextIn] = useState<{ x: number; y: number; v: string } | null>(null);
  const [out, setOut] = useState<{ text: string; tr?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const phaseR = useRef(phase); phaseR.current = phase;

  const close = () => invoke("capture_close");
  const kk = () => img.current.naturalWidth / innerWidth;

  const paint = () => {
    const c = cv.current; if (!c || !img.current.complete) return;
    const ctx = c.getContext("2d")!; const W = innerWidth, H = innerHeight;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(img.current, 0, 0, W, H);
    const s = selR.current;
    if (s) {
      ctx.fillStyle = "rgba(0,0,0,.45)";
      ctx.fillRect(0, 0, W, s.y); ctx.fillRect(0, s.y + s.h, W, H - s.y - s.h); ctx.fillRect(0, s.y, s.x, s.h); ctx.fillRect(s.x + s.w, s.y, W - s.x - s.w, s.h);
    }
    drawShapes(ctx, cur.current ? [...shapes.current, cur.current] : shapes.current, img.current, kk());
    if (s) { ctx.strokeStyle = "#0a84ff"; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.strokeRect(s.x, s.y, s.w, s.h); ctx.setLineDash([]); }
  };

  const exportPng = (): string => {
    const k = kk(), s = selR.current!;
    const c = document.createElement("canvas"); c.width = Math.round(s.w * k); c.height = Math.round(s.h * k);
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img.current, s.x * k, s.y * k, s.w * k, s.h * k, 0, 0, c.width, c.height);
    ctx.setTransform(k, 0, 0, k, -s.x * k, -s.y * k);
    drawShapes(ctx, shapes.current, img.current, k);
    return c.toDataURL("image/png").split(",")[1];
  };

  const finish = async () => { await invoke("clip_set_image", { png: exportPng() }); close(); };
  const runOcr = async () => {
    setBusy(true);
    try {
      const text = (await invoke<string>("ocr", { png: exportPng() })).trim();
      setOut({ text: text || "Текст не найден" });
      if (text) {
        const tl = /[а-яё]/i.test(text) ? "en" : "ru";   // перевод: неофициальный endpoint Google Translate
        fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${tl}&dt=t&q=${encodeURIComponent(text)}`)
          .then((r) => r.json()).then((j) => setOut({ text, tr: (j[0] as string[][]).map((x) => x[0]).join("") })).catch(() => {});
      }
    } catch { setOut({ text: "OCR недоступен" }); }
    setBusy(false);
  };

  // загрузка снимка
  useEffect(() => {
    const c = cv.current!; c.width = innerWidth; c.height = innerHeight;
    invoke<string>("capture_get").then((url) => {
      img.current.onload = () => {
        paint();
        if (mode === "full") { selR.current = { x: 0, y: 0, w: innerWidth, h: innerHeight }; finish(); }
        if (mode === "qr") {
          const o = document.createElement("canvas"); o.width = img.current.naturalWidth; o.height = img.current.naturalHeight;
          const x = o.getContext("2d")!; x.drawImage(img.current, 0, 0);
          const d = x.getImageData(0, 0, o.width, o.height);
          const r = jsQR(d.data, d.width, d.height);
          if (r) { invoke("clip_set", { text: r.data }); setOut({ text: r.data }); } else setOut({ text: "QR не найден" });
        }
      };
      img.current.src = url;
    });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); if (e.key === "z" && e.ctrlKey) { shapes.current.pop(); paint(); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  const down = (e: React.MouseEvent) => {
    if (e.button === 2) { selR.current = null; shapes.current = []; setSel(null); setPhase("select"); setOut(null); paint(); return; }
    if (mode === "qr") return;
    start.current = { x: e.clientX, y: e.clientY };
    if (phaseR.current === "edit") {
      if (tool === "text") { setTextIn({ x: e.clientX, y: e.clientY, v: "" }); start.current = null; return; }
      cur.current = { t: tool, x1: e.clientX, y1: e.clientY, x2: e.clientX, y2: e.clientY, c: color };
    }
  };
  const move = (e: React.MouseEvent) => {
    const s0 = start.current; if (!s0) return;
    if (phaseR.current === "select") selR.current = { x: Math.min(s0.x, e.clientX), y: Math.min(s0.y, e.clientY), w: Math.abs(e.clientX - s0.x), h: Math.abs(e.clientY - s0.y) };
    else if (cur.current) { cur.current.x2 = e.clientX; cur.current.y2 = e.clientY; }
    paint();
  };
  const up = () => {
    if (!start.current) return; start.current = null;
    if (phaseR.current === "select") {
      const s = selR.current;
      if (s && s.w > 6 && s.h > 6) { setSel(s); setPhase("edit"); if (mode === "ocr") setTimeout(runOcr, 0); } else selR.current = null;
    } else if (cur.current) { shapes.current.push(cur.current); cur.current = null; }
    paint();
  };

  const bar = "rounded-lg bg-white/15 px-2 py-1 hover:bg-white/30";
  const tb = sel ? { left: Math.max(8, Math.min(sel.x, innerWidth - 470)), top: Math.min(sel.y + sel.h + 8, innerHeight - 44) } : null;

  return (
    <div className="fixed inset-0 select-none bg-black text-xs text-white" onContextMenu={(e) => e.preventDefault()}>
      <canvas ref={cv} className="absolute inset-0 cursor-crosshair" onMouseDown={down} onMouseMove={move} onMouseUp={up} />
      {phase === "edit" && tb && (
        <div className="absolute flex items-center gap-1 rounded-xl bg-neutral-900/95 p-1.5 shadow-xl" style={tb}>
          {([["arrow", "➚"], ["rect", "▭"], ["text", "T"], ["blur", "▒"]] as const).map(([t, l]) => (
            <button key={t} onClick={() => setTool(t)} className={`${bar} w-7 ${tool === t ? "!bg-blue-500" : ""}`} title={t}>{l}</button>
          ))}
          {COLORS.map((c) => <button key={c} onClick={() => setColor(c)} style={{ background: c }} className={`h-4 w-4 rounded-full ${c === color ? "ring-2 ring-white" : ""}`} />)}
          <button className={bar} onClick={() => { shapes.current.pop(); paint(); }}>↶</button>
          <button className={bar} onClick={runOcr} disabled={busy}>{busy ? "…" : "OCR"}</button>
          <button className="rounded-lg bg-blue-500 px-3 py-1" onClick={finish}>Готово</button>
          <button className={bar} onClick={close}>✕</button>
        </div>
      )}
      {textIn && (
        <input autoFocus value={textIn.v} style={{ left: textIn.x, top: textIn.y, color }} className="absolute bg-black/40 px-1 text-lg font-semibold outline-none"
          onChange={(e) => setTextIn({ ...textIn, v: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") { shapes.current.push({ t: "text", x1: textIn.x, y1: textIn.y, x2: textIn.x, y2: textIn.y, c: color, text: textIn.v }); setTextIn(null); paint(); }
            if (e.key === "Escape") setTextIn(null);
          }} />
      )}
      {out && (
        <div className="absolute bottom-4 right-4 w-96 space-y-2 rounded-2xl bg-neutral-900/95 p-3 shadow-2xl">
          <div className="max-h-32 overflow-auto whitespace-pre-wrap">{out.text}</div>
          {out.tr && <div className="max-h-32 overflow-auto whitespace-pre-wrap border-t border-white/15 pt-2 text-blue-300">{out.tr}</div>}
          <div className="flex gap-1">
            <button className={bar} onClick={() => invoke("clip_set", { text: out.text })}>Копировать</button>
            {out.tr && <button className={bar} onClick={() => invoke("clip_set", { text: out.tr })}>Копировать перевод</button>}
            <button className={`${bar} ml-auto`} onClick={close}>Закрыть</button>
          </div>
        </div>
      )}
    </div>
  );
}
