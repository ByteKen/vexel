use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};
use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use vexel_lib::adapters::agent_hub::AgentHub;
use vexel_lib::adapters::mcp_server::{dispatch_mcp_json_rpc, McpDeps};
use vexel_lib::adapters::mt5_bridge::Mt5BridgeServer;
use vexel_lib::adapters::mt5_listeners::serve_stream;
use vexel_lib::adapters::mtf_cache::ensure_mtf_warm;
use vexel_lib::adapters::sqlite_repo::SqliteWorkspaceRepo;
use vexel_lib::domain::context_v2::{EventMode, StructureQuality, SwingScope};
use vexel_lib::domain::context_v2_pois::MacroCalendarItem;
use vexel_lib::domain::market::Bar;
use vexel_lib::domain::structure::{LiveQuoteSnapshot, MarketBias};
use vexel_lib::use_cases::market_context_v2::{build_market_context_v2, ContextBuildInputV2};
use vexel_lib::use_cases::pois_v2::{detect_filtered_sweeps, detect_fvgs, detect_liquidity_pools};
use vexel_lib::use_cases::replay_eval::run_ab_replay;
use vexel_lib::use_cases::replay_scenarios::build_50_replay_scenarios;
use vexel_lib::use_cases::structure_indicators::{compute_atr14_series, parse_iso_to_unix_secs};
use vexel_lib::use_cases::structure_v2::{analyze_structure_v2, detect_alternating_swings};

fn bar(t: i64, o: f64, h: f64, l: f64, c: f64, v: u64) -> Bar {
    Bar { time: t, open: o, high: h, low: l, close: c, volume: v }
}

fn all_feeds() -> Vec<String> {
    ["ohlcv", "ticks", "drawings", "structure", "account", "vision"].iter().map(|s| (*s).into()).collect()
}

#[test]
fn defect1_unknown_guard_never_fakes_ranging_on_unloaded_tf() {
    let htf = HashMap::new();
    let snap = build_market_context_v2(ContextBuildInputV2 {
        symbol: "GOLD", timeframe: "4H", connected: true, rtt_ms: 1.5,
        quote: Some(LiveQuoteSnapshot { bid: 3794.33, ask: 3794.86, mid: 3794.5950000000003, spread_pips: 5.3, ts_ms: 1 }),
        bars: &[], htf_bars: &htf, enabled_feeds: &all_feeds(), all_drawings: &[],
        account: None, positions: &[], proposed_ghost: None, has_snapshot: false,
        econ_events: &[], broker_offset_sec: 0, ref_utc_sec: 1_796_428_680,
        precision_override: Some(2), ts_utc: "2026-12-05T06:36:36Z".into(), build_ms: 0.3,
    });
    assert!(!snap.data_ready);
    assert_eq!(snap.error.as_deref(), Some("TIMEFRAME_CACHE_UNAVAILABLE"));
    assert_eq!(snap.structure.as_ref().unwrap().bias, MarketBias::Unknown);
    assert_eq!(snap.regime.as_ref().unwrap().atr_14, None);
    assert_eq!(snap.htf_summary.as_ref().unwrap().h4.bias, MarketBias::Unknown);
    assert!(!snap.htf_summary.as_ref().unwrap().h4.data_ready);
    // Defect 6: float sanitization + no -0.0
    assert_eq!(snap.quote.as_ref().unwrap().mid, 3794.6);
    assert_eq!(snap.quote.as_ref().unwrap().spread, 0.53);
    assert!(!serde_json::to_string(&snap).unwrap().contains("-0.0"));
}

