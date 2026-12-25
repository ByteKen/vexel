use crate::domain::trade_analytics::TradeAnalyticsQuery;
use crate::domain::workspace::{JournalEntryRecord, TradeHistoryRecord};
use crate::use_cases::trade_history_analytics::{compute_trade_history_analytics, parse_utc_timestamp};

fn mk_trade(id: &str, sym: &str, side: &str, pnl: f64, r: f64, closed: &str) -> TradeHistoryRecord {
    TradeHistoryRecord {
        id: id.into(), symbol: sym.into(), side: side.into(), lots: 0.25,
        entry: 3630.0, exit: 3640.0, realized_pnl: pnl, r_multiple: r,
        closed_at_utc: closed.into(), note: None,
    }
}

fn mk_journal(id: &str, sym: &str, tag: &str, grade: &str, outcome: &str, created: &str) -> JournalEntryRecord {
    JournalEntryRecord {
        id: id.into(), symbol: sym.into(), timeframe: "15m".into(), tag: tag.into(),
        grade: grade.into(), bias: "BULLISH".into(), note: "Clean sweep reclaim.".into(),
        pinned_drawings: 2, created_at_utc: created.into(), title: Some("NY Sweep".into()),
        outcome: Some(outcome.into()), screenshot_data_url: Some("data:image/png;base64,HUGE".into()),
        updated_at_utc: None,
    }
}

#[test]
fn computes_win_rate_streaks_sessions_behavioral_tilt_and_journal_tags() {
    let now = parse_utc_timestamp("2026-12-25T12:00:00Z").unwrap();
    let history = vec![
        mk_trade("t1", "GOLD", "LONG", 300.0, 2.0, "2026-12-21T09:00:00Z"),  // Mon LONDON win
        mk_trade("t2", "GOLD", "LONG", 250.0, 1.5, "2026-12-21T13:30:00Z"),  // Mon NY_OVERLAP win (after win)
        mk_trade("t3", "GOLD", "SHORT", -150.0, -1.0, "2026-12-22T02:00:00Z"), // Tue ASIA loss (after win)
        mk_trade("t4", "GOLD", "SHORT", -100.0, -0.8, "2026-12-22T03:00:00Z"), // Tue ASIA loss (after loss)
        mk_trade("t5", "EURUSD", "LONG", 180.0, 1.2, "2026-12-23T14:00:00Z"),  // Wed NY_OVERLAP win (after loss)
        mk_trade("old", "GOLD", "LONG", 999.0, 5.0, "2025-01-01T10:00:00Z"),   // Outside 30d window
    ];
    let journal = vec![
        mk_journal("j1", "GOLD", "Liquidity Sweep", "A+", "WIN", "2026-12-21T13:45:00Z"),
        mk_journal("j2", "GOLD", "Liquidity Sweep", "B", "LOSS", "2026-12-22T03:15:00Z"),
    ];

    let report = compute_trade_history_analytics(&history, &journal, &TradeAnalyticsQuery {
        symbol: Some("GOLD".into()), side: None, days: 30, recent_limit: 5, journal_limit: 5, now_utc_sec: now,
    });

    assert_eq!(report.trade_count, 4);
    assert_eq!(report.wins, 2);
    assert_eq!(report.losses, 2);
    assert_eq!(report.win_rate_pct, 50.0);
    assert_eq!(report.net_pnl, 300.0);
    assert_eq!(report.profit_factor, Some(2.2));
    assert_eq!(report.max_win_streak, 2);
    assert_eq!(report.max_loss_streak, 2);
    assert_eq!(report.max_drawdown_usd, 250.0);
    assert_eq!(report.behavioral.best_session.as_deref(), Some("LONDON"));
    assert_eq!(report.behavioral.worst_session.as_deref(), Some("ASIA"));
    assert_eq!(report.behavioral.after_win_trades, 2);
    assert_eq!(report.behavioral.after_loss_trades, 1);
    assert_eq!(report.behavioral.after_loss_win_rate_pct, Some(0.0));
    assert_eq!(report.journal_count, 2);
    assert_eq!(report.by_journal_tag[0].tag, "Liquidity Sweep");
    assert_eq!(report.by_journal_tag[0].a_grade_count, 1);
    assert_eq!(report.recent_journal_entries.len(), 2);
}

#[test]
fn parses_iso_and_mt5_timestamps_cleanly() {
    let a = parse_utc_timestamp("2026-12-24T14:30:00Z").unwrap();
    let b = parse_utc_timestamp("2026.12.24 14:30:00").unwrap();
    assert_eq!(a, b);
    assert!(parse_utc_timestamp("bad").is_none());
}
