import { useEffect, useRef } from "react";
import { useStore } from "../island/store";
import { describe, refresh } from "../lib/weather";

/** Анимация числа: rAF живёт ~600 мс и останавливается. */
function Num({ v, d = 0 }: { v: number; d?: number }) {
  const r = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0; const t0 = performance.now();
    const f = (t: number) => {
      const p = Math.min(1, (t - t0) / 600);
      if (r.current) r.current.textContent = (v * (1 - Math.pow(1 - p, 3))).toFixed(d);
      if (p < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [v, d]);
  return <span ref={r}>0</span>;
}

const Tile = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="rounded-xl bg-fg/10 p-2"><div className="text-[10px] opacity-60">{k}</div><div className="text-base font-semibold">{children}</div></div>
);

export default function Weather() {
  const w = useStore((s) => s.weather);
  useEffect(() => { refresh(); }, []);
  if (!w) return <div className="p-4 opacity-60">Загрузка погоды…</div>;
  const [icon, text] = describe(w.code);
  return (
    <div className="grid grid-cols-[150px_1fr] gap-2">
      <div className="rounded-xl bg-accent/30 p-3">
        <div className="text-[11px] opacity-70">{w.city}</div>
        <div className="text-4xl font-light"><Num v={w.temp} />°</div>
        <div>{icon} {text}</div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Tile k="Ветер">
          <span className="inline-block origin-center transition-transform" style={{ transform: `rotate(${w.dir + 180}deg)` }}>↑</span>{" "}
          <Num v={w.wind} d={1} /> <small className="text-[10px] opacity-60">м/с</small>
        </Tile>
        <Tile k="Давление"><Num v={w.press} /> <small className="text-[10px] opacity-60">мм</small></Tile>
        <Tile k="Влажность"><Num v={w.hum} />%</Tile>
        <Tile k="Восход">{w.sunrise}</Tile>
        <Tile k="Закат">{w.sunset}</Tile>
        <Tile k="УФ‑индекс"><Num v={w.uv} d={1} /></Tile>
      </div>
    </div>
  );
}
