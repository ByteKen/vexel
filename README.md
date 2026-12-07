<div align="center">
  <img src="./engine/icons/128x128.png" alt="Vexel logo" width="96" />
  <h1>Vexel</h1>
</div>
<p align="center">
  <a href="https://github.com/ByteKen/vexel/releases">Releases</a> ·
  <a href="#features">Features</a> ·
  <a href="#get-started">Get Started</a> ·
  <a href="#disclaimer">Disclaimer</a> ·
  <a href="./LICENSE">License</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v0.2.0-2962ff?style=flat-square" alt="Version v0.2.0" />
  <img src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-2962ff?style=flat-square" alt="Platform Windows macOS Linux" />
  <img src="https://img.shields.io/badge/license-GPL--3.0-2962ff?style=flat-square" alt="GPL-3.0 License" />
  <img src="https://img.shields.io/badge/MCP-ready-2962ff?style=flat-square" alt="MCP" />
</p>

## About

Vexel is a free, open-source charting and trading app for **MetaTrader 5** on **Windows, macOS, and Linux**. It gives you a clean, distraction-free dark workspace connected straight to your own MT5 terminal — fast, minimal, and private.

> [!NOTE]
> **Your data stays on your computer.** No accounts, no subscriptions, and no tracking. Broker passwords are saved in your operating system's built-in password vault, and your drawings, trade history, and journal stay local. Vexel only goes online to load fonts (Google Fonts) and check GitHub for updates.

## Features

- **Cross-Platform:** Native desktop app for Windows, macOS (Apple Silicon & Intel), and Linux
- **Clean Dark Charts:** Distraction-free monochrome candlesticks (all 21 native MT5 timeframes `1m`–`1M`, custom intervals with pinned favorites), live candle countdowns, unified `Indicators` menu (EMA 21, VWAP, volume), and customizable colors
- **Script Indicators:** Local, read-only scripting engine compatible with common Pine Script v5 indicator syntax (plus simulated `SIM` strategy arrow previews), 6 starter templates, live `input.*` parameters, and `.pine` import/export
- **Full Drawing Suite:** Trendlines, channels, brushes, arrows, shapes, customizable Fibonacci and Gann tools with saved templates, anchored VWAP, volume profiles, forecasting tools, and a reorderable floating favorites bar
- **Direct MT5 Trading:** Place market, limit, and stop orders with lot size or `%` risk sizing, default SL/TP, risk limits, and clickable chart lines for one-click close, break-even, and draggable stops
- **Desktop Price Alerts:** Crossing and level alerts with sound and system notifications — even when minimized to the tray
- **Trade Journal & Calendar:** Save trades with tags, grades, notes, and automatic chart screenshots (with your drawings), linked to a monthly P&L calendar you can export as PNG
- **Pre-Trade Checklist:** Built-in checklist next to the order panel to keep your routine consistent
- **Economic News Calendar:** Weekly high, medium, and low-impact news pulled straight from your connected MT5 terminal, with optional chart pins
- **Auto Setup & Multi-Account Switching:** Finds your MT5 folders automatically, installs the helper plugin for you, and lets you switch saved accounts in one click
- **Optional AI Assistant Support:** Read-only local MCP support so AI tools can inspect your chart or sketch preview setups — they can never place or modify live trades
- **Automatic Updates & Customization:** One-click signed updates with release notes, zoom (`90%`–`125%`), keyboard shortcuts, and optional launch on startup

## Get started

<a id="downloads--unsigned-first-launch"></a>
### 1. Download Vexel

Grab the file for your computer from [Releases](https://github.com/ByteKen/vexel/releases):

| System | Recommended download | Other options |
| :--- | :--- | :--- |
| **Windows** | `Windows_x64.exe` *(installer)* | `.msi`, portable `.zip` *(no install)* |
| **macOS** | `MacOS_arm64.dmg` *(M1–M4)* or `MacOS_x64.dmg` *(Intel)* | portable `.app.tar.gz` |
| **Linux** | `Linux_x86_64.AppImage` *(also `arm64`)* | `.deb`, portable `.tar.gz` |

> **Seeing a security warning on first launch?**
> That's normal for free open-source apps that don't pay Apple or Microsoft for a developer certificate:
> - **Windows:** Click **More info → Run anyway**.
> - **macOS:** Drag **Vexel** into **Applications**, then open the **Terminal** app once and run: `xattr -cr /Applications/Vexel.app`
> - **Linux:** Right-click the `.AppImage` → **Properties** → allow running as a program (or run `chmod +x vexel-*_Linux_*.AppImage && ./vexel-*_Linux_*.AppImage`).

### 2. Connect MetaTrader 5

1. Make sure [MetaTrader 5](https://www.metatrader5.com/) is installed *(Vexel does not include MT5)*.
2. Open **Vexel** — it automatically finds your MT5 folder and installs the bridge plugin (`VexelBridge.ex5`). If your folder isn't listed, click **Browse Folder…**.
3. Enter your MT5 login, password, and broker server, then click **Connect**. In MT5, make sure **Algo Trading** is turned on *(on Windows, also enable **Allow DLL imports**)*.

<details>
<summary>Using macOS, Linux, or a remote VPS?</summary>

- **Running MT5 on Mac/Linux:** Install MT5 through Wine (official macOS `MetaTrader 5.app`, CrossOver, Whisky, Bottles, or `~/.wine`). Vexel will scan your Wine folder automatically.
- **Allow local connection in MT5:** Go to *Tools → Options → Expert Advisors*, enable **Algo Trading**, and add `127.0.0.1` to allowed URLs (stays strictly on your computer via port `7410`).
- **Remote Windows PC / VPS:** Forward port `7410` over SSH to connect Vexel to an MT5 terminal on another machine.
- **Optional Linux packages:** `libsecret-tools` (save passwords in keyring), `libnotify-bin` (desktop alerts), and `zenity` or `kdialog` (folder picker).

</details>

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
├── bridge/    # VexelBridge.mq5 source + compiled VexelBridge.ex5 (v1.46)
├── engine/    # Rust Tauri v2 desktop backend (MT5 bridge, SQLite, MCP/WS, OS adapters)
├── scripts/   # Cross-platform Tauri runner, changelog generator & release scripts
├── terminal/  # React 19 + TypeScript + Vite 6 + Tailwind v4 UI
└── tests/     # Dedicated test suite (tests/terminal & tests/scripts; Rust tests in engine/tests)
```

</details>

## Disclaimer

Vexel is an **independent open-source project** and is not affiliated with, sponsored by, or endorsed by MetaQuotes Ltd., TradingView, Inc., or any broker. *MetaTrader 5* and *MQL5* are trademarks of MetaQuotes Ltd.; *TradingView* and *Lightweight Charts* are trademarks of TradingView, Inc.

**Trading involves substantial risk of loss.** This software is provided *"AS IS"* without warranty of any kind and does not constitute financial or investment advice. Always test on a **demo account** first and confirm that local bridge EAs are permitted by your broker or prop firm.

## License & attribution

Licensed under the [GNU General Public License v3.0](./LICENSE) (`GPL-3.0-only`). The standalone MT5 bridge plugin (`bridge/VexelBridge.mq5`) is separately licensed under the [Apache License 2.0](./bridge/LICENSE). See [NOTICE](./NOTICE) for attribution, trademark reservations, and third-party disclosures.

- Charting powered by [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) (`Copyright 2023 TradingView, Inc.`, Apache-2.0) — [tradingview.com](https://www.tradingview.com/).
- Economic calendar events are read locally from your connected MetaTrader 5 terminal.
