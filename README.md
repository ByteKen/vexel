<div align="center">
  <img src="./docs/tavi.png" alt="Tavi logo" width="96" />
  <h1>Tavi</h1>
</div>

<p align="center">
  <img src="./docs/preview.png" alt="Tavi desktop charting and MetaTrader 5 execution terminal" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/ByteKen/tavi/releases">Releases</a> ·
  <a href="#table-of-contents">Contents</a> ·
  <a href="#downloads--unsigned-first-launch">Download</a> ·
  <a href="#connect-metatrader-5">Connect MT5</a> ·
  <a href="#build-from-source">Build</a> ·
  <a href="./LICENSE">License</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v0.8.0-2962ff?style=flat-square" alt="Version v0.8.0" />
  <img src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-2962ff?style=flat-square" alt="Platform Windows macOS Linux" />
  <img src="https://img.shields.io/badge/license-GPL--3.0-2962ff?style=flat-square" alt="GPL-3.0 License" />
  <img src="https://img.shields.io/badge/MCP-ready-2962ff?style=flat-square" alt="MCP" />
</p>

<p align="center">
  <a href="https://github.com/ByteKen/tavi/actions/workflows/ci.yml"><img src="https://github.com/ByteKen/tavi/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://m8ven.ai/mcp/byteken/tavi?s=readme"><img src="https://m8ven.ai/badge/mcp/byteken/tavi" alt="M8ven Score" /></a>
</p>

Tavi is a free, open-source MetaTrader 5 desktop terminal for Windows, macOS, and Linux. It connects straight to your local MT5 install over a loopback socket and keeps your workspace on disk, with no account or subscription required.

> [!NOTE]
> Everything stays on your machine. MT5 passwords and optional AI API keys live in your OS credential vault instead of plain JSON. Drawings, trade history, bar caches, and journal screenshots stay in local SQLite databases.

## Table of contents

