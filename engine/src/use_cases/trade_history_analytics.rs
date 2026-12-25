use std::collections::HashMap;
use crate::domain::trade_analytics::{
    AnalyticsBucket, BehavioralStats, CompactJournalItem, JournalTagBucket,
    TradeAnalyticsQuery, TradeHistoryAnalyticsReport,
};
use crate::domain::workspace::{JournalEntryRecord, TradeHistoryRecord};
use crate::use_cases::structure_indicators::round_prec;

const BE_EPS: f64 = 0.005;

fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let yr = if m <= 2 { y - 1 } else { y };
    let era = yr.div_euclid(400);
    let yoe = yr.rem_euclid(400) as u64;
    let mp = if m > 2 { m - 3 } else { m + 9 } as u64;
    let doy = (153 * mp + 2) / 5 + d as u64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe as i64 - 719_468
}

/// Parses ISO-8601 (`2026-12-24T14:30:00Z`) or MT5 (`2026.12.24 14:30:00`) timestamps into UTC epoch seconds.
pub fn parse_utc_timestamp(raw: &str) -> Option<i64> {
    let s = raw.trim();
    if s.len() < 10 { return None; }
    let y: i64 = s.get(0..4)?.parse().ok()?;
    let m: u32 = s.get(5..7)?.parse().ok()?;
    let d: u32 = s.get(8..10)?.parse().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) { return None; }
    let (mut hh, mut mm, mut ss) = (0_i64, 0_i64, 0_i64);
    if s.len() >= 16 {
        hh = s.get(11..13).and_then(|v| v.parse().ok()).unwrap_or(0);
        mm = s.get(14..16).and_then(|v| v.parse().ok()).unwrap_or(0);
        ss = s.get(17..19).and_then(|v| v.parse().ok()).unwrap_or(0);
    }
    Some(days_from_civil(y, m, d) * 86_400 + hh.clamp(0, 23) * 3_600 + mm.clamp(0, 59) * 60 + ss.clamp(0, 59))
}

fn norm_side(raw: &str) -> &'static str {
    match raw.trim().to_ascii_uppercase().as_str() { "SHORT" | "SELL" => "SHORT", _ => "LONG" }
}

fn session_from_utc_sec(ts: i64) -> &'static str {
    match ts.rem_euclid(86_400) / 3_600 {
        0..=6 => "ASIA", 7..=11 => "LONDON", 12..=15 => "NY_OVERLAP", 16..=20 => "NEW_YORK", _ => "ROLLOVER",
    }
}

fn weekday_from_utc_sec(ts: i64) -> (u8, &'static str) {
    match (ts.div_euclid(86_400) + 3).rem_euclid(7) {
        0 => (0, "Mon"), 1 => (1, "Tue"), 2 => (2, "Wed"),
        3 => (3, "Thu"), 4 => (4, "Fri"), 5 => (5, "Sat"), _ => (6, "Sun"),
    }
}

#[derive(Default)]
struct BucketAcc { trades: usize, wins: usize, losses: usize, net: f64, sum_r: f64, r_count: usize }
impl BucketAcc {
    fn push(&mut self, pnl: f64, r: f64) {
        self.trades += 1; self.net += pnl;
        if pnl > BE_EPS { self.wins += 1; } else if pnl < -BE_EPS { self.losses += 1; }
        if r.is_finite() && r.abs() > 1e-9 { self.sum_r += r; self.r_count += 1; }
    }
    fn finish(self, key: String) -> AnalyticsBucket {
        let wr = if self.trades > 0 { (self.wins as f64 / self.trades as f64) * 100.0 } else { 0.0 };
        let avg_r = if self.r_count > 0 { self.sum_r / self.r_count as f64 } else { 0.0 };
        AnalyticsBucket {
            key, trades: self.trades, wins: self.wins, losses: self.losses,
            win_rate_pct: round_prec(wr, 1), net_pnl: round_prec(self.net, 2), avg_r: round_prec(avg_r, 2),
        }
    }
}

