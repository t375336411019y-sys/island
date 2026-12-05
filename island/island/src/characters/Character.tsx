import { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { useStore } from "../island/store";
import { useSleepingLoop } from "../hooks/useIdleSleep";
import { CHARS } from "./chars";

const GLYPH: Record<string, string> = { heart: "♥", star: "★", diamond: "◆" };

/** Персонаж: следит за курсором, «думает» при работе ИИ, таращится при таймере. follow=false — статичный превью. */
export function Character({ id, follow = true }: { id: number; follow?: boolean }) {
  const d = CHARS[id] ?? CHARS[0];
  const busy = useStore((s) => s.aiBusy);
  const alarm = useStore((s) => s.timerFired);
  const root = useRef<HTMLDivElement>(null);
  const cur = useRef({ x: 0, y: 0 });
  const target = useRef({ x: 0, y: 0 });

  const wake = useSleepingLoop(() => {
    const c = cur.current, t = target.current;
    c.x += (t.x - c.x) * 0.2; c.y += (t.y - c.y) * 0.2;
    root.current?.style.setProperty("--px", c.x.toFixed(2) + "px");
    root.current?.style.setProperty("--py", c.y.toFixed(2) + "px");
    return Math.abs(t.x - c.x) < 0.05 && Math.abs(t.y - c.y) < 0.05;   // true → цикл засыпает
  });

  useEffect(() => {
    if (!follow) return;
    const un = listen<{ nx: number; ny: number }>("cursor", (e) => {
      target.current = { x: e.payload.nx * 3, y: e.payload.ny * 2 };
      wake();
    });
    return () => { un.then((f) => f()); };
  }, [follow, wake]);

  const mood = follow ? (alarm ? "alarm" : busy ? "think" : "idle") : "idle";
  const glyph = GLYPH[d.shape];
  return (
    <div
      ref={root}
      className={`char ${mood}`}
      data-shape={d.shape} data-acc={d.acc} data-pupil={d.pupil}
      style={{ ["--w" as string]: d.w + "px", ["--h" as string]: d.h + "px", ["--ps" as string]: d.ps + "px", ["--pbg" as string]: d.pbg, ["--gap" as string]: (d.gap ?? 5) + "px", ["--cbg" as string]: d.bg }}
      aria-hidden
    >
      {Array.from({ length: d.eyes }, (_, i) =>
        glyph ? <i key={i} className="eye glyph">{glyph}</i> : <i key={i} className="eye"><b /></i>)}
    </div>
  );
}
