# Запуск в PowerShell из корня проекта. Нужны: Node 18+, Rust (MSVC), Build Tools C++.
npm install
npx tauri icon app-icon.png
npm run tauri build
Write-Host "EXE:       src-tauri\target\release\island.exe"
Write-Host "Installer: src-tauri\target\release\bundle\nsis\"
