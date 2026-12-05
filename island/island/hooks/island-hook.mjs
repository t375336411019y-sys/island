#!/usr/bin/env node
// Хук PreToolUse для Claude Code: спрашивает решение у острова. Если остров не запущен — "ask" (штатный запрос).
import net from "node:net";
let raw = ""; process.stdin.on("data", (d) => (raw += d)).on("end", () => {
  let j = {}; try { j = JSON.parse(raw); } catch {}
  const text = typeof j.tool_input === "object" ? (j.tool_input.command ?? j.tool_input.file_path ?? JSON.stringify(j.tool_input)) : "";
  const done = (decision) => {
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: decision } }));
    process.exit(0);
  };
  const s = net.connect(47831, "127.0.0.1");
  s.on("error", () => done("ask"));
  s.on("connect", () => s.write(JSON.stringify({ id: String(Date.now()) + Math.random().toString(36).slice(2, 6), tool: j.tool_name ?? "Claude Code", text: String(text).slice(0, 400) }) + "\n"));
  let buf = ""; s.on("data", (d) => { buf += d; if (buf.includes("\n")) done(buf.trim() === "allow" || buf.trim() === "deny" ? buf.trim() : "ask"); });
});
