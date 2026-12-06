<div align="center">
  <img src="./engine/icons/128x128.png" alt="VEXEL logo" width="96" />
  <h1>VEXEL</h1>
</div>
<p align="center">
  <a href="https://github.com/ByteKen/vexel/releases">Releases</a> ·
  <a href="#features">Features</a> ·
  <a href="#get-started">Get Started</a> ·
  <a href="#disclaimer">Disclaimer</a> ·
  <a href="./LICENSE">License</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v0.1.1-2962ff?style=flat-square" alt="Version v0.1.1" />
  <img src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-2962ff?style=flat-square" alt="Platform Windows macOS Linux" />
  <img src="https://img.shields.io/badge/license-GPL--3.0-2962ff?style=flat-square" alt="GPL-3.0 License" />
  <img src="https://img.shields.io/badge/MCP-ready-2962ff?style=flat-square" alt="MCP" />
</p>

## About

VEXEL is a free, open-source darkroom charting and trading terminal for **MetaTrader 5** on **Windows, macOS, and Linux**. It gives you a modern darkroom charting interface connected directly to your own MT5 terminal — fast, minimal, and local-first.

> [!NOTE]
> **Private and local-first.** No cloud accounts, no subscriptions, and no telemetry. Broker passwords stay encrypted in your system vault (Windows Credential Manager, macOS Keychain, or Linux Secret Service), and all drawings, history, and journal entries stay on your device. The only outbound requests made by VEXEL are loading web fonts from Google Fonts and checking GitHub Releases for signed updates.

## Features

- **Cross-Platform:** Native desktop app for Windows, macOS (Apple Silicon & Intel), and Linux (x64 & arm64) — pairs directly with MetaTrader 5 on Windows, or via Wine / remote tunnel on macOS and Linux
- **Clean Darkroom Charts:** Distraction-free monochrome candlestick charts (`1m`–`1W`) with live bar countdowns, scroll-back history, EMA 21, session VWAP, volume sub-pane, and customizable chart colors
- **Full Drawing Suite:** Trendlines, channels, brushes, arrows, shapes, customizable Fibonacci and Gann tools with reusable templates, anchored VWAP, volume profiles, forecasting tools, and range measurers
- **Direct MT5 Execution:** Place market, limit, and stop orders with manual lots or `%` risk sizing, optional SL/TP defaults, built-in risk guards, and clickable chart position lines with one-click close, break-even, and draggable stops
- **Desktop Price Alerts:** Crossing and threshold alerts with sound and native desktop notifications that still pop up when VEXEL is minimized to the tray
- **Trade Journal & Calendar:** Log trades with setup tags, grades, outcomes, and automatic chart PNG snapshots (with your drawings included), linked to a monthly P&L calendar and exportable as PNG cards
- **Pre-Trade Checklist:** Built-in customizable checklist right beside the order ticket to keep your routine consistent
- **Economic News Calendar:** Live weekly high/medium/low-impact events pulled straight from your connected MetaTrader 5 terminal, with optional chart pins
- **Automatic MT5 Setup & Multi-Account Switching:** Automatically finds your local MT5 installations, installs and updates the bridge EA for you on startup, and lets you switch saved accounts in one click
- **Read-Only AI Assistant Support:** Optional local MCP connection so AI tools can inspect your active chart, pinned drawings, and snapshots or sketch preview setups — without ever executing live trades
- **In-App Updates & Customization:** Signed automatic updates with clean release notes, adjustable UI zoom (`90%`–`125%`), keyboard shortcuts, and optional launch-on-login in the background

## Get started

### Downloads & unsigned first launch

