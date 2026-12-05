export function hexToRgb(h: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(h);
  if (!m) return "124 140 255";
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}