#[test]
fn defect2_and_3_alternating_swings_and_rollover_fake_bos_gate() {
    // Reproduces live GOLD 5m audit: external swing -> 3789.53 EQH -> rollover +0.22 fake close (3789.75) -> real BOS (3794.87)
    let mut bars = Vec::new();
    let base_t = 1_796_400_000;
    let mut p = 3760.0;
    for i in 0..35 {
        let d = match i {
            0..=9 => 1.5,
            10..=18 => -1.8,
            19..=27 => 2.1,
            _ => -1.0,
        };
        let c = p + d;
        bars.push(bar(base_t + i * 300, p, p.max(c) + 1.2, p.min(c) - 1.2, c, 1_800));
        p = c;
    }
    // Ramp up cleanly (>2 bars after low) to swing high at 3789.53, then pull back > 1 ATR
    let idx_t = base_t + 35 * 300;
    bars.push(bar(idx_t, 3771.0, 3778.0, 3770.5, 3777.0, 1_850));
    bars.push(bar(idx_t + 300, 3777.0, 3784.0, 3776.5, 3783.0, 1_900));
    bars.push(bar(idx_t + 600, 3783.0, 3789.53, 3782.0, 3788.0, 1_950));
    bars.push(bar(idx_t + 900, 3788.0, 3788.5, 3783.0, 3784.0, 1_800));
    bars.push(bar(idx_t + 1_200, 3784.0, 3785.0, 3780.47, 3781.5, 1_700));
    bars.push(bar(idx_t + 1_500, 3781.5, 3786.0, 3781.0, 3785.5, 1_600));
    // Rollover fake BOS: closes +0.22 above 3789.53 (< 1.5 * 0.53 spread = 0.795) with big upper rejection wick!
    let fake_t = idx_t + 1_800;
    bars.push(bar(fake_t, 3788.27, 3792.16, 3788.24, 3789.75, 663));
    bars.push(bar(fake_t + 300, 3789.82, 3792.22, 3788.78, 3789.63, 482));
    // Genuine breakout bar closing +5.34 pts above 3789.53
    let real_t = fake_t + 600;
    bars.push(bar(real_t, 3790.27, 3795.55, 3790.22, 3794.87, 1_950));
    bars.push(bar(real_t + 300, 3794.76, 3796.04, 3792.39, 3794.33, 900));

    let atr = compute_atr14_series(&bars);
    let (int_swings, _) = detect_alternating_swings(&bars, &atr, 0.8, 2, SwingScope::Internal, 2);
    // Strictly alternating HIGH <-> LOW invariant!
    for win in int_swings.windows(2) {
        assert_ne!(win[0].swing.kind, win[1].swing.kind, "swings must strictly alternate");
        assert!(win[1].bar_index >= win[0].bar_index + 2);
    }

    let analysis = analyze_structure_v2(&bars, &atr, 3794.60, 0.53, 0, 2);
    let int_ev = analysis.structure.last_internal_event.expect("should detect real BOS");
    assert_eq!(int_ev.time, real_t, "must NOT fire on +0.22 rollover fakeout or retire 3789.53 early");
    assert_eq!(int_ev.direction, "UP");
    assert!(matches!(int_ev.quality, StructureQuality::Strong | StructureQuality::Moderate));
}