- [Features](#features)
  - [Charts and drawing tools](#charts-and-drawing-tools)
  - [Direct MT5 trading and risk controls](#direct-mt5-trading-and-risk-controls)
  - [Backtesting, stress testing, and AI loop](#backtesting-stress-testing-and-ai-loop)
  - [Bar replay, journal, and Share Studio](#bar-replay-journal-and-share-studio)
  - [AI chat and local MCP](#ai-chat-and-local-mcp)
- [Privacy and data flow](#privacy-and-data-flow)
- [Downloads and first launch](#downloads--unsigned-first-launch)
- [Connect MetaTrader 5](#connect-metatrader-5)
- [Build from source](#build-from-source)
- [Disclaimer](#disclaimer)
- [License and attribution](#license-and-attribution)

## Features

### Charts and drawing tools

Tavi renders charts with TradingView Lightweight Charts v5 across all 21 native MT5 timeframes (`1m` to `1M`) plus custom resampled intervals. Candle colors, live bar countdowns, and built-in overlays (EMA, VWAP, volume) are configured from the top bar.

The local Pine Script v5 engine runs custom indicators and strategies without leaving your machine. Scripts support live `input.*` overrides, `request.security` higher-timeframe lookups, syntax highlighting, and `.pine` import/export.

The drawing toolbar includes trendlines, parallel channels, brushes, arrows, shapes, Fibonacci and Gann templates, anchored VWAP, fixed-range and anchored volume profiles, and risk/reward boxes. Text notes, callouts, rectangles, order blocks, and FVGs edit inline on the chart. You can stamp ~1,900 Unicode emojis with corner resize handles, pin tools to a floating bar, or press `Q` to open the radial favorites menu.

### Direct MT5 trading and risk controls

Orders go straight to your connected MT5 terminal. The ticket supports market, limit, and stop entries with fixed lot sizes or percentage-of-equity risk sizing, default stop-loss and take-profit offsets, a pre-trade checklist, and daily drawdown limits.

Open positions draw directly on the chart with one-click close, move-to-breakeven, and draggable SL/TP lines. A layered Close All control closes all trades, the current symbol only, winners only, or losers only. Desktop price alerts trigger with audio and OS notifications even while minimized to the tray, and the bridge reconnects automatically after system sleep.

### Backtesting, stress testing, and AI loop

Strategy testing runs locally off the main UI thread so large history windows do not freeze the chart.

- Local SQLite bar warehouse (`bars_warehouse.db`) caches deep MT5 history pulls and imported CSV OHLCV datasets.
- The Web Worker Pine v5 simulator supports `Lots`, `Risk%`, and `Units` sizing, `syminfo.pointvalue`, UTC session and calendar built-ins, non-repainting trailing stops, spread/slippage/commission costs, paginated trade tables, and CSV export.
- The Rust Monte Carlo stress tester evaluates trades against prop-firm rules (FTMO, FundedNext, and custom targets) and renders percentile equity fan charts.
- The `/loop` skill in AI Chat generates and tests Pine v5 strategy candidates against an in-sample split while holding back a chronological out-of-sample (OOS) segment the AI never sees. Each step streams live inside Chat Activity.

### Bar replay, journal, and Share Studio

Bar Replay steps candle-by-candle through MT5 history or CSV files using an isolated in-memory paper broker (`SIM`). Replay orders are hard-blocked at the engine boundary and can never reach a live MT5 account.

The Trade Journal stores tags, grades, written notes, and automatic chart screenshots (including drawings) tied to a monthly P&L calendar. Weekly macro events load locally from your MT5 economic calendar and can be pinned onto the chart. Share Studio exports local monthly performance cards and offline QR setup codes with no cloud upload.

### AI chat and local MCP

The collapsible AI sidebar works bring-your-own-key with OpenAI, Anthropic, Google Gemini, OpenRouter, DeepSeek, Groq, Ollama, or any custom OpenAI-compatible server. It supports streamed reasoning traces, effort controls, chart screenshots, and optional SSRF-checked web search.

For external agents such as Claude Desktop, Cursor, or Gemini CLI, enable the local MCP server at `http://127.0.0.1:7420/mcp` under Settings > AI & Agent > External MCP. Every MCP tool is non-executing: agents can inspect market structure, 32-bin volume profiles, session stats, trade history analytics, and deep Pine backtest/OOS/stress results (`validate_pine_script`), draw up to 30 editable chart tools (`draw_chart_plan`), or propose a trade ticket for manual review (`propose_ghost_setup`), but they cannot place live orders.

## Privacy and data flow

| Data or action | Where it lives or goes |
| :--- | :--- |
| MT5 login passwords & AI API keys | OS credential vault (Credential Manager, Keychain, Secret Service) |
| Drawings, journal, screenshots, alerts | Local SQLite database in your Tavi app data directory |
| Historical bar cache for backtesting | Local `bars_warehouse.db` SQLite file |
| MT5 bridge & external MCP server | Loopback only (`127.0.0.1:7410` for MT5, `127.0.0.1:7420` for MCP) |
| Outbound network requests | Google Fonts, optional jsDelivr icons, GitHub Releases update checks, and only when you invoke AI Chat, your chosen provider or web search |

<a id="downloads--unsigned-first-launch"></a>
## Downloads and first launch

Download the latest build from [GitHub Releases](https://github.com/ByteKen/tavi/releases):

| System | Recommended installer | Other builds |
| :--- | :--- | :--- |
| Windows | `Windows_x64.exe` | `.msi`, portable `.zip` (no install) |
| macOS (13.3+) | `MacOS_arm64.dmg` (Apple Silicon) or `MacOS_x64.dmg` (Intel) | `.app.tar.gz` updater archive |
| Linux | `Linux_x86_64.AppImage` or `Linux_arm64.AppImage` | `.deb`, portable `.tar.gz` |

Tavi is free open-source software without a paid Apple or Microsoft signing certificate, so your OS may warn on first launch:

- Windows: click More info, then Run anyway.
- macOS: drag Tavi into Applications. If Gatekeeper reports the ad-hoc build as damaged on Sonoma or Sequoia, clear the quarantine attribute once in Terminal: `xattr -cr /Applications/Tavi.app`
- Linux: mark the file executable (`chmod +x tavi-*_Linux_*.AppImage && ./tavi-*_Linux_*.AppImage`). On Ubuntu 22.04+ without FUSE 2, install `libfuse2` or pass `--appimage-extract-and-run`.

## Connect MetaTrader 5

1. Install [MetaTrader 5](https://www.metatrader5.com/) (not bundled with Tavi).
2. Open Tavi. It scans for MT5 folders automatically and deploys `TaviBridge.ex5`. Use Browse Folder if your install sits in a custom path.
3. Enter your MT5 login, password, and broker server, then connect. Make sure Algo Trading is enabled in MT5 (and Allow DLL imports on Windows).

<details>
<summary>macOS, Linux (Wine), and remote VPS notes</summary>

- Wine on macOS/Linux: Tavi scans official macOS `MetaTrader 5.app`, CrossOver, Whisky, Bottles, and `~/.wine` prefixes automatically.
- MT5 local connection: in Tools > Options > Expert Advisors, enable Algo Trading and add `127.0.0.1` to allowed URLs (port `7410` stays local).
- Remote Windows PC or VPS: forward TCP port `7410` over SSH to connect Tavi to a remote MT5 terminal.
- Optional Linux packages: `libsecret-tools` (keyring storage), `libnotify-bin` (alerts), and `zenity` or `kdialog` (folder picker).

</details>

## Build from source

Prerequisites: Node.js 20+ (CI uses Node 24), npm, Rust stable, and your OS WebView build tools (Visual Studio C++ Build Tools on Windows, Xcode Command Line Tools on macOS, or `libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf` on Debian/Ubuntu).

```bash
git clone https://github.com/ByteKen/tavi.git
cd tavi
npm install

npm run tauri:dev                                        # Run desktop app in dev mode
npm run tauri:build                                      # Build native installer for current OS
npm run typecheck                                        # TypeScript check
npm test && npm run test:scripts                         # Run frontend & release script tests
cargo test --manifest-path engine/Cargo.toml --locked    # Run Rust unit & integration tests
```

To recompile the MQL5 bridge after editing `bridge/TaviBridge.mq5` on Windows:

```powershell
& "C:\Program Files\MetaTrader 5\MetaEditor64.exe" /compile:"$PWD\bridge\TaviBridge.mq5" /log
```

## Disclaimer

Tavi is an independent open-source project and is not affiliated with, sponsored by, or endorsed by MetaQuotes Ltd., TradingView, Inc., or any broker. MetaTrader 5 and MQL5 are trademarks of MetaQuotes Ltd.; TradingView and Lightweight Charts are trademarks of TradingView, Inc.

Trading carries substantial risk of loss. This software is provided "AS IS" without warranty of any kind and does not constitute financial or investment advice. Test on a demo account first and verify that local bridge EAs are permitted by your broker or prop firm.

## License and attribution

Licensed under the [GNU General Public License v3.0](./LICENSE) (`GPL-3.0-only`). The standalone MT5 bridge plugin (`bridge/TaviBridge.mq5`) is licensed separately under the [Apache License 2.0](./bridge/LICENSE). See [NOTICE](./NOTICE) for trademark reservations and third-party disclosures.

- Charting powered by [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) (`Copyright 2023 TradingView, Inc.`, Apache-2.0).
- Economic calendar events are read locally from your connected MetaTrader 5 terminal.
