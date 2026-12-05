# Island для Windows — стек и архитектура

## 1. Стек (Tauri 2 + Rust + React/TS)
| Слой | Выбор | Почему |
|---|---|---|
| Оболочка | Tauri 2 (WebView2) | нет встроенного Chromium: процесс ~10–20 МБ + WebView2 ~25–40 МБ |
| Бэкенд | Rust, крейт `windows` | прямой доступ к GSMTC (плеер), Shell (fullscreen), Win32 (курсор), WASAPI (громкость) |
| UI | React 18 + TS, свой мини-store (без Redux/Zustand) | минимум зависимостей, ленивые вкладки |
| Анимации | CSS `transform`/`opacity` | композитор GPU, без layout/paint |

## 2. Бюджет ОЗУ 30–60 МБ
- Одно окно, один рендерер (`--renderer-process-limit=1`), отключён фоновый сетевой трафик WebView2.
- Вкладки (`Weather`, `Chat`, `Control`, `Tools`) грузятся через `React.lazy` только при первом открытии; свёрнутый остров вообще не монтирует контент (`mode === "expanded"`).
- `useEffect` везде возвращает cleanup (listen/rAF/таймеры). Тяжёлый ИИ-чат — отдельное окно, которое **уничтожается** при закрытии.
- Release-профиль: `opt-level="s"`, LTO, `panic="abort"`, `strip`.
- Критичная проверка на реальном железе: Task Manager → «Island» + дочерние `msedgewebview2.exe`. Если выше 60 МБ — выгружать WebView в капсуле (показывать нативную капсулу, UI создавать по наведению).

## 3. Сон в фоне
- Rust-сторож: опрос курсора 16 мс **только** пока мышь двигалась <1,5 с, иначе 150 мс; fullscreen-детект раз в секунду (`SHQueryUserNotificationState`).
- События во фронтенд шлются только при изменении (`cursor`, `hover`, `fullscreen`, `edge-hover`).
- `useSleepingLoop`: rAF-цикл глаз останавливается, когда зрачки «догнали» цель; будится событием `cursor`.
- `will-change: transform` ставится на время транзишена (`data-anim="1"`) и снимается в `transitionend`.

## 4. Окно и ввод
Окно 640×360 прозрачное, always-on-top, без иконки в панели задач. Остров рисуется внутри; вне его прямоугольника окно **click-through** (`set_ignore_cursor_events`), реальный rect приходит из React (`set_island_rect`).

## 5. Статус модулей
| Модуль | Статус | Заметки |
|---|---|---|
| Окно, click-through, автоскрытие, `Alt+Space`, `Alt+Shift+T` | написано | проверить с играми в эксклюзивном fullscreen |
| Tailwind 3 | подключён | утилиты — в новых вкладках; ядро острова на CSS (transform-анимации) |
| Персонажи | 25 вариантов | `characters/chars.ts` (данные) + CSS; слежение, «думает», тревога |
| Плеер (GSMTC, обложка+отражение, LRC-слова, визуализатор, громкость плеера) | написано | AIMP/Winamp — только если публикуют SMTC |
| Погода | Open-Meteo + IP-геолокация | кэш 15 мин |
| Чат Gemini/DeepSeek | отдельное окно WebView + подстановка промпта | селекторы сайтов хрупкие; Google может блокировать вход во встроенном WebView |
| Скриншоты | GDI → редактор (стрелки, рамки, текст, пикселизация), копирование в буфер | Lightshot-подобно |
| OCR | Windows.Media.Ocr (языки профиля) + перевод через неофициальный endpoint Google | QR — jsQR |
| Запись экрана | getDisplayMedia + MediaRecorder → `Videos\Island\*.webm`, звук системы и микрофон | формат WebM (не MP4); зависит от WebView2 |
| Центр управления | Wi‑Fi (netsh), Bluetooth (радио on/off), VPN (rasdial), питание | выбор BT-наушников — через параметры Windows |
| Мост Claude Code / Open-Code | TCP 47831 + хук `hooks/island-hook.mjs` | см. `hooks/README.md` |
| Утилиты | буфер, полка (drag&drop), заметки, таймер, напоминания, текстовые команды | |
| Настройки | тема, акцент, персонаж, виджеты; предпросмотр при наведении | |

Код **не компилировался** в среде разработки (нет Windows и сети): ожидайте мелких правок при первой сборке.

## Запуск
```
npm i
npm run tauri dev
npm run tauri build
```
Требуется: Rust (MSVC), Node 18+, WebView2 (есть в Win 10/11).