#[test]
fn defect4_and_5_fvg_partial_mitigation_filtered_sweeps_and_eqh_cluster() {
    let mut bars = Vec::new();
    let t0 = 1_796_410_000;
    for i in 0..32 {
        let base = 3760.0 + ((i % 4) as f64) * 0.8;
        bars.push(bar(t0 + i * 300, base, base + 2.0, base - 2.0, base + 0.4, 1_400));
    }
    // Create exact GOLD bullish FVG: bar[i-1].high = 3771.24, impulse, bar[i+1].low = 3781.13
    let i_base = t0 + 32 * 300;
    bars.push(bar(i_base, 3766.0, 3771.24, 3765.0, 3770.5, 1_500));
    bars.push(bar(i_base + 300, 3770.5, 3783.0, 3770.0, 3782.69, 2_500));
    bars.push(bar(i_base + 600, 3782.69, 3789.07, 3781.13, 3788.0, 2_100));
    // Tap exact 50% CE at 3776.21
    bars.push(bar(i_base + 900, 3788.0, 3788.2, 3776.21, 3783.0, 1_800));
    // Second high inside EQH tolerance (3788.94) + pullback + third high (3789.53)
    bars.push(bar(i_base + 1_200, 3783.0, 3786.5, 3782.0, 3785.8, 1_600));
    bars.push(bar(i_base + 1_500, 3785.8, 3788.94, 3784.0, 3785.0, 1_700));
    bars.push(bar(i_base + 1_800, 3785.0, 3785.2, 3780.47, 3781.2, 1_500));
    bars.push(bar(i_base + 2_100, 3781.2, 3786.0, 3781.0, 3785.5, 1_600));
    // Sweep 3789.07 by 0.46 pts to 3789.53 and reject lower
    bars.push(bar(i_base + 2_400, 3785.5, 3789.53, 3785.0, 3786.5, 1_700));
    bars.push(bar(i_base + 2_700, 3786.5, 3788.0, 3784.5, 3787.0, 1_400));

    let atr = compute_atr14_series(&bars);
    let fvgs = detect_fvgs(&bars, &atr, 3787.0, 2);
    let target = fvgs.iter().find(|f| (f.low - 3771.24).abs() < 0.01 && (f.high - 3781.13).abs() < 0.01)
        .expect("must detect 3771.24-3781.13 bullish FVG");
    assert_eq!(target.status, "PARTIAL");
    assert!((target.ce - 3776.19).abs() <= 0.02);
    assert!((target.filled_pct - 49.7).abs() <= 0.2);
    assert_eq!(target.remaining_low, 3771.24);
    assert_eq!(target.remaining_high, 3776.21);

    let (int_swings, _) = detect_alternating_swings(&bars, &atr, 0.8, 2, SwingScope::Internal, 2);
    let pools = detect_liquidity_pools(&bars, &atr, &int_swings, 3787.0, 0.53, 2);
    assert!(pools.iter().any(|p| p.kind == "EQH" && p.touches >= 2), "must surface EQH cluster near 3789");

    // Micro-wick 0.02 pts should NEVER pass sweep filter
    let sweeps = detect_filtered_sweeps(&bars, &atr, &int_swings, None, None, 3787.0, 0.53, 2);
    assert!(sweeps.iter().all(|s| s.penetration_atr >= 0.10));
}

#[test]
fn macro_calendar_iso_parser_and_pre_post_event_modes() {
    // 2026-12-04T08:30:00-05:00 == 2026-12-04T13:30:00Z == 1796391000
    let nfp_utc = parse_iso_to_unix_secs("2026-12-04T08:30:00-05:00").expect("valid ISO");
    assert_eq!(nfp_utc, 1_796_391_000);

    let mut bars = Vec::new();
    for i in 0..40 {
        let t = nfp_utc - 30 * 60 - (39 - i) * 300;
        bars.push(bar(t, 3760.0, 3764.0, 3756.0, 3761.0, 1_200));
    }
    let events = vec![MacroCalendarItem {
        title: "Non-Farm Employment Change".into(),
        currency: "USD".into(),
        utc_sec: nfp_utc,
        impact: "High".into(),
        forecast: "185K".into(),
        previous: "175K".into(),
    }];
    let snap = build_market_context_v2(ContextBuildInputV2 {
        symbol: "GOLD", timeframe: "5m", connected: true, rtt_ms: 1.0, quote: None,
        bars: &bars, htf_bars: &HashMap::new(), enabled_feeds: &all_feeds(), all_drawings: &[],
        account: None, positions: &[], proposed_ghost: None, has_snapshot: false,
        econ_events: &events, broker_offset_sec: 0, ref_utc_sec: nfp_utc - 30 * 60,
        precision_override: Some(2), ts_utc: "2026-12-04T13:00:00Z".into(), build_ms: 0.5,
    });
    let ev = snap.event_context.unwrap();
    assert_eq!(ev.mode, EventMode::PreEvent);
    assert!(ev.pre_event_range.is_some());
    assert_eq!(ev.next_high_impact.unwrap().minutes_until, Some(30));
}

