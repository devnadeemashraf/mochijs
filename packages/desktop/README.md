# @mochi/desktop

Native Windows desktop wrapper (**Mochi Studio.exe**), bundled CLI binaries (**mochi.exe**, **create-mochi-app.exe**), portable `.zip` archive, and Windows GUI/silent installer (**Mochi-Studio-Setup.exe**).

## Build Windows Installer & Portable Binaries

Run on Windows x64:

```bash
pnpm --filter @mochi/desktop package:win
```

Emitted under `packages/desktop/release-win/`:

- `win-unpacked/Mochi Studio.exe` — Native Electron desktop shell launching Mochi Studio directly
- `win-unpacked/bin/mochi.exe` & `create-mochi-app.exe` — Native Windows CLI wrappers using bundled runtime + portable engine
- `Mochi-Studio-0.1.0-win-x64-portable.zip` — Portable zero-install archive
- `Mochi-Studio-Setup-0.1.0-win-x64.exe` — Native Windows installer registering shortcuts, Add/Remove Programs uninstaller, and adding `bin\` to Windows User `PATH` (`HKCU\Environment\Path`)
