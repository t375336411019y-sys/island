import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { register } from "@tauri-apps/plugin-global-shortcut";
import { getState, notify, setState, useStore } from "./store";
import { TABS, Lazy } from "../tabs/registry";
import { Character } from "../characters/Character";
import { BridgeCard } from "./BridgeCard";
import { hexToRgb } from "../lib/color";

function useClock() {
  const f = () => new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const [t, setT] = useState(f);
  useEffect(() => {
    let id = 0;
    const tick = () => { setT(f()); id = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50); };
    tick();
    return () => clearTimeout(id);
  }, []);
  return t;
}

function RecBadge() {
  const since = useStore((s) => s.rec.since);
  const [n, setN] = useState(0);
  useEffect(() => { const id = setInterval(() => setN(Math.floor((Date.now() - since) / 1000)), 1000); return () => clearInterval(id); }, [since]);
  return (
    <>
      <i className="recdot" />
      <span>{String(Math.floor(n / 60)).padStart(2, "0")}:{String(n % 60).padStart(2, "0")}</span>
      <button className="recstop" onClick={() => import("../lib/recorder").then((m) => m.stopRecording())}>Стоп</button>
    </>
  );
}

export function Island() {
  const s = useStore((x) => x);
  const mode = s.mode, tab = s.tab;
  const eff = { theme: s.preview?.theme ?? s.theme, accent: s.preview?.accent ?? s.accent, character: s.preview?.character ?? s.character };
  const shell = useRef<HTMLDivElement>(null);
  const visited = useRef(new Set<string>(["home"]));
  visited.current.add(tab);
  const clock = useClock();

  const reportRect = useCallback(() => {
    const r = shell.current?.querySelector(".bg")?.getBoundingClientRect();
    if (r) invoke("set_island_rect", { x: r.x, y: r.y, w: r.width, h: r.height }).catch(() => {});
  }, []);

  // события системы
  useEffect(() => {
    const toggle = () => setState({ mode: getState().mode === "expanded" ? "capsule" : "expanded" });
    const subs = [
      listen<boolean>("fullscreen", (e) => setState({ mode: e.payload ? "hidden" : "capsule" })),
      listen("edge-hover", () => { if (getState().mode === "hidden") setState({ mode: "capsule" }); }),
      listen<boolean>("hover", (e) => { if (getState().mode !== "hidden") setState({ mode: e.payload ? "expanded" : "capsule" }); }),
      listen("toggle", toggle),
      listen<string>("toast", (e) => notify(e.payload)),
      listen<string>("clip", (e) => {
        const t = e.payload.trim();
        if (t) setState({ clips: [t, ...getState().clips.filter((c) => c !== t)].slice(0, 30) });
      }),
      listen<{ id: string; tool: string; text: string }>("bridge-request", (e) =>
        setState({ bridge: [...getState().bridge, e.payload], mode: "expanded" })),
      getCurrentWebview().onDragDropEvent((e) => {
        if (e.payload.type === "drop") {
          const paths = e.payload.paths.filter((p) => !getState().shelf.includes(p));
          if (paths.length) { setState({ shelf: [...paths, ...getState().shelf].slice(0, 30), tab: "tools", pane: "shelf" }); notify("На полке"); }
        }
      })
    ];
    register("Alt+Space", (ev) => { if (ev.state === "Pressed") toggle(); }).catch(() => {});
    register("Alt+Shift+T", (ev) => { if (ev.state === "Pressed") setState({ theme: getState().theme === "dark" ? "light" : "dark" }); }).catch(() => {});
    import("../lib/weather").then((m) => m.refresh());
    reportRect();
    return () => { subs.forEach((p) => p.then((f) => f())); };
  }, [reportRect]);

  // тема / акцент (включая предпросмотр)
  useEffect(() => {
    const r = document.documentElement;
    r.dataset.theme = eff.theme;
    r.style.setProperty("--accent", eff.accent);
    r.style.setProperty("--accent-rgb", hexToRgb(eff.accent));
  }, [eff.theme, eff.accent]);

  // напоминания: один setTimeout на ближайшее
  useEffect(() => {
    if (!s.reminders.length) return;
    const next = s.reminders.reduce((a, b) => (a.at <= b.at ? a : b));
    const id = window.setTimeout(() => {
      setState({ reminders: getState().reminders.filter((r) => r.id !== next.id), timerFired: true, mode: "expanded" });
      notify(next.text || "Напоминание", 8000);
      setTimeout(() => setState({ timerFired: false }), 8000);
    }, Math.min(Math.max(0, next.at - Date.now()), 2_000_000_000));
    return () => clearTimeout(id);
  }, [s.reminders]);

  const pending = s.bridge.length;
  return (
    <div className="stage">
      <div
        ref={shell}
        className={`island ${mode}${s.timerFired ? " alarm" : ""}`}
        onTransitionStart={(e) => { if (e.target === shell.current) shell.current!.dataset.anim = "1"; }}
        onTransitionEnd={(e) => { if (e.target === shell.current && e.propertyName === "transform") { shell.current!.dataset.anim = "0"; reportRect(); } }}
      >
        <div className="bg" />
        <div className="capsule">
          <Character id={eff.character} />
          {s.rec.on ? <RecBadge /> : s.toast ? <span className="toast">{s.toast}</span> : (
            <><span className="clock">{clock}</span>{s.weather && <span className="temp">{Math.round(s.weather.temp)}°</span>}</>
          )}
          {pending > 0 && <span className="badge">{pending}</span>}
        </div>
        {mode === "expanded" && (
          <div className="content">
            <BridgeCard />
            <nav className="tabs">
              {TABS.map((t) => (
                <button key={t.id} className={t.id === tab ? "on" : ""} title={t.title} onClick={() => setState({ tab: t.id })}>{t.icon}</button>
              ))}
            </nav>
            <Suspense fallback={<div className="loading" />}>
              {TABS.map((t) => {
                if (!visited.current.has(t.id)) return null;
                const C = Lazy[t.id];
                return <section key={t.id} hidden={t.id !== tab}><C /></section>;
              })}
            </Suspense>
          </div>
        )}
      </div>
    </div>
  );
}
