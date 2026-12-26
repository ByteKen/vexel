use serde::Serialize;
use crate::domain::market::ApiError;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopProposal {
    pub name: String,
    pub family: String,
    pub thesis: String,
    pub code: String,
}

fn strip_think_blocks(raw: &str) -> String {
    let mut s = raw.to_string();
    for (open, close) in [("<think>", "</think>"), ("<thought>", "</thought>")] {
        while let Some(a) = s.find(open) {
            if let Some(rel) = s[a + open.len()..].find(close) {
                s.replace_range(a..a + open.len() + rel + close.len(), "");
            } else {
                s.truncate(a);
                break;
            }
        }
    }
    s
}

pub fn parse_loop_proposal(raw: &str, iteration: usize) -> Result<LoopProposal, ApiError> {
    let cleaned = strip_think_blocks(raw);
    let mut title = String::new();
    let mut family = String::new();
    let mut thesis = String::new();
    for line in cleaned.lines() {
        let t = line.trim();
        if let Some(v) = t.strip_prefix("TITLE:") { title = v.trim().to_string(); }
        else if let Some(v) = t.strip_prefix("FAMILY:") { family = v.trim().to_string(); }
        else if let Some(v) = t.strip_prefix("THESIS:") { thesis = v.trim().to_string(); }
    }

    let code = extract_fenced_pine(&cleaned)
        .ok_or_else(|| ApiError::new("LOOP_PARSE_ERR", "AI response did not include a Pine Script code block."))?;
    if !code.contains("strategy(") || !code.contains("strategy.entry") {
        return Err(ApiError::new("LOOP_INVALID_STRATEGY", "Generated script is missing strategy(...) or strategy.entry(...)."));
    }

    Ok(LoopProposal {
        name: if title.is_empty() { format!("Quant Idea #{iteration}") } else { title.chars().take(54).collect() },
        family: if family.is_empty() { "Adaptive".into() } else { family.chars().take(28).collect() },
        thesis: if thesis.is_empty() { "Generated Pine v5 strategy candidate.".into() } else { thesis.chars().take(180).collect() },
        code,
    })
}

fn extract_fenced_pine(raw: &str) -> Option<String> {
    let mut in_fence = false;
    let mut buf = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if !in_fence {
            if trimmed.starts_with("```") { in_fence = true; buf.clear(); }
        } else if trimmed.starts_with("```") {
            let joined = buf.join("\n").trim().to_string();
            if joined.contains("strategy(") { return Some(joined); }
            in_fence = false;
        } else {
            buf.push(line);
        }
    }
    if in_fence && !buf.is_empty() {
        let joined = buf.join("\n").trim().to_string();
        if joined.contains("strategy(") { return Some(joined); }
    }
    for marker in ["//@version=5", "//@version=6", "strategy("] {
        if let Some(idx) = raw.find(marker) {
            let slice = raw[idx..].trim().trim_end_matches("```").trim();
            if slice.contains("strategy(") { return Some(slice.to_string()); }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_structured_loop_proposal_and_strips_think_blocks() {
        let sample = "TITLE: Donchian Breakout #3\nFAMILY: Breakout\nTHESIS: Buys close above N-bar high with ATR stop.\n```pine\n//@version=5\nstrategy(\"Donchian\", overlay=true)\nlen = input.int(20, \"Len\", minval=10, maxval=50, step=5)\nif close > ta.highest(high, len)[1]\n    strategy.entry(\"L\", strategy.long)\n```";
        let parsed = parse_loop_proposal(sample, 3).expect("parse proposal");
        assert_eq!(parsed.name, "Donchian Breakout #3");
        assert_eq!(parsed.family, "Breakout");
        assert!(parsed.code.contains("strategy.entry"));

        assert!(parse_loop_proposal("Just text with no code", 1).is_err());
        assert!(parse_loop_proposal("```pine\nindicator(\"X\")\nplot(close)\n```", 2).is_err());

        let with_think = "<think>drafting strategy()</think>\nTITLE: ORB\nFAMILY: Breakout\nTHESIS: Opens.\n//@version=5\nstrategy(\"ORB\")\nstrategy.entry(\"L\", strategy.long)";
        assert_eq!(parse_loop_proposal(with_think, 4).unwrap().name, "ORB");
    }
}
