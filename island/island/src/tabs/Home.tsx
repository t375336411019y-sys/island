import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Player, EdgeViz } from "./Player";
import { getState, setState, useStore, WIDGET_LABELS } from "../island/store";

const capture = (mode: string) => invoke("capture_start", { mode }).then(() => setState({ mode: "capsule" })).catch(() => {});

export default function Home() {
  const widgets = useStore((s) => s.widgets);
  const recOn = useStore((s) => s.rec.on);
  const [askSound, setAskSound] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const buttons = widgets.filter((w) => w !== "player");
  const hasPlayer = widgets.includes("player");

  const act = (id: string) => {
    if (id === "area" || id === "fullscreen" || id === "ocr" || id === "qr") return capture(id === "fullscreen" ? "full" : id);
    if (id === "record") return recOn ? import("../lib/recorder").then((m) => m.stopRecording()) : setAskSound(true);
    if (id === "clip") return setState({ tab: "tools", pane: "clip" });
    if (id === "commands") return setState({ tab: "tools", pane: "text" });
  };
  const hide = (id: string) => setState({ widgets: getState().widgets.filter((w) => w !== id) });
  const drop = (to: string) => {
    if (!from || from === to) return;
    const w = [...getState().widgets]; w.splice(w.indexOf(from), 1); w.splice(w.indexOf(to), 0, from);
    setState({ widgets: w }); setFrom(null);
  };
  const rec = (a: "none" | "system" | "both") => { setAskSound(false); import("../lib/recorder").then((m) => m.startRecording(a)); };

  return (
    <div className={`home ${hasPlayer ? "with-player" : "no-player"}`}>
      {hasPlayer && <Player />}
      <div className="grid" style={{ ["--cols" as string]: Math.max(1, Math.min(2, Math.ceil(buttons.length / 4))) }}>
        {buttons.map((id) => (
          <button key={id} draggable className="tile" title="Перетащите, чтобы переставить · ПКМ — скрыть"
            onDragStart={() => setFrom(id)} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(id)}
            onClick={() => act(id)} onContextMenu={(e) => { e.preventDefault(); hide(id); }}>
            {id === "record" && recOn ? "Стоп записи" : WIDGET_LABELS[id]}
          </button>
        ))}
        {askSound && (
          <div className="col-span-full rounded-xl bg-fg/10 p-2 text-[11px]">
            <div className="mb-1 opacity-70">Звук в записи</div>
            <div className="flex gap-1">
              {([["none", "Без звука"], ["system", "Звук компьютера"], ["both", "Компьютер и микрофон"]] as const).map(([k, l]) => (
                <button key={k} className="rounded-lg bg-fg/10 px-2 py-1 hover:bg-accent" onClick={() => rec(k)}>{l}</button>
              ))}
            </div>
          </div>
        )}
      </div>
      <EdgeViz />
    </div>
  );
}
