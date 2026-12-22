<div align="center">
  <img src="./docs/vexel.png" alt="Vexel logo" width="96" />
  <h1>Vexel</h1>
</div>

<p align="center">
  <img src="./docs/preview.png" alt="Vexel desktop charting and MetaTrader 5 execution terminal" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/ByteKen/vexel/releases">Releases</a> ·
  <a href="#features">Features</a> ·
  <a href="#get-started">Get Started</a> ·
  <a href="#disclaimer">Disclaimer</a> ·
  <a href="./LICENSE">License</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v0.5.1-2962ff?style=flat-square" alt="Version v0.5.1" />
  <img src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-2962ff?style=flat-square" alt="Platform Windows macOS Linux" />
  <img src="https://img.shields.io/badge/license-GPL--3.0-2962ff?style=flat-square" alt="GPL-3.0 License" />
  <img src="https://img.shields.io/badge/MCP-ready-2962ff?style=flat-square" alt="MCP" />
</p>

<p align="center">
  <a href="https://github.com/ByteKen/vexel/actions/workflows/ci.yml"><img src="https://github.com/ByteKen/vexel/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://m8ven.ai/mcp/byteken/vexel?s=readme"><img src="https://m8ven.ai/badge/mcp/byteken/vexel" alt="M8ven Score" /></a>
</p>

## About

Vexel is a free, open-source charting and trading app for **MetaTrader 5** on **Windows, macOS, and Linux**. It gives you a clean, distraction-free dark workspace connected straight to your own MT5 terminal — fast, minimal, and private.

> [!NOTE]
> **Your data stays on your computer.** No Vexel accounts, no subscriptions, and no telemetry. MT5 broker passwords and optional AI API keys are stored in your operating system's built-in password vault (never in plain JSON), while your drawings, trade history, and journal stay local. Outbound requests are limited to Google Fonts, optional icons via jsDelivr, GitHub update checks, and — only when you use AI Chat — direct calls to your chosen AI provider (or 100% local via Ollama) and optional web research.

## Features

- **Clean Dark Charts:** Distraction-free monochrome candlesticks across all 21 native MT5 timeframes (`1m`–`1M`) plus custom resampled intervals, live candle countdowns, unified `Indicators` menu (EMA, VWAP, volume), and customizable chart colors
- **Direct MT5 Trading:** Market, limit, and stop orders with lot size or `%` risk sizing, default SL/TP, pre-trade risk limits, clickable chart lines (one-click close, break-even, draggable stops), **Close All** layered position closing (`All`, active symbol, winning, or losing), and sleep/wake bridge recovery
- **Bar Replay & Strategy Backtester:** Step candle-by-candle through MT5 history or imported CSV OHLCV files with an isolated in-memory paper broker (`SIM` — hard-blocked from ever touching live MT5 orders), or run Pine `strategy.*` backtests with spread, slippage, and commission friction, equity curves, and CSV export
- **Script Indicators:** Local, read-only Pine Script v5-compatible indicator and strategy engine with built-in indicators, live `input.*` overrides, syntax highlighting, and `.pine` import/export
- **Full Drawing Suite:** Trendlines, channels, brushes, arrows, shapes, direct on-chart multi-line inline text editing (text, callouts, rectangles, order blocks, FVGs), searchable ~1,900 Unicode emoji stamps with corner-handle resizing, Fibonacci & Gann templates, anchored VWAP, fixed-range & anchored volume profiles, forecasting tools, a toggleable floating favorites bar, and a physics-animated **`Q` Radial Favorites** pie menu
- **Built-In AI Chat (BYOK) & Local MCP:** Resizable, hideable sidebar with bring-your-own-key chat (**OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, Groq, Ollama**, or custom OpenAI-compatible endpoints), streamed thinking & collapsible spring activity timeline, reasoning effort controls, chart/image attachments, optional SSRF-guarded web research, and a local non-executing MCP server — AI can read live 32-bin Volume Profiles / Anchored VWAP / session window stats and procedurally draw 30 native editable chart tools (`draw_chart_plan`), never execute live trades
- **Desktop Price Alerts:** Crossing and level alerts with sound and system notifications — even when minimized to the system tray
- **Trade Journal & Calendar:** Log trades with tags, grades, notes, and automatic chart screenshots (including drawings), linked to a monthly P&L calendar with PNG export
- **Pre-Trade Checklist & Economic Calendar:** Built-in order checklist next to the ticket plus weekly macro news pulled locally from your connected MT5 terminal with optional chart pins
- **Auto Setup & Multi-Account Switching:** Automatically locates your MT5 installations, deploys `VexelBridge.ex5`, and switches saved accounts in one click

