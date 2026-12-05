import { useSyncExternalStore } from "react";

export type TabId = "home" | "weather" | "chat" | "control" | "tools" | "settings";
export type Mode = "capsule" | "expanded" | "hidden";
export type Pane = "clip" | "shelf" | "notes" | "timer" | "text";

export interface Weather {
  city: string; temp: number; hum: number; press: number; wind: number; dir: number;
  code: number; sunrise: string; sunset: string; uv: number; at: number;
}
export interface Reminder { id: string; at: number; text: string }

export interface State {
  mode: Mode; tab: TabId; pane: Pane;
  theme: "dark" | "light"; accent: string; character: number;
  widgets: string[];
  provider: "gemini" | "deepseek";
  shelf: string[]; reminders: Reminder[];
  // непостоянное
  preview: Partial<Pick<State, "theme" | "accent" | "character">> | null;
  aiBusy: boolean; timerFired: boolean;
  bridge: { id: string; tool: string; text: string }[];
  weather: Weather | null; clips: string[]; toast: string | null;
  rec: { on: boolean; since: number };
}

export const ALL_WIDGETS = ["player", "area", "fullscreen", "ocr", "qr", "record", "clip", "commands"];
export const WIDGET_LABELS: Record<string, string> = {
  player: "Плеер", area: "Область", fullscreen: "Весь экран", ocr: "Текст с экрана", qr: "QR код",
  record: "Запись экрана", clip: "Буфер", commands: "Команды"
};
const PERSIST = ["theme", "accent", "character", "widgets", "provider", "shelf", "reminders"] as const;

function load(): Partial<State> {
  try {
    const j = JSON.parse(localStorage.getItem("island.v1") ?? "{}");
    return Object.fromEntries(PERSIST.filter((k) => k in j).map((k) => [k, j[k]]));
  } catch { return {}; }
}

let state: State = {
  mode: "capsule", tab: "home", pane: "clip",
  theme: "dark", accent: "#7c8cff", character: 0, widgets: [...ALL_WIDGETS],
  provider: "gemini", shelf: [], reminders: [],
  preview: null, aiBusy: false, timerFired: false, bridge: [],
  weather: null, clips: [], toast: null, rec: { on: false, since: 0 },
  ...load()
};
const subs = new Set<() => void>();

export const getState = () => state;
export function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  if (PERSIST.some((k) => k in patch)) {
    try { localStorage.setItem("island.v1", JSON.stringify(Object.fromEntries(PERSIST.map((k) => [k, state[k]])))); } catch {}
  }
  subs.forEach((f) => f());
}
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), () => sel(state));
}
let toastT = 0;
export function notify(text: string, ms = 2500) {
  setState({ toast: text });
  clearTimeout(toastT);
  toastT = window.setTimeout(() => setState({ toast: null }), ms);
}
