import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { notify } from "../island/store";

interface Net { ssid: string; secured: boolean }
interface Vpn { name: string; connected: boolean }

const Switch = ({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) => (
  <button onClick={onClick} className="flex items-center justify-between gap-2 rounded-xl bg-fg/10 px-3 py-2 text-left text-xs">
    <span>{label}</span><i className={`h-4 w-7 rounded-full p-0.5 ${on ? "bg-accent" : "bg-fg/20"}`}><b className={`block h-3 w-3 rounded-full bg-white transition-transform ${on ? "translate-x-3" : ""}`} /></i>
  </button>
);

export default function Control() {
  const [nets, setNets] = useState<Net[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [bt, setBt] = useState<boolean | null>(null);
  const [vpn, setVpn] = useState<Vpn[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);

  useEffect(() => {
    invoke<Net[]>("wifi_scan").then(setNets).catch(() => {});
    invoke<boolean | null>("bt_get").then(setBt).catch(() => {});
    invoke<Vpn[]>("vpn_list").then(setVpn).catch(() => {});
  }, []);

  const connect = async (ssid: string, password: string | null) => {
    await invoke("wifi_connect", { ssid, password }).catch(() => {});
    setAsking(null); setPw(""); notify(`Wi‑Fi: ${ssid}`);
  };
  const power = (a: string) => {
    if ((a === "restart" || a === "shutdown") && confirm !== a) { setConfirm(a); setTimeout(() => setConfirm(null), 3000); return; }
    invoke("power", { action: a });
  };

  return (
    <div className="grid grid-cols-2 gap-3 text-xs">
      <div className="space-y-1">
        <div className="text-[11px] font-semibold opacity-70">Сети Wi‑Fi</div>
        {nets.length === 0 && <div className="opacity-50">Сети не найдены</div>}
        {nets.slice(0, 6).map((n) => (
          <div key={n.ssid} className="flex items-center gap-2 rounded-xl bg-fg/10 px-2 py-1.5">
            <span className="flex-1 truncate">{n.secured ? "🔒 " : ""}{n.ssid}</span>
            {asking === n.ssid ? (
              <>
                <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && connect(n.ssid, pw)}
                  className="w-20 rounded bg-fg/10 px-1 outline-none" />
                <button className="rounded-lg bg-accent px-2 py-0.5 text-white" onClick={() => connect(n.ssid, pw)}>Войти</button>
              </>
            ) : (
              <button className="rounded-lg bg-accent px-2 py-0.5 text-white" onClick={() => (n.secured ? setAsking(n.ssid) : connect(n.ssid, null))}>Подключить</button>
            )}
          </div>
        ))}
      </div>
      <div className="space-y-1">
        {bt !== null && <Switch label="Bluetooth" on={bt} onClick={() => invoke("bt_set", { on: !bt }).then(() => setBt(!bt)).catch(() => notify("Bluetooth: нет доступа"))} />}
        <button className="w-full rounded-xl bg-fg/10 px-3 py-2 text-left" onClick={() => invoke("open_url", { url: "ms-settings:bluetooth" })}>Устройства Bluetooth…</button>
        {vpn.map((v) => (
          <Switch key={v.name} label={`VPN · ${v.name}`} on={v.connected}
            onClick={() => invoke("vpn_toggle", { name: v.name, on: !v.connected }).then(() => setVpn(vpn.map((x) => (x.name === v.name ? { ...x, connected: !x.connected } : x))))} />
        ))}
        <div className="grid grid-cols-2 gap-1 pt-1">
          {([["lock", "Блокировка"], ["sleep", "Сон"], ["restart", "Перезагрузка"], ["shutdown", "Выключение"]] as const).map(([a, l]) => (
            <button key={a} onClick={() => power(a)} className={`rounded-xl px-2 py-2 ${confirm === a ? "bg-red-500 text-white" : "bg-fg/10"}`}>{confirm === a ? "Точно?" : l}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
