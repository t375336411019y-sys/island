export interface Line { t: number; text: string }
export function parseLrc(s: string): Line[] {
  const out: Line[] = [];
  for (const row of s.split("\n")) {
    const m = row.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);
    if (m && m[3].trim()) out.push({ t: (+m[1] * 60 + +m[2]) * 1000, text: m[3].trim() });
  }
  return out;
}
export async function fetchLyrics(artist: string, title: string): Promise<Line[]> {
  try {
    const r = await fetch(`https://lrclib.net/api/get?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(title)}`);
    if (!r.ok) return [];
    const j = await r.json();
    return j.syncedLyrics ? parseLrc(j.syncedLyrics) : [];
  } catch { return []; }
}
