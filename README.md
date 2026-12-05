<div align="center">
  <img src="./engine/icons/128x128.png" alt="VEXEL logo" width="96" />
  <h1>VEXEL</h1>
</div>
<p align="center">
  <a href="https://github.com/ByteKen/vexel/releases">Releases</a> ·
  <a href="#get-started">Get Started</a> ·
  <a href="#disclaimer">Disclaimer</a> ·
  <a href="./LICENSE">License</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v0.1.0-2962ff?style=flat-square" alt="Version v0.1.0" />
  <img src="https://img.shields.io/badge/platform-Windows%20x64-141414?style=flat-square" alt="Platform Windows x64" />
  <img src="https://img.shields.io/badge/license-GPL--3.0-089981?style=flat-square" alt="GPL-3.0 License" />
  <img src="https://img.shields.io/badge/stack-Tauri%20%C2%B7%20Rust%20%C2%B7%20React%20%C2%B7%20MQL5-090909?style=flat-square" alt="Tauri Rust React MQL5" />
</p>

## About

VEXEL is an open-source, low-latency darkroom charting and execution desktop terminal for **MetaTrader 5** on Windows. Built with Tauri v2, Rust, React 19, TypeScript, and TradingView Lightweight Charts™, it pairs directly with your local MT5 installation over a Windows Named Pipe (or local TCP fallback) via the included `VexelBridge.mq5` Expert Advisor.

> [!NOTE]
> 100% local-first: MT5 passwords stay in **Windows Credential Manager**, drawings and journals stay in local **SQLite**, and the built-in MCP server is strictly read-only — it never executes live orders.

## Features

- **Darkroom Charting & Live Countdown:** `1m`–`1W` candlesticks with broker-clock-synced bar countdown (auto-hides when markets are closed), EMA 21, session VWAP, tick volume, Free Pan, OHLC Magnet, and a darkroom right-click menu (`Ctrl+Shift+R` fit, `Ctrl+Shift+F` free pan, `Ctrl+Shift+X` clear drawings).
- **Lazy Scroll-Back History:** Loads `1,500` initial bars and transparently backfills older chunks as you scroll left (up to `20,000` cached bars per symbol/timeframe) with sub-pixel viewport locking.
- **Precision Drawing Tools:** Floating favorites bar with auto-return to crosshair, 8-handle box resizing, trendlines, horizontal levels, Fibonacci retracements, brush/highlighter, undo/redo, lock/hide, and **Pin to Agent**.
- **Direct MT5 Execution & Chart Position Bar:** Market, limit, and stop tickets with manual lot sizing or optional `%` risk presets, independent SL/TP toggles, execution guards (max spread, max lots, daily drawdown), and clickable chart position lines with `CLOSE`, `BE`, and draggable `SL`/`TP` staging.
- **Self-Contained MT5 Bridge (`v1.44`):** Zero-dependency `VexelBridge.mq5` over Named Pipe (`\\.\pipe\vexel-mt5-bridge`) with local TCP fallback (`127.0.0.1:7410`), automatic MT5 discovery + native folder picker, clean Windows Job Object process shutdown, and close-to-tray support.
- **Blotter, Journal & Economic News:** Live positions, pending orders, closed history with R-multiples, performance calendar, trade journal, MT5 log tail, and optional weekly economic calendar pins on the chart.
- **Read-Only MCP Server for AI Agents:** Local Streamable HTTP endpoint (`http://127.0.0.1:7420/mcp`) and WebSocket stream (`127.0.0.1:7421`) exposing `get_market_context`, `get_pinned_drawings`, `capture_chart_snapshot`, and non-executing `propose_ghost_setup` chart previews.
- **Native UI Scaling:** Persistent WebView2 zoom presets (`90%`–`125%`) via Settings or `Ctrl+=` / `Ctrl+-` / `Ctrl+0`.

## Get started

### Prerequisites