Download the latest installer from [Releases](https://github.com/ByteKen/vexel/releases) *(free open-source builds — no paid Apple/Windows signing certificates)*:

- **Windows:** `vexel-<ver>_Windows_x64.exe` (installer, recommended), `.msi`, or portable `.zip` — if SmartScreen appears, click *More info → Run anyway*.
- **macOS:** `vexel-<ver>_MacOS_arm64.dmg` (Apple Silicon) or `vexel-<ver>_MacOS_x64.dmg` (Intel), or portable `.app.tar.gz`. Drag **Vexel.app** to `/Applications`, then clear the macOS quarantine flag once:
  ```bash
  xattr -cr /Applications/Vexel.app
  ```
- **Linux:** `vexel-<ver>_Linux_x86_64.AppImage` (all-in-one portable), `.deb`, or lightweight `.tar.gz` *(also available for `arm64`)*. For AppImage:
  ```bash
  chmod +x vexel-*_Linux_*.AppImage && ./vexel-*_Linux_*.AppImage
  ```
  *(Optional packages: `libsecret-tools` to save passwords in your keyring, `libnotify-bin` for desktop alerts, `zenity` or `kdialog` for the folder picker.)*

### Connect MetaTrader 5

1. Make sure [MetaTrader 5](https://www.metatrader5.com/) is installed (VEXEL does not bundle MT5). On macOS/Linux, run MT5 with Wine (such as the official macOS `MetaTrader 5.app`, CrossOver, Whisky, Bottles, or `~/.wine`).
2. Launch VEXEL — it automatically scans for your MT5 installation (or Wine prefix) and installs/updates `VexelBridge.ex5` for you. If your folder isn't listed, click **Browse Folder…**.
3. **Windows:** Enable **Algo Trading** (and **Allow DLL imports** for the default fast pipe connection, or switch to **Local TCP** in *Advanced*).
4. **macOS / Linux:** VEXEL connects locally over `127.0.0.1:7410` (stays 100% on your machine). In MT5, go to *Tools → Options → Expert Advisors*, enable **Algo Trading**, and add `127.0.0.1` to the allowed URLs list. *(Optional: forward port `7410` over SSH to link MT5 running on a separate Windows PC/VPS.)*

<details>
<summary>Building from source &amp; developer reference</summary>

#### Prerequisites

- **Node.js 20+** (CI builds with Node 24) and **npm**
- **Rust stable** + platform WebView dependencies (Visual Studio C++ Build Tools on Windows, Xcode CLT on macOS, `libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf` on Ubuntu/Debian)

#### Setup & scripts

```bash
git clone https://github.com/ByteKen/vexel.git
cd vexel
npm install

npm run tauri:dev                                        # Run desktop app in dev mode
npm run tauri:build                                      # Build native installer for current OS
npm run typecheck                                        # TypeScript check
npm test                                                 # Run frontend unit tests (Vitest)
npm run test:scripts                                     # Run release script tests
cargo test --manifest-path engine/Cargo.toml --locked    # Run Rust engine unit tests
```

#### Recompile `bridge/VexelBridge.mq5`

```powershell
& "C:\Program Files\MetaTrader 5\MetaEditor64.exe" /compile:"$PWD\bridge\VexelBridge.mq5" /log
```

#### Connect an AI client (MCP)

Point your local MCP client (Claude Desktop, Cursor, Antigravity, Gemini CLI) to `http://127.0.0.1:7420/mcp`. All tools are strictly read-only (`propose_ghost_setup` only previews a dashed setup on the chart for manual review).

#### Project layout

```text
vexel/
├── bridge/    # VexelBridge.mq5 source + compiled VexelBridge.ex5 (v1.45)
├── engine/    # Rust Tauri v2 desktop backend (MT5 bridge, SQLite, MCP/WS, OS adapters)
├── scripts/   # Cross-platform Tauri runner, changelog generator & release scripts
├── terminal/  # React 19 + TypeScript + Vite 6 + Tailwind v4 UI
└── tests/     # Dedicated test suite (tests/terminal & tests/scripts; Rust tests in engine/tests)
```

</details>

## Disclaimer

VEXEL is an **independent open-source project** and is not affiliated with, sponsored by, or endorsed by MetaQuotes Ltd., TradingView, Inc., or any broker. *MetaTrader 5* and *MQL5* are trademarks of MetaQuotes Ltd.; *TradingView* and *Lightweight Charts* are trademarks of TradingView, Inc.

**Trading involves substantial risk of loss.** This software is provided *"AS IS"* without warranty of any kind and does not constitute financial or investment advice. Always test on a **demo account** first and confirm that local bridge EAs are permitted by your broker or prop firm.

## License & attribution

Licensed under the [GNU General Public License v3.0](./LICENSE) (`GPL-3.0-only`). The standalone MT5 bridge plugin (`bridge/VexelBridge.mq5`) is separately licensed under the [Apache License 2.0](./bridge/LICENSE). See [NOTICE](./NOTICE) for attribution, trademark reservations, and third-party disclosures.

- Charting powered by [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) (`Copyright 2023 TradingView, Inc.`, Apache-2.0) — [tradingview.com](https://www.tradingview.com/).
- Economic calendar events are read locally from your connected MetaTrader 5 terminal.
