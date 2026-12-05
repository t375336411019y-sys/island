import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ALL_WIDGETS, WIDGET_LABELS, getState, setState, useStore } from "../island/store";
import { CHARS } from "../characters/chars";
import { Character } from "../characters/Character";

const ACCENTS = ["#7c8cff", "#ff6b81", "#34c759", "#ffb020", "#25c2e6", "#c06bff", "#ff7a3d", "#9aa0a6"];
type P = NonNullable<ReturnType<typeof getState>["preview"]>;
const pv = (p: P | null) => setState({ preview: p });

/** Наведение на любой параметр → мини-окно сверху + остров живьём применяет изменение; уход курсора откатывает. */
function Preview() {
  const p = useStore((s) => s.preview);
  const theme = useStore((s) => s.theme), accent = useStore((s) => s.accent), ch = useStore((s) => s.character);
  if (!p) return null;
  const t = p.theme ?? theme, a = p.accent ?? accent, c = p.character ?? ch;
  return (
    <div className="pointer-events-none fixed right-3 top-12 z-20 w-40 rounded-2xl border border-fg/20 p-3 shadow-2xl"
      style={{ background: t === "dark" ? "#0b0b0e" : "#f4f4f7", color: t === "dark" ? "#f2f2f5" : "#15151a" }}>
      <div className="mb-2 text-[10px] opacity-60">Предпросмотр</div>
      <div className="flex items-center gap-2 rounded-full px-3 py-1" style={{ background: t === "dark" ? "#000" : "#fff" }}>
        <Character id={c} follow={false} /><span className="text-[11px]">14:43</span>
        <i className="ml-auto h-3 w-3 rounded-full" style={{ background: a }} />
      </div>
    </div>
  );
}

const Sec = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <div className="mb-3"><div className="mb-1 text-[11px] font-semibold opacity-60">{t}</div>{children}</div>
);

export default function Settings() {
  const theme = useStore((s) => s.theme), accent = useStore((s) => s.accent), ch = useStore((s) => s.character), widgets = useStore((s) => s.widgets);
  const [auto, setAuto] = useState(false);
  useEffect(() => { invoke<boolean>("autostart_get").then(setAuto).catch(() => {}); }, []);
  return (
    <div className="text-xs" onMouseLeave={() => pv(null)}>
      <Preview />
      <Sec t="Тема (Alt+Shift+T)">
        <div className="flex gap-1">
          {(["dark", "light"] as const).map((t) => (
            <button key={t} onMouseEnter={() => pv({ theme: t })} onMouseLeave={() => pv(null)} onClick={() => setState({ theme: t })}
              className={`rounded-lg px-3 py-1 ${t === theme ? "bg-accent text-white" : "bg-fg/10"}`}>{t === "dark" ? "Тёмная" : "Светлая"}</button>
          ))}
        </div>
      </Sec>
      <Sec t="Цвет острова">
        <div className="flex flex-wrap items-center gap-1.5">
          {ACCENTS.map((c) => (
            <button key={c} style={{ background: c }} onMouseEnter={() => pv({ accent: c })} onMouseLeave={() => pv(null)}
              onClick={() => setState({ accent: c })} className={`h-6 w-6 rounded-full ${c === accent ? "ring-2 ring-fg" : ""}`} />
          ))}
          <input type="color" value={accent} onChange={(e) => setState({ accent: e.target.value })} className="h-6 w-8 cursor-pointer bg-transparent" />
        </div>
      </Sec>
      <Sec t={`Персонаж — ${CHARS[ch].name}`}>
        <div className="grid grid-cols-5 gap-1.5">
          {CHARS.map((c, i) => (
            <button key={c.name} title={c.name} onMouseEnter={() => pv({ character: i })} onMouseLeave={() => pv(null)} onClick={() => setState({ character: i })}
              className={`flex h-9 items-center justify-center rounded-xl bg-black/80 ${i === ch ? "ring-2 ring-accent" : ""}`}>
              <Character id={i} follow={false} />
            </button>
          ))}
        </div>
      </Sec>
      <Sec t="Виджеты главной">
        <div className="grid grid-cols-4 gap-1">
          {ALL_WIDGETS.map((w) => {
            const on = widgets.includes(w);
            return (
              <button key={w} onClick={() => setState({ widgets: on ? widgets.filter((x) => x !== w) : [...widgets, w] })}
                className={`rounded-lg px-2 py-1 ${on ? "bg-accent text-white" : "bg-fg/10"}`}>{WIDGET_LABELS[w]}</button>
            );
          })}
        </div>
      </Sec>
      <Sec t="Система">
        <button onClick={() => invoke("autostart_set", { on: !auto }).then(() => setAuto(!auto))}
          className={`rounded-lg px-3 py-1 ${auto ? "bg-accent text-white" : "bg-fg/10"}`}>Запуск вместе с Windows</button>
        <span className="ml-2 opacity-50">Выход — значок острова в трее</span>
      </Sec>
      <div className="opacity-50">Alt+Space — показать/свернуть · ПКМ по плитке — скрыть · перетаскивание — порядок</div>
    </div>
  );
}
