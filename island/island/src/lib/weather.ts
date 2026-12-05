import { setState, type Weather } from "../island/store";

const KEY = "island.weather";
export function cached(): Weather | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; }
}
export const describe = (c: number) =>
  c === 0 ? ["☀", "Ясно"] : c <= 3 ? ["⛅", "Облачно"] : c <= 48 ? ["🌫", "Туман"] : c <= 67 ? ["🌧", "Дождь"] :
  c <= 77 ? ["❄", "Снег"] : c <= 82 ? ["🌦", "Ливни"] : ["⛈", "Гроза"];

/** Open-Meteo (без ключа) + геолокация по IP (ipwho.is). Кэш 15 минут. */
export async function refresh(force = false): Promise<Weather | null> {
  const c = cached();
  if (c && !force && Date.now() - c.at < 15 * 60_000) { setState({ weather: c }); return c; }
  try {
    const g = await (await fetch("https://ipwho.is/")).json();
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}` +
      `&current=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,wind_direction_10m,weather_code` +
      `&daily=sunrise,sunset,uv_index_max&timezone=auto&wind_speed_unit=ms&forecast_days=1`;
    const j = await (await fetch(u)).json();
    const w: Weather = {
      city: g.city ?? "", temp: j.current.temperature_2m, hum: j.current.relative_humidity_2m,
      press: j.current.surface_pressure * 0.75006, wind: j.current.wind_speed_10m, dir: j.current.wind_direction_10m,
      code: j.current.weather_code, sunrise: j.daily.sunrise[0].slice(11), sunset: j.daily.sunset[0].slice(11),
      uv: j.daily.uv_index_max[0], at: Date.now()
    };
    localStorage.setItem(KEY, JSON.stringify(w));
    setState({ weather: w });
    return w;
  } catch { if (c) setState({ weather: c }); return c; }
}