- **Windows 10 / 11 (x64)** with [MetaTrader 5](https://www.metatrader5.com/) installed (VEXEL does not bundle MT5)
- **Node.js 20+** (CI builds with Node 24) and **npm**
- **Rust stable** (`x86_64-pc-windows-msvc`) and **Visual Studio C++ Build Tools**
- **Microsoft Edge WebView2 Runtime** (preinstalled on Windows 11)

> Want a prebuilt installer instead? Grab `*-setup.exe` or `*.msi` from [Releases](https://github.com/ByteKen/vexel/releases).

### 1. Clone and install

```bash
git clone https://github.com/ByteKen/vexel.git
cd vexel
npm install
```

### 2. Launch VEXEL in development

```bash
npm run tauri:dev
```

Vite serves the frontend on `http://127.0.0.1:1420` and launches the native Tauri desktop window.

### 3. Connect MetaTrader 5

1. VEXEL scans standard MetaTrader 5 install directories and registry paths on startup. If your terminal is in a custom or portable folder, click **Browse folder…** to locate it.
2. Deploy the bundled `bridge/VexelBridge.ex5` EA from **Bridge Studio** (or copy it manually into `MQL5/Experts/`).
3. In MT5, enable **Algo Trading**. Allow **DLL imports** for low-latency Named Pipe transport (`kernel32.dll`), or set `InpTransport = Local TCP` (`127.0.0.1:7410`) if you prefer no DLL imports.

<details>
<summary>Optional: Recompiling the bridge EA &amp; connecting an MCP client</summary>

**Recompile `bridge/VexelBridge.mq5`** (after editing MQL5 code):

```powershell
& "C:\Program Files\MetaTrader 5\MetaEditor64.exe" /compile:"$PWD\bridge\VexelBridge.mq5" /log
```

**Connect a local MCP client** (Claude Desktop, Cursor, Antigravity, Gemini CLI):

Point your Streamable HTTP MCP config to `http://127.0.0.1:7420/mcp`. All four tools are non-executing (`propose_ghost_setup` only draws a dashed preview for manual human approval). For cloud-hosted connectors, expose the local port through an HTTPS tunnel such as `cloudflared`.

</details>

### Useful scripts

```bash
npm run typecheck                                        # TypeScript check
npm test                                                 # Run Vitest unit tests
npm run build                                            # Build frontend (terminal/dist)
npm run tauri:dev                                        # Run desktop app in dev mode
npm run tauri:build                                      # Build Windows NSIS & MSI installers
cargo test --manifest-path engine/Cargo.toml --locked    # Run Rust engine unit tests
```

## Project layout

```text
vexel/
├── bridge/    # VexelBridge.mq5 source + compiled VexelBridge.ex5 (v1.44)
├── docs/      # Design system tokens, guidelines, and preview mockups
├── engine/    # Rust Tauri v2 host (bridge IPC, SQLite, MCP/WS servers, Windows adapters)
├── scripts/   # Windows Tauri CLI wrapper
└── terminal/  # React 19 + TypeScript + Vite 6 + Tailwind v4 UI
```

## Disclaimer

VEXEL is an **independent open-source project** and is not affiliated with, sponsored by, or endorsed by MetaQuotes Ltd., TradingView, Inc., ForexFactory / FairEconomy, or any broker. *MetaTrader 5* and *MQL5* are trademarks of MetaQuotes Ltd.

**Trading involves substantial risk of loss.** This software is provided *"AS IS"* without warranty of any kind and does not constitute financial or investment advice. Always test on a **demo account** first and confirm that third-party local bridge EAs are permitted by your broker or prop firm.

## License & attribution

Licensed under the [GNU General Public License v3.0](./LICENSE) (`GPL-3.0-only`). The standalone MT5 bridge plugin (`bridge/VexelBridge.mq5`) is separately licensed under the [Apache License 2.0](./bridge/LICENSE). See [NOTICE](./NOTICE) for attribution, trademark reservations, and third-party disclosures.

- Charting powered by [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) (`Copyright 2023 TradingView, Inc.`, Apache-2.0) — [tradingview.com](https://www.tradingview.com/).
- Optional weekly economic calendar feed retrieved client-side from FairEconomy / ForexFactory public JSON endpoints.
