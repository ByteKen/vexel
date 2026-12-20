use std::collections::HashMap;
use vexel_lib::adapters::agent_hub::AgentHub;
use vexel_lib::adapters::mtf_cache::MtfBarCache;
use vexel_lib::domain::market::Bar;
use vexel_lib::domain::structure::{LiveQuoteSnapshot, MarketBias};
use vexel_lib::use_cases::market_context_v2::{build_market_context_v2, ContextBuildInputV2};
use vexel_lib::use_cases::pois_v2::detect_filtered_sweeps;
use vexel_lib::use_cases::sessions_v2::compute_named_sessions;
use vexel_lib::use_cases::structure_indicators::compute_atr14_series;

fn bar(t: i64, o: f64, h: f64, l: f64, c: f64, v: u64) -> Bar {
    Bar { time: t, open: o, high: h, low: l, close: c, volume: v }
}

fn all_feeds() -> Vec<String> {
    ["ohlcv", "ticks", "drawings", "structure"].iter().map(|s| (*s).into()).collect()
}

fn make_bear_series(start_t: i64, step: i64) -> Vec<Bar> {
    let mut bars = Vec::with_capacity(48);
    let mut p = 3700.0;
    for i in 0..48 {
        let d = match i {
            0..=9 => -2.2,
            10..=18 => 1.6,
            19..=30 => -2.6,
            31..=38 => 1.4,
            _ => -1.5,
        };
        let c = p + d;
        bars.push(bar(start_t + i * step, p, p.max(c) + 1.1, p.min(c) - 1.1, c, 1_500));
        p = c;
    }
    bars
}

#[test]
fn broker_offset_persists_and_seeds_across_restarts() {
    let path = std::env::temp_dir().join(format!("vexel_broker_off_{}.json", std::process::id()));
    let _ = std::fs::remove_file(&path);

    let hub1 = AgentHub::default();
    hub1.init_broker_offset_store(path.clone());
    hub1.seed_broker_offset(7_180); // snaps to +7200 (UTC+2)
    assert_eq!(hub1.broker_offset_sec(), 7_200);

    // Second hub simulates weekend restart before any live weekday ticks arrive
    let hub2 = AgentHub::default();
    hub2.init_broker_offset_store(path.clone());
    assert_eq!(hub2.broker_offset_sec(), 7_200);

    let _ = std::fs::remove_file(&path);
}

#[test]
fn weekend_closed_status_overrides_rollover_and_spread_never_mutates_history() {
    // Friday Dec 18, 2026 21:45 UTC in UTC+2 broker time = 23:45 broker time
    let fri_close_broker = 1_797_637_500; // 2026-12-18T23:45:00Z epoch
    let sun_ref_utc = 1_797_768_000;      // Sunday midday UTC
    let bars = make_bear_series(fri_close_broker - 47 * 900, 900);
    let last_c = bars.last().unwrap().close;

    let build = |ask_offset: f64| {
        build_market_context_v2(ContextBuildInputV2 {
            symbol: "GOLD", timeframe: "15m", connected: true, rtt_ms: 1.0,
            quote: Some(LiveQuoteSnapshot {
                bid: last_c, ask: last_c + ask_offset, mid: last_c + ask_offset * 0.5,
                spread_pips: ask_offset * 10.0, ts_ms: (fri_close_broker as u64) * 1000,
            }),
            bars: &bars, htf_bars: &HashMap::new(), enabled_feeds: &all_feeds(), all_drawings: &[],
            account: None, positions: &[], proposed_ghost: None, has_snapshot: false,
            econ_events: &[], broker_offset_sec: 7_200, ref_utc_sec: sun_ref_utc,
            precision_override: Some(2), ts_utc: "2026-12-20T12:00:00Z".into(), build_ms: 0.2,
        })
    };

    let tight = build(0.20);
    let wide = build(5.00);

    // Market closed must surface CLOSED_WEEKEND, never LOW_LIQ_ROLLOVER
    assert!(!tight.market_status.as_ref().unwrap().is_open);
    assert_eq!(tight.regime.as_ref().unwrap().state, "CLOSED_WEEKEND");
    assert!(tight.regime.as_ref().unwrap().tradability_flags.iter().any(|f| f == "MARKET_CLOSED"));

    // Wide weekend spread must NOT retroactively erase historical breaks, flip bias, or skew Bid dealingRange
    assert_eq!(tight.structure.as_ref().unwrap().bias, wide.structure.as_ref().unwrap().bias);
    assert_eq!(
        tight.structure.as_ref().unwrap().last_external_event.as_ref().map(|e| e.time),
        wide.structure.as_ref().unwrap().last_external_event.as_ref().map(|e| e.time),
    );
    assert_eq!(
        tight.structure.as_ref().unwrap().dealing_range.as_ref().unwrap().price_pos_pct,
        wide.structure.as_ref().unwrap().dealing_range.as_ref().unwrap().price_pos_pct,
    );
}