## Get started

<a id="downloads--unsigned-first-launch"></a>
### 1. Download Vexel

Grab the file for your computer from [Releases](https://github.com/ByteKen/vexel/releases):

| System | Recommended download | Other options |
| :--- | :--- | :--- |
| **Windows** | `Windows_x64.exe` *(installer)* | `.msi`, portable `.zip` *(no install)* |
| **macOS** *(13.3+)* | `MacOS_arm64.dmg` *(Apple Silicon)* or `MacOS_x64.dmg` *(Intel)* | — |
| **Linux** | `Linux_x86_64.AppImage` *(also `arm64`, auto-updates)* | `.deb`, portable `.tar.gz` |

> **Seeing a security warning on first launch?**
> That's normal for free open-source apps that don't pay Apple or Microsoft for a developer certificate:
> - **Windows:** Click **More info → Run anyway**.
> - **macOS:** Drag **Vexel** into **Applications**. On macOS Sequoia / Sonoma, Gatekeeper may say *"Vexel is damaged and can't be opened"* for ad-hoc signed builds — open **Terminal** once and clear the quarantine flag: `xattr -cr /Applications/Vexel.app`
> - **Linux:** Make the `.AppImage` executable (`chmod +x vexel-*_Linux_*.AppImage && ./vexel-*_Linux_*.AppImage`). If your distro lacks `libfuse2` (Ubuntu 22.04+), install `libfuse2` or run with `--appimage-extract-and-run`.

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
npm test && npm run test:scripts                         # Run security & execution-safety tests
cargo test --manifest-path engine/Cargo.toml --locked    # Run Rust engine unit & security tests
```

#### Recompile `bridge/VexelBridge.mq5`

```powershell
& "C:\Program Files\MetaTrader 5\MetaEditor64.exe" /compile:"$PWD\bridge\VexelBridge.mq5" /log
```

#### AI Chat (BYOK) & local MCP

- **In-App AI Chat:** Open **Settings → AI & Agent → In-App Chat** to add your own API key (saved in your OS keyring) or connect a local **Ollama** instance.
- **External MCP clients:** Open **Settings → AI & Agent → External MCP** and point your local client (Claude Desktop, Cursor, Antigravity, Gemini CLI) to `http://127.0.0.1:7420/mcp`. All tools are strictly read-only (`propose_ghost_setup` only previews a dashed setup on the chart for manual review).

#### Project layout

```text
vexel/
├── bridge/    # VexelBridge.mq5 source + compiled VexelBridge.ex5 (v1.48)
├── docs/      # Documentation & preview screenshots
├── engine/    # Rust Tauri v2 desktop backend (MT5 bridge, SQLite, MCP/WS, OS adapters)
├── terminal/  # React 19 + TypeScript + Vite 6 + Tailwind v4 UI
└── tests/     # Security, execution-safety, persistence & release-integrity tests
```

</details>

## Disclaimer

Vexel is an **independent open-source project** and is not affiliated with, sponsored by, or endorsed by MetaQuotes Ltd., TradingView, Inc., or any broker. *MetaTrader 5* and *MQL5* are trademarks of MetaQuotes Ltd.; *TradingView* and *Lightweight Charts* are trademarks of TradingView, Inc.

**Trading involves substantial risk of loss.** This software is provided *"AS IS"* without warranty of any kind and does not constitute financial or investment advice. Always test on a **demo account** first and confirm that local bridge EAs are permitted by your broker or prop firm.

## License & attribution

Licensed under the [GNU General Public License v3.0](./LICENSE) (`GPL-3.0-only`). The standalone MT5 bridge plugin (`bridge/VexelBridge.mq5`) is separately licensed under the [Apache License 2.0](./bridge/LICENSE). See [NOTICE](./NOTICE) for attribution, trademark reservations, and third-party disclosures.

- Charting powered by [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) (`Copyright 2023 TradingView, Inc.`, Apache-2.0) — [tradingview.com](https://www.tradingview.com/).
- Economic calendar events are read locally from your connected MetaTrader 5 terminal.
