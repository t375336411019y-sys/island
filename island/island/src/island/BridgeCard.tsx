import { invoke } from "@tauri-apps/api/core";
import { getState, setState, useStore } from "./store";

export function BridgeCard() {
  const q = useStore((s) => s.bridge);
  if (!q.length) return null;
  const r = q[0];
  const reply = (decision: "allow" | "deny" | "ask") => {
    invoke("bridge_answer", { id: r.id, decision }).catch(() => {});
    setState({ bridge: getState().bridge.filter((x) => x.id !== r.id) });
  };
  return (
    <div className="bridge">
      <b>{r.tool}</b>
      <code>{r.text}</code>
      <div>
        <button className="ok" onClick={() => reply("allow")}>Разрешить</button>
        <button onClick={() => reply("deny")}>Отклонить</button>
        <button onClick={() => reply("ask")}>В терминал</button>
      </div>
    </div>
  );
}
