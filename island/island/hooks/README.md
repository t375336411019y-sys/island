# Подключение Claude Code
В `~/.claude/settings.json`:
```json
{ "hooks": { "PreToolUse": [ { "matcher": "*", "hooks": [ { "type": "command", "command": "node C:/path/to/island/hooks/island-hook.mjs" } ] } ] } }
```
Запрос появится на острове; «В терминал» (или таймаут 2 мин, или остров выключен) оставляет обычный запрос в консоли.
Open-Code: тот же протокол — TCP 127.0.0.1:47831, одна JSON-строка `{"id","tool","text"}`, ответ `allow|deny|ask`.