#[test]
fn pdh_pdl_swept_uses_broker_daily_boundary_not_utc_midnight() {
    // Broker UTC+2: broker day starts at 22:00 UTC. Sweep happens at 22:30 UTC (00:30 broker time).
    let broker_day0 = 20_790 * 86_400; // broker midnight day 0
    let broker_day1 = 20_791 * 86_400; // broker midnight day 1 (= 22:00 UTC previous calendar day)
    let d1 = vec![
        bar(broker_day0, 3690.0, 3718.95, 3652.77, 3660.0, 90_000),
        bar(broker_day1, 3660.0, 3664.00, 3648.00, 3656.39, 50_000),
    ];
    // 15m bars: sweep happened at 00:30 broker time (22:30 UTC), whereas post-00:00 UTC stayed above 3655!
    let m15 = vec![
        bar(broker_day1 + 1_800, 3659.0, 3660.0, 3648.00, 3655.5, 1_200), // 22:30 UTC (swept PDL 3652.77)
        bar(broker_day1 + 9_000, 3655.5, 3662.0, 3655.00, 3658.0, 1_400), // 00:30 UTC (stayed above PDL)
        bar(broker_day1 + 10_800, 3658.0, 3663.0, 3656.00, 3656.39, 1_300), // 01:00 UTC
    ];
    let sess = compute_named_sessions(&m15, Some(&d1), 7_200, 2);
    assert_eq!(sess.pdh, Some(3718.95));
    assert_eq!(sess.pdl, Some(3652.77));
    assert_eq!(sess.pdh_status.as_deref(), Some("INTACT"));
    assert_eq!(sess.pdl_status.as_deref(), Some("SWEPT"));
}

#[test]
fn forming_live_candle_does_not_prematurely_flip_confirmed_bias_and_htf_uses_bid() {
    // Wednesday live market (2026-12-16 14:00 UTC = 1_797_429_600)
    let wed_ref_utc = 1_797_429_600 + 300; // 5 mins into the active 15m candle
    let mut bars = make_bear_series(1_797_429_600 - 47 * 900, 900);
    // Append a live forming 15m bar spiking massively above every prior swing high
    let live_t = 1_797_429_600;
    let last_c = bars.last().unwrap().close;
    bars.push(bar(live_t, last_c, 3760.0, last_c - 1.0, 3755.0, 120));

    let live_snap = build_market_context_v2(ContextBuildInputV2 {
        symbol: "GOLD", timeframe: "15m", connected: true, rtt_ms: 1.0,
        quote: Some(LiveQuoteSnapshot { bid: 3755.0, ask: 3755.4, mid: 3755.2, spread_pips: 4.0, ts_ms: (wed_ref_utc as u64) * 1000 }),
        bars: &bars, htf_bars: &HashMap::new(), enabled_feeds: &all_feeds(), all_drawings: &[],
        account: None, positions: &[], proposed_ghost: None, has_snapshot: false,
        econ_events: &[], broker_offset_sec: 0, ref_utc_sec: wed_ref_utc,
        precision_override: Some(2), ts_utc: "2026-12-16T14:05:00Z".into(), build_ms: 0.2,
    });
    // Forming bar must NOT flip confirmed BEARISH bias before candle close
    assert_eq!(live_snap.structure.as_ref().unwrap().bias, MarketBias::Bearish);

    // Once the candle closes (ref >= live_t + 900), the confirmed break IS recognized
    let closed_ref_utc = live_t + 900;
    let closed_snap = build_market_context_v2(ContextBuildInputV2 {
        symbol: "GOLD", timeframe: "15m", connected: true, rtt_ms: 1.0,
        quote: Some(LiveQuoteSnapshot { bid: 3755.0, ask: 3755.4, mid: 3755.2, spread_pips: 4.0, ts_ms: (closed_ref_utc as u64) * 1000 }),
        bars: &bars, htf_bars: &HashMap::new(), enabled_feeds: &all_feeds(), all_drawings: &[],
        account: None, positions: &[], proposed_ghost: None, has_snapshot: false,
        econ_events: &[], broker_offset_sec: 0, ref_utc_sec: closed_ref_utc,
        precision_override: Some(2), ts_utc: "2026-12-16T14:15:00Z".into(), build_ms: 0.2,
    });
    assert_eq!(closed_snap.structure.as_ref().unwrap().bias, MarketBias::Bullish);

    // Verify MtfBarCache rolls forming HTF bars using Bid (not mid)
    let mut cache = MtfBarCache::default();
    cache.record_series("GOLD", "1H", &[bar(live_t - 3600, 3650.0, 3660.0, 3648.0, 3655.0, 1000), bar(live_t, 3655.0, 3656.0, 3654.0, 3655.5, 100)]);
    let live_m15 = bar(live_t, 3655.0, 3656.39, 3654.0, 3656.39, 50);
    cache.record_tick_update("GOLD", "15m", 3656.39, (wed_ref_utc as u64) * 1000, &live_m15);
    let h1 = cache.get_bars("GOLD", "1H");
    assert_eq!(h1.last().unwrap().close, 3656.39);
    assert_eq!(h1.last().unwrap().high, 3656.39);
}

