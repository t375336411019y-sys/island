export type Shape = "round" | "square" | "pill" | "half" | "heart" | "star" | "diamond";
export type Acc = "" | "ears" | "antenna" | "brows" | "angry" | "sad" | "blush" | "glasses" | "ninja" | "sleepy" | "bulb" | "tentacles";
export interface CharDef {
  name: string; eyes: 1 | 2 | 3; w: number; h: number; shape: Shape;
  bg: string; pupil: "dot" | "none" | "cross"; ps: number; pbg: string; acc: Acc; gap?: number;
}
const D = (name: string, o: Partial<CharDef>): CharDef => ({
  name, eyes: 2, w: 9, h: 11, shape: "round", bg: "#fff", pupil: "dot", ps: 4, pbg: "#000", acc: "", ...o
});
// 25 вариантов. Высота ≤ 18 px — должны помещаться в капсулу 26 px.
export const CHARS: CharDef[] = [
  D("Глазок", {}),
  D("Циклоп", { eyes: 1, w: 14, h: 14, ps: 6 }),
  D("Тройняшка", { eyes: 3, w: 7, h: 9, ps: 3, gap: 4 }),
  D("Сонный", { acc: "sleepy", h: 12 }),
  D("Кот", { acc: "ears", bg: "#ffd166", pbg: "#222", w: 8, h: 12 }),
  D("Робот", { acc: "antenna", shape: "square", bg: "#7cf", pupil: "cross", ps: 6, pbg: "#033" }),
  D("Пришелец", { bg: "#7f7", w: 10, h: 14, ps: 5, acc: "antenna" }),
  D("Ниндзя", { acc: "ninja", h: 8, w: 10 }),
  D("Совёнок", { w: 13, h: 13, ps: 6, bg: "#ffe9b0", acc: "brows" }),
  D("Лягушка", { bg: "#9f9", w: 11, h: 11, acc: "blush", pbg: "#030" }),
  D("Панда", { w: 8, h: 10, bg: "#eee", acc: "ears", pbg: "#000", ps: 5 }),
  D("Призрак", { bg: "#cfe", w: 8, h: 13, pupil: "none", acc: "tentacles" }),
  D("Сердечки", { shape: "heart", bg: "#ff5a7a", pupil: "none", h: 14 }),
  D("Звёздочки", { shape: "star", bg: "#ffd84a", pupil: "none", h: 15 }),
  D("Алмаз", { shape: "diamond", bg: "#6cf", pupil: "none", h: 14 }),
  D("Квадрат", { shape: "square", w: 10, h: 10, ps: 4 }),
  D("Щёлочки", { w: 12, h: 4, shape: "pill", ps: 3, pupil: "none" }),
  D("Монокль", { eyes: 1, w: 13, h: 13, acc: "glasses", ps: 5 }),
  D("Очки", { acc: "glasses", w: 10, h: 10 }),
  D("Злюка", { acc: "angry", bg: "#ffb4a2", pbg: "#600" }),
  D("Грустный", { acc: "sad", bg: "#bcd" }),
  D("Хитрый", { shape: "half", w: 11, h: 9, acc: "brows" }),
  D("Пиксель", { shape: "square", w: 8, h: 8, ps: 4, bg: "#0f0", pbg: "#030", pupil: "cross" }),
  D("Лампочка", { acc: "bulb", bg: "#fff3a0" }),
  D("Медуза", { eyes: 3, w: 6, h: 6, ps: 3, bg: "#f9f", acc: "tentacles", gap: 3 })
];
