use crate::domain::context_v2::{EventMode, MarketContextV2Snapshot, StructureQuality};
use crate::domain::market::{Bar, OrderSide};
use crate::domain::structure::{MarketBias, MarketContextSnapshot};

#[derive(Debug, Clone)]
pub struct SimDecision {
    pub side: Option<OrderSide>,
    pub entry: f64,
    pub sl: f64,
    pub tp: f64,
    pub cited_ids: Vec<String>,
}

pub fn simulate_v1_policy(snap: &MarketContextSnapshot) -> SimDecision {
    let abstain = SimDecision { side: None, entry: 0.0, sl: 0.0, tp: 0.0, cited_ids: Vec::new() };
    let (Some(st), Some(q)) = (&snap.structure, &snap.quote) else { return abstain; };
    let Some(ev) = st.last_bos.as_ref().or(st.last_choch.as_ref()) else { return abstain; };
    let atr = st.atr_14.max(1e-6);
    let side = if ev.direction == "UP" { OrderSide::Long } else { OrderSide::Short };
    let (entry, sl, tp) = match side {
        OrderSide::Long => (q.mid, q.mid - atr * 1.2, q.mid + atr * 2.4),
        OrderSide::Short => (q.mid, q.mid + atr * 1.2, q.mid - atr * 2.4),
    };
    SimDecision { side: Some(side), entry, sl, tp, cited_ids: Vec::new() }
}

/// Deterministic Stage 1 (Analyst) + Stage 2 (Adversarial Critic) reference policy for `v2`.
pub fn simulate_v2_policy(snap: &MarketContextV2Snapshot) -> SimDecision {
    let abstain = SimDecision { side: None, entry: 0.0, sl: 0.0, tp: 0.0, cited_ids: Vec::new() };
    if !snap.data_ready { return abstain; }
    let (Some(reg), Some(st), Some(q), Some(ev_ctx)) = (&snap.regime, &snap.structure, &snap.quote, &snap.event_context) else {
        return abstain;
    };
    let Some(atr) = reg.atr_14.filter(|&a| a > 0.0) else { return abstain; };

    // Stage 1: NO_SETUP in dead chop or low-liquidity rollover (never suppress TREND_PULLBACK or catalyst modes)
    if reg.state == "LOW_LIQ_ROLLOVER" || reg.state == "RANGING_CHOP" {
        return abstain;
    }

    let qual_event = st.last_external_event.as_ref()
        .filter(|e| e.quality != StructureQuality::Weak)
        .or_else(|| st.last_internal_event.as_ref().filter(|e| e.quality != StructureQuality::Weak));

    let htf_bull = snap.htf_summary.as_ref().map(|h| h.h1.bias == MarketBias::Bullish && h.h4.bias == MarketBias::Bullish).unwrap_or(false);
    let htf_bear = snap.htf_summary.as_ref().map(|h| h.h1.bias == MarketBias::Bearish && h.h4.bias == MarketBias::Bearish).unwrap_or(false);

    let (side, mut cited) = if let Some(ev) = qual_event {
        let s = if ev.direction == "UP" { OrderSide::Long } else { OrderSide::Short };
        (s, vec![ev.id.clone()])
    } else if ev_ctx.mode == EventMode::PreEvent && (htf_bull || htf_bear) {
        let s = if htf_bull { OrderSide::Long } else { OrderSide::Short };
        (s, vec!["htf_1H".into(), "htf_4H".into()])
    } else {
        return abstain;
    };

    // Ground entry & structural SL invalidation to active FVG/OB/swing (Stage 2 Invalidation Integrity)
    let mut entry = q.mid;
    let mut invalidation: Option<f64> = None;
    if let Some(pois) = &snap.pois {
        let want_side = if side == OrderSide::Long { "BULLISH" } else { "BEARISH" };
        if let Some(fvg) = pois.fvgs.iter().find(|f| f.side == want_side && f.status != "INVERTED") {
            let proximal = if side == OrderSide::Long { fvg.remaining_high } else { fvg.remaining_low };
            if (q.mid - proximal).abs() <= 1.2 * atr { entry = proximal; }
            invalidation = Some(if side == OrderSide::Long { fvg.low } else { fvg.high });
            cited.push(fvg.id.clone());
        } else if let Some(ob) = pois.order_blocks.iter().find(|o| o.side == want_side) {
            invalidation = Some(if side == OrderSide::Long { ob.low } else { ob.high });
            cited.push(ob.id.clone());
        }
    }
    if let Some(sw) = st.swings.last() { cited.push(sw.id.clone()); }
    if st.dealing_range.is_some() { cited.push("dealingRange".into()); }

    let sl_mult = match ev_ctx.mode {
        EventMode::PreEvent => 1.8,
        EventMode::PostEventExpansion => 1.6,
        EventMode::Normal => 1.35,
    };
    let (sl, tp) = match side {
        OrderSide::Long => {
            let base_sl = entry - atr * sl_mult;
            let struct_sl = invalidation.filter(|&v| v < entry).map(|v| v - atr * 0.5).unwrap_or(base_sl);
            let final_sl = base_sl.min(struct_sl);
            let risk = (entry - final_sl).max(atr * sl_mult);
            (final_sl, entry + risk * 2.1)
        }
        OrderSide::Short => {
            let base_sl = entry + atr * sl_mult;
            let struct_sl = invalidation.filter(|&v| v > entry).map(|v| v + atr * 0.5).unwrap_or(base_sl);
            let final_sl = base_sl.max(struct_sl);
            let risk = (final_sl - entry).max(atr * sl_mult);
            (final_sl, entry - risk * 2.1)
        }
    };

    if ev_ctx.mode == EventMode::Normal && q.spread_to_atr_pct.unwrap_or(0.0) > 12.0 {
        return abstain;
    }

    SimDecision { side: Some(side), entry, sl, tp, cited_ids: cited }
}

pub fn evaluate_forward_r(dec: &SimDecision, future: &[Bar]) -> Option<f64> {
    let side = dec.side?;
    let risk = (dec.entry - dec.sl).abs();
    if risk <= 1e-9 || future.is_empty() { return None; }

    let mut entered = false;
    for b in future {
        if !entered {
            let filled = match side {
                OrderSide::Long => b.low <= dec.entry || b.open <= dec.entry,
                OrderSide::Short => b.high >= dec.entry || b.open >= dec.entry,
            };
            if filled { entered = true; } else { continue; }
        }
        match side {
            OrderSide::Long => {
                if b.low <= dec.sl { return Some(-1.0); }
                if b.high >= dec.tp { return Some((dec.tp - dec.entry) / risk); }
            }
            OrderSide::Short => {
                if b.high >= dec.sl { return Some(-1.0); }
                if b.low <= dec.tp { return Some((dec.entry - dec.tp) / risk); }
            }
        }
    }
    if !entered { return None; }
    let last_c = future.last().unwrap().close;
    let pnl = match side { OrderSide::Long => last_c - dec.entry, OrderSide::Short => dec.entry - last_c };
    Some((pnl / risk).clamp(-1.0, 3.0))
}