#[tokio::test]
async fn mtf_lazy_fetch_warms_htf_and_enforces_1500ms_timeout() {
    // 1. Fast warm fetch via duplex mock EA
    let bridge = Arc::new(Mt5BridgeServer::default());
    let hub = Arc::new(AgentHub::default());
    let (srv_io, cli_io) = tokio::io::duplex(65_536);
    let b_srv = Arc::clone(&bridge);
    tokio::spawn(async move { serve_stream(b_srv, "LOCAL_TCP", srv_io).await; });

    let (cr, mut cw) = tokio::io::split(cli_io);
    let mut clines = BufReader::new(cr).lines();
    let _welcome = clines.next_line().await.unwrap().unwrap();
    cw.write_all(b"{\"type\":\"hello\",\"protocol\":\"vexel.bridge.v1\",\"ea_version\":\"1.44\",\"transport\":\"LOCAL_TCP\",\"login\":\"1\",\"server\":\"Demo\"}\n").await.unwrap();
    tokio::time::sleep(Duration::from_millis(20)).await;

    // Respond only to 1H with 35 bars; intentionally ignore 4H to verify hard 1500ms timeout!
    let responder = tokio::spawn(async move {
        let mut fake_bars = Vec::new();
        for i in 0..35 {
            fake_bars.push(bar(1_796_000_000 + i * 3600, 3700.0 + i as f64, 3705.0 + i as f64, 3698.0 + i as f64, 3703.0 + i as f64, 1500));
        }
        while let Ok(Some(line)) = clines.next_line().await {
            if let Ok(v) = serde_json::from_str::<Value>(&line) {
                if v.get("type").and_then(Value::as_str) == Some("history_req") {
                    let tf = v.get("timeframe").and_then(Value::as_str).unwrap_or("");
                    let req_id = v.get("req_id").and_then(Value::as_str).unwrap_or("");
                    if tf == "1H" {
                        let resp = serde_json::json!({"type":"history_res","req_id":req_id,"symbol":"GOLD","timeframe":"1H","bars":fake_bars}).to_string();
                        let _ = cw.write_all(format!("{resp}\n").as_bytes()).await;
                    }
                }
            }
        }
    });

    let t0 = Instant::now();
    ensure_mtf_warm(&hub, &bridge, "GOLD", &["1H", "4H"]).await;
    let elapsed = t0.elapsed();
    responder.abort();

    assert!(elapsed < Duration::from_millis(2_500), "must never stall >2.5s (got {:?})", elapsed);
    let snap = hub.build_context_v2(true, 1.0, &[], Some("GOLD"), Some("1H"), None, Some(2));
    assert!(snap.data_ready);
    assert!(snap.htf_summary.as_ref().unwrap().h1.data_ready);
    assert!(!snap.htf_summary.as_ref().unwrap().h4.data_ready);
    assert_eq!(snap.htf_summary.as_ref().unwrap().h4.bias, MarketBias::Unknown);
}

