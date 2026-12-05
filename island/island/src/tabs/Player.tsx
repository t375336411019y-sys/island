import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { fetchLyrics, type Line } from "./lrc";

interface Track { title: string; artist: string; playing: boolean; pos_ms: number; dur_ms: number }

/** Опрос раз в секунду только пока вкладка смонтирована; позиция между опросами интерполируется локально. */
export function Player() {
  const [tr, setTr] = useState<Track | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [idx, setIdx] = useState(-1);
  const base = useRef({ pos: 0, at: 0, playing: false });
  const key = useRef("");

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      const t = await invoke<Track>("media_now").catch(() => null);
      if (!alive || !t || !t.title) return;
      base.current = { pos: t.pos_ms, at: performance.now(), playing: t.playing };
      setTr(t);
      const k = t.artist + "|" + t.title;
      if (k !== key.current) {
        key.current = k; setLines([]); setIdx(-1);
        invoke<string | null>("media_cover").then((c) => alive && setCover(c));
        fetchLyrics(t.artist, t.title).then((l) => alive && setLines(l));
      }
    };
    poll();
    const id = setInterval(poll, 1000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // Текущая строка: таймер тикает 250 мс только если есть синхронные слова и трек играет.
  useEffect(() => {
    if (!lines.length || !tr?.playing) return;
    const id = setInterval(() => {
      const p = base.current.pos + (performance.now() - base.current.at);
      let i = -1; for (let j = 0; j < lines.length && lines[j].t <= p; j++) i = j;
      setIdx((o) => (o === i ? o : i));
    }, 250);
    return () => clearInterval(id);
  }, [lines, tr?.playing]);

  const volume = (v: number) => invoke("set_player_volume", { v: v / 100 }).catch(() => {});

  return (
    <div className="player">
      <div className="coverwrap">
        <div className="cover" style={cover ? { backgroundImage: `url(${cover})` } : undefined} />
        <div className="cover reflect" style={cover ? { backgroundImage: `url(${cover})` } : undefined} />
      </div>
      <div className="meta"><b>{tr?.title ?? "Ничего не играет"}</b><small>{tr?.artist}</small></div>
      <div className="lyrics">
        {[idx - 1, idx, idx + 1].map((i, k) => (
          <div key={i} className={k === 1 ? "line cur" : "line"} style={{ transform: `translate3d(0,${(k - 1) * 2}px,0)` }}>{lines[i]?.text ?? ""}</div>
        ))}
      </div>
      <input type="range" min={0} max={100} defaultValue={100} title="Громкость плеера (не системная)" onChange={(e) => volume(+e.target.value)} />
    </div>
  );
}

/** Динамический край: 8 полос из Rust, высота — через CSS-переменные (без перерисовки React). */
export function EdgeViz() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    invoke("set_visualizer", { on: true }).catch(() => {});
    const un = listen<number[]>("audio", (e) =>
      e.payload.forEach((v, i) => el.current?.style.setProperty(`--b${i}`, v.toFixed(2))));
    return () => { un.then((f) => f()); invoke("set_visualizer", { on: false }).catch(() => {}); };
  }, []);
  return <div ref={el} className="edgeviz">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ transform: `scaleY(calc(.15 + var(--b${i}, 0)))` }} />)}</div>;
}