#[test]
fn weekly_open_uses_monday_d1_and_pd_sweeps_never_tag_prior_days() {
    // Exact MT5 1D timestamps from GOLD Dec 2026 with UTC+2 broker offset (7200s):
    // Fri Dec 11 = 1796947200 (prev week), Mon Dec 14 = 1797206400, Tue Dec 15 = 1797292800,
    // Wed Dec 16 = 1797379200, Thu Dec 17 = 1797465600 (PDH/PDL), Fri Dec 18 = 1797552000 (today).
    let d1 = vec![
        bar(1_796_774_400, 3761.06, 3853.87, 3717.58, 3832.11, 385_797), // Wed Dec 9 (prev week)
        bar(1_796_947_200, 3683.52, 3739.86, 3641.31, 3731.63, 367_171), // Fri Dec 11 (prev week)
        bar(1_797_206_400, 3731.11, 3747.50, 3654.05, 3665.64, 361_507), // Mon Dec 14 (current week open!)
        bar(1_797_292_800, 3664.65, 3726.35, 3652.69, 3703.14, 363_315), // Tue Dec 15
        bar(1_797_379_200, 3704.20, 3705.88, 3613.36, 3657.82, 354_984), // Wed Dec 16
        bar(1_797_465_600, 3657.30, 3718.95, 3652.77, 3694.51, 355_678), // Thu Dec 17 (PDH/PDL)
        bar(1_797_552_000, 3695.70, 3712.50, 3627.64, 3656.39, 271_146), // Fri Dec 18 (latest)
    ];

    let sess = compute_named_sessions(&d1, Some(&d1), 7_200, 2);
    assert_eq!(sess.weekly_open, Some(3731.11), "must select Monday Dec 14, not Tuesday");
    assert_eq!(sess.pwh, Some(3853.87));
    assert_eq!(sess.pwl, Some(3641.31));
    assert_eq!(sess.pdh, Some(3718.95));
    assert_eq!(sess.pdl, Some(3652.77));

    let atr = compute_atr14_series(&d1);
    let sweeps = detect_filtered_sweeps(&d1, &atr, &[], sess.pdh, sess.pdl, 3656.39, 1.08, 2);
    // Must NEVER tag Mon Dec 14 (1797206400) or Wed Dec 16 (1797379200) as sweeping Thu Dec 17's PDH/PDL!
    assert!(
        sweeps.iter().all(|s| s.time >= 1_797_552_000),
        "PDH/PDL sweeps must only match bars on/after today's open: {:?}",
        sweeps
    );
}