pub fn compute_trade_history_analytics(
    history: &[TradeHistoryRecord],
    journal: &[JournalEntryRecord],
    query: &TradeAnalyticsQuery,
) -> TradeHistoryAnalyticsReport {
    let days = query.days.clamp(1, 365);
    let cutoff = query.now_utc_sec.saturating_sub(days as i64 * 86_400);
    let sym_f = query.symbol.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(str::to_ascii_uppercase);
    let side_f = query.side.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(norm_side).map(str::to_string);

    let mut rows: Vec<(i64, &TradeHistoryRecord)> = history.iter()
        .filter(|t| !t.id.starts_with("trd-seed-"))
        .filter(|t| sym_f.as_deref().is_none_or(|s| t.symbol.eq_ignore_ascii_case(s)))
        .filter(|t| side_f.as_deref().is_none_or(|sd| norm_side(&t.side) == sd))
        .filter_map(|t| {
            let ts = parse_utc_timestamp(&t.closed_at_utc).unwrap_or(query.now_utc_sec);
            (ts >= cutoff).then_some((ts, t))
        })
        .collect();
    rows.sort_by_key(|(ts, _)| *ts);

    let (mut wins, mut losses, mut be) = (0usize, 0usize, 0usize);
    let (mut gross_p, mut gross_l, mut net, mut sum_r, mut r_cnt, mut total_lots) = (0.0, 0.0, 0.0, 0.0, 0usize, 0.0);
    let (mut cur_w, mut cur_l, mut max_w, mut max_l) = (0usize, 0usize, 0usize, 0usize);
    let (mut eq, mut peak, mut max_dd) = (0.0_f64, 0.0_f64, 0.0_f64);
    let (mut by_sym, mut by_side, mut by_sess, mut by_day): (
        HashMap<String, BucketAcc>, HashMap<String, BucketAcc>, HashMap<String, BucketAcc>, HashMap<(u8, String), BucketAcc>,
    ) = Default::default();
    let (mut aw_cnt, mut aw_wins, mut aw_pnl, mut al_cnt, mut al_wins, mut al_pnl) = (0usize, 0usize, 0.0, 0usize, 0usize, 0.0);
    let mut prev_outcome: Option<i8> = None;

    for (ts, t) in &rows {
        let p = t.realized_pnl;
        net += p; total_lots += t.lots.max(0.0);
        eq += p; if eq > peak { peak = eq; } else { max_dd = max_dd.max(peak - eq); }
        if t.r_multiple.is_finite() && t.r_multiple.abs() > 1e-9 { sum_r += t.r_multiple; r_cnt += 1; }
        let out = if p > BE_EPS { wins += 1; gross_p += p; cur_w += 1; cur_l = 0; max_w = max_w.max(cur_w); 1 }
            else if p < -BE_EPS { losses += 1; gross_l += p.abs(); cur_l += 1; cur_w = 0; max_l = max_l.max(cur_l); -1 }
            else { be += 1; cur_w = 0; cur_l = 0; 0 };
        match prev_outcome {
            Some(1) => { aw_cnt += 1; aw_pnl += p; if out == 1 { aw_wins += 1; } }
            Some(-1) => { al_cnt += 1; al_pnl += p; if out == 1 { al_wins += 1; } }
            _ => {}
        }
        if out != 0 { prev_outcome = Some(out); }
        by_sym.entry(t.symbol.to_ascii_uppercase()).or_default().push(p, t.r_multiple);
        by_side.entry(norm_side(&t.side).into()).or_default().push(p, t.r_multiple);
        by_sess.entry(session_from_utc_sec(*ts).into()).or_default().push(p, t.r_multiple);
        let (ord, lbl) = weekday_from_utc_sec(*ts);
        by_day.entry((ord, lbl.into())).or_default().push(p, t.r_multiple);
    }

    let n = rows.len();
    let mut sym_vec: Vec<_> = by_sym.into_iter().map(|(k, v)| v.finish(k)).collect();
    sym_vec.sort_by(|a, b| b.net_pnl.abs().total_cmp(&a.net_pnl.abs()));
    sym_vec.truncate(10);
    let mut side_vec: Vec<_> = by_side.into_iter().map(|(k, v)| v.finish(k)).collect();
    side_vec.sort_by(|a, b| a.key.cmp(&b.key));
    let mut sess_vec: Vec<_> = by_sess.into_iter().map(|(k, v)| v.finish(k)).collect();
    sess_vec.sort_by(|a, b| b.net_pnl.total_cmp(&a.net_pnl));
    let mut day_pairs: Vec<_> = by_day.into_iter().map(|((ord, k), v)| (ord, v.finish(k))).collect();
    day_pairs.sort_by_key(|(ord, _)| *ord);
    let day_vec: Vec<_> = day_pairs.into_iter().map(|(_, b)| b).collect();

    let best_session = sess_vec.first().filter(|b| b.net_pnl > 0.0).map(|b| b.key.clone());
    let worst_session = sess_vec.last().filter(|b| b.net_pnl < 0.0).map(|b| b.key.clone());

    let j_rows: Vec<&JournalEntryRecord> = journal.iter()
        .filter(|j| !j.id.starts_with("jrn-seed-"))
        .filter(|j| sym_f.as_deref().is_none_or(|s| j.symbol.eq_ignore_ascii_case(s)))
        .filter(|j| parse_utc_timestamp(&j.created_at_utc).unwrap_or(query.now_utc_sec) >= cutoff)
        .collect();
    let mut j_tags: HashMap<String, JournalTagBucket> = HashMap::new();
    for j in &j_rows {
        let key = if j.tag.trim().is_empty() { "Untagged".into() } else { j.tag.trim().to_string() };
        let b = j_tags.entry(key.clone()).or_insert_with(|| JournalTagBucket { tag: key, entries: 0, wins: 0, losses: 0, breakeven: 0, a_grade_count: 0 });
        b.entries += 1;
        if j.grade.trim().to_ascii_uppercase().starts_with('A') { b.a_grade_count += 1; }
        match j.outcome.as_deref().unwrap_or("").trim().to_ascii_uppercase().as_str() {
            "WIN" => b.wins += 1, "LOSS" => b.losses += 1, "BE" | "BREAKEVEN" => b.breakeven += 1, _ => {}
        }
    }
    let mut tag_vec: Vec<_> = j_tags.into_values().collect();
    tag_vec.sort_by(|a, b| b.entries.cmp(&a.entries));
    tag_vec.truncate(10);

    let recent_trades = rows.iter().rev().take(query.recent_limit.min(25)).map(|(_, t)| (*t).clone()).collect();
    let recent_journal_entries = j_rows.iter().take(query.journal_limit.min(15)).map(|j| CompactJournalItem {
        created_at_utc: j.created_at_utc.clone(), symbol: j.symbol.clone(), timeframe: j.timeframe.clone(),
        tag: j.tag.clone(), grade: j.grade.clone(), bias: j.bias.clone(), outcome: j.outcome.clone(),
        title: j.title.clone(), note: j.note.chars().take(180).collect(),
    }).collect();

    TradeHistoryAnalyticsReport {
        days, symbol_filter: sym_f, side_filter: side_f, trade_count: n, wins, losses, breakeven: be,
        win_rate_pct: round_prec(if n > 0 { (wins as f64 / n as f64) * 100.0 } else { 0.0 }, 1),
        net_pnl: round_prec(net, 2), gross_profit: round_prec(gross_p, 2), gross_loss: round_prec(gross_l, 2),
        profit_factor: (gross_l > 0.0).then(|| round_prec(gross_p / gross_l, 2)),
        expectancy_usd: round_prec(if n > 0 { net / n as f64 } else { 0.0 }, 2),
        avg_win_usd: round_prec(if wins > 0 { gross_p / wins as f64 } else { 0.0 }, 2),
        avg_loss_usd: round_prec(if losses > 0 { gross_l / losses as f64 } else { 0.0 }, 2),
        avg_r: round_prec(if r_cnt > 0 { sum_r / r_cnt as f64 } else { 0.0 }, 2),
        max_win_streak: max_w, max_loss_streak: max_l, max_drawdown_usd: round_prec(max_dd, 2),
        total_lots: round_prec(total_lots, 2),
        by_symbol: sym_vec, by_side: side_vec, by_session: sess_vec, by_weekday: day_vec,
        behavioral: BehavioralStats {
            after_win_trades: aw_cnt,
            after_win_win_rate_pct: (aw_cnt > 0).then(|| round_prec((aw_wins as f64 / aw_cnt as f64) * 100.0, 1)),
            after_win_avg_pnl: (aw_cnt > 0).then(|| round_prec(aw_pnl / aw_cnt as f64, 2)),
            after_loss_trades: al_cnt,
            after_loss_win_rate_pct: (al_cnt > 0).then(|| round_prec((al_wins as f64 / al_cnt as f64) * 100.0, 1)),
            after_loss_avg_pnl: (al_cnt > 0).then(|| round_prec(al_pnl / al_cnt as f64, 2)),
            best_session, worst_session,
        },
        journal_count: j_rows.len(), by_journal_tag: tag_vec, recent_trades, recent_journal_entries,
    }
}
