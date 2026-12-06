use std::fs;
use std::path::Path;
use vexel_lib::use_cases::replay_eval::run_ab_replay;
use vexel_lib::use_cases::replay_scenarios::{build_50_replay_scenarios, ReplaySnapshot};

fn load_scenarios_from_dir(dir: &Path) -> Vec<ReplaySnapshot> {
    let mut loaded = Vec::new();
    let Ok(entries) = fs::read_dir(dir) else { return loaded; };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("json") {
            if let Ok(raw) = fs::read_to_string(&path) {
                if let Ok(sc) = serde_json::from_str::<ReplaySnapshot>(&raw) {
                    loaded.push(sc);
                } else if let Ok(mut list) = serde_json::from_str::<Vec<ReplaySnapshot>>(&raw) {
                    loaded.append(&mut list);
                }
            }
        }
    }
    loaded
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let json_mode = args.iter().any(|a| a == "--json");
    let custom_dir = args.iter().skip(1).find(|a| !a.starts_with("--"));

    let scenarios = match custom_dir {
        Some(dir) => {
            let loaded = load_scenarios_from_dir(Path::new(dir));
            if loaded.is_empty() {
                eprintln!("No ReplaySnapshot JSON files found in '{dir}'; falling back to built-in 50-scenario set.");
                build_50_replay_scenarios()
            } else {
                loaded
            }
        }
        None => build_50_replay_scenarios(),
    };

    let report = run_ab_replay(&scenarios);
    if json_mode {
        println!("{}", serde_json::to_string_pretty(&report).unwrap_or_default());
        return;
    }

    println!("Vexel Context Engine A/B Replay ({} scenarios)", scenarios.len());
    println!("-----------------------------------------------------------------------");
    println!("{:<32} | {:>14} | {:>14}", "Metric", "v1", "v2");
    println!("-----------------------------------------------------------------------");
    println!("{:<32} | {:>13.1}% | {:>13.1}%", "BOS/CHoCH Precision (>85%)", report.v1.bos_precision_pct, report.v2.bos_precision_pct);
    println!("{:<32} | {:>13.1}% | {:>13.1}%", "BOS/CHoCH Recall", report.v1.bos_recall_pct, report.v2.bos_recall_pct);
    println!("{:<32} | {:>13.1}% | {:>13.1}%", "FVG Detection Rate", report.v1.fvg_detected_rate_pct, report.v2.fvg_detected_rate_pct);
    println!("{:<32} | {:>13.1}% | {:>13.1}%", "NFP/Event Dir Accuracy", report.v1.event_directional_accuracy_pct, report.v2.event_directional_accuracy_pct);
    println!("{:<32} | {:>13.1}% | {:>13.1}%", "Chop/Rollover Abstention (>75%)", report.v1.chop_rollover_abstention_pct, report.v2.chop_rollover_abstention_pct);
    println!("{:<32} | {:>13.1}% | {:>13.1}%", "Level Grounding Rate (100%)", report.v1.level_grounding_rate_pct, report.v2.level_grounding_rate_pct);
    println!("{:<32} | {:>14} | {:>14}", "Trades Taken", report.v1.trades_taken, report.v2.trades_taken);
    println!("{:<32} | {:>13.2}R | {:>13.2}R", "Forward 24-Bar Expectancy", report.v1.forward_expectancy_r, report.v2.forward_expectancy_r);
    println!("{:<32} | {:>13.1}% | {:>13.1}%", "Win Rate", report.v1.win_rate_pct, report.v2.win_rate_pct);
    println!("{:<32} | {:>10} tok | {:>10} tok", "Avg / Max Tokens (<2000)", report.v1.max_tokens, report.v2.max_tokens);
    println!("{:<32} | {:>11.2} ms | {:>11.2} ms", "Max Build Time (<150ms)", report.v1.max_build_ms, report.v2.max_build_ms);
    println!("-----------------------------------------------------------------------");
    println!("ALL V2 GATES PASSED: {}", report.all_v2_gates_passed);
    if !report.all_v2_gates_passed {
        std::process::exit(1);
    }
}