#[tokio::test]
async fn mcp_prompts_v2_context_and_grounded_citations() {
    let hub = Arc::new(AgentHub::default());
    let sc = build_50_replay_scenarios().into_iter().find(|s| s.id.contains("trend_00")).unwrap();
    hub.record_history(&sc.symbol, &sc.timeframe, &sc.bars);
    for (tf, bars) in &sc.htf_bars {
        hub.record_history(&sc.symbol, tf, bars);
    }

    let deps = McpDeps {
        hub: Arc::clone(&hub),
        bridge: Arc::new(Mt5BridgeServer::default()),
        repo: Arc::new(SqliteWorkspaceRepo::open_in_memory().unwrap()),
    };

    let plist = dispatch_mcp_json_rpc(&deps, r#"{"jsonrpc":"2.0","id":1,"method":"prompts/list"}"#).await.unwrap();
    assert_eq!(plist.pointer("/result/prompts").unwrap().as_array().unwrap().len(), 3);

    let pget = dispatch_mcp_json_rpc(&deps, r#"{"jsonrpc":"2.0","id":2,"method":"prompts/get","params":{"name":"vexel_two_stage_analysis","arguments":{"symbol":"GOLD","timeframe":"5m"}}}"#).await.unwrap();
    assert!(pget.pointer("/result/messages/0/content/text").unwrap().as_str().unwrap().contains("STAGE 2"));

    let ctx_req = serde_json::json!({
        "jsonrpc": "2.0", "id": 3, "method": "tools/call",
        "params": { "name": "get_market_context", "arguments": { "symbol": sc.symbol, "timeframe": "5m", "schema_version": "v2" } }
    }).to_string();
    let ctx_res = dispatch_mcp_json_rpc(&deps, &ctx_req).await.unwrap();
    let ctx_txt = ctx_res.pointer("/result/content/0/text").unwrap().as_str().unwrap();
    let ctx_json: Value = serde_json::from_str(ctx_txt).unwrap();
    assert_eq!(ctx_json.get("schema").and_then(Value::as_str), Some("vexel.market_context.v2"));
    assert_eq!(ctx_json.get("dataReady").and_then(Value::as_bool), Some(true));
    assert!(ctx_json.get("estimatedTokens").and_then(Value::as_u64).unwrap() < 2_000);

    let swing_id = ctx_json.pointer("/structure/swings/0/id").and_then(Value::as_str).unwrap().to_string();
    let ghost_req = serde_json::json!({
        "jsonrpc": "2.0", "id": 4, "method": "tools/call",
        "params": {
            "name": "propose_ghost_setup",
            "arguments": {
                "symbol": sc.symbol, "side": "LONG", "entry": 3760.0, "sl": 3750.0, "tp": 3785.0, "lots": 0.25,
                "cited_ids": [swing_id, "dealingRange"]
            }
        }
    }).to_string();
    let g_res = dispatch_mcp_json_rpc(&deps, &ghost_req).await.unwrap();
    let g_txt = g_res.pointer("/result/content/0/text").unwrap().as_str().unwrap();
    let g_json: Value = serde_json::from_str(g_txt).unwrap();
    assert_eq!(g_json.get("executed").and_then(Value::as_bool), Some(false));
    assert_eq!(g_json.pointer("/citationReport/grounded").and_then(Value::as_bool), Some(true));
}

#[test]
fn fifty_scenario_ab_replay_proves_v2_beats_v1_with_zero_regressions() {
    let scenarios = build_50_replay_scenarios();
    assert_eq!(scenarios.len(), 50);
    let report = run_ab_replay(&scenarios);
    assert!(report.v2.bos_precision_pct >= 85.0, "v2 BOS precision too low: {:?}", report);
    assert!(report.v2.event_directional_accuracy_pct >= report.v1.event_directional_accuracy_pct, "event accuracy regression: {:?}", report);
    assert!(report.v2.chop_rollover_abstention_pct >= 75.0, "chop/rollover abstention too low: {:?}", report);
    assert!(report.v2.level_grounding_rate_pct >= 99.9, "grounding must be 100%: {:?}", report);
    assert!(report.v2.forward_expectancy_r >= report.v1.forward_expectancy_r, "expectancy regression: {:?}", report);
    assert!(report.v2.max_tokens < 2_000, "token budget exceeded: {}", report.v2.max_tokens);
    assert!(report.v2.max_build_ms < 150.0, "build latency exceeded: {}", report.v2.max_build_ms);
    assert!(report.all_v2_gates_passed, "report: {:?}", report);
}
