import { lazy, type ComponentType } from "react";
import type { TabId } from "../island/store";

export const TABS: { id: TabId; title: string; icon: string; load: () => Promise<{ default: ComponentType }> }[] = [
  { id: "home",     title: "Главная",    icon: "⌂", load: () => import("./Home") },
  { id: "weather",  title: "Погода",     icon: "☀", load: () => import("./Weather") },
  { id: "chat",     title: "Чат",        icon: "✦", load: () => import("./Chat") },
  { id: "control",  title: "Управление", icon: "⇄", load: () => import("./Control") },
  { id: "tools",    title: "Утилиты",    icon: "✎", load: () => import("./Tools") },
  { id: "settings", title: "Настройки",  icon: "⚙", load: () => import("./Settings") }
];
export const Lazy = Object.fromEntries(TABS.map((t) => [t.id, lazy(t.load)])) as Record<string, ComponentType>;
