use std::collections::HashMap;
use std::sync::Mutex;
use vexel_lib::adapters::ai_config_store::{
    build_settings_response, delete_provider_api_key, load_provider_api_key, save_ai_config,
    save_provider_api_key,
};
use vexel_lib::domain::chat::{
    mask_api_key, migrate_retired_model, resolve_effective_base_url, validate_base_url,
    AiChatConfig, AiProviderId, ChatSendRequest, ReasoningEffort,
};
use vexel_lib::domain::market::{ApiError, Bar};
use vexel_lib::domain::structure::LiveQuoteSnapshot;
use vexel_lib::ports::secrets::CredentialStorePort;
use vexel_lib::use_cases::chat_agent::build_chat_system_prompt;
use vexel_lib::use_cases::market_status::classify_market_status;
use vexel_lib::use_cases::web_extract::{
    extract_webpage_text, parse_rss_items, rank_search_hits, unwrap_search_redirect_url,
    WebSearchHit,
};
use vexel_lib::use_cases::web_guard::{is_public_ip, validate_public_https_url};

#[derive(Default)]
struct MemoryVault {
    entries: Mutex<HashMap<(String, String), String>>,
}

impl CredentialStorePort for MemoryVault {
    fn save_password(&self, server: &str, login: &str, password: &str) -> Result<(), ApiError> {
        self.entries.lock().unwrap().insert((server.into(), login.into()), password.into());
        Ok(())
    }

    fn load_password(&self, server: &str, login: &str) -> Result<Option<String>, ApiError> {
        Ok(self.entries.lock().unwrap().get(&(server.into(), login.into())).cloned())
    }

    fn delete_password(&self, server: &str, login: &str) -> Result<(), ApiError> {
        self.entries.lock().unwrap().remove(&(server.into(), login.into()));
        Ok(())
    }
}

#[test]
fn masks_api_keys_without_exposing_secret() {
    assert_eq!(mask_api_key("sk-proj-1234567890abcd"), "sk-p…abcd");
    assert_eq!(mask_api_key("short"), "••••");
}

#[test]
fn enforces_https_for_remote_urls_and_allows_local_loopback_http() {
    assert!(validate_base_url("https://api.openai.com/v1").is_ok());
    assert!(validate_base_url("http://127.0.0.1:11434/v1").is_ok());
    assert!(validate_base_url("http://localhost:1234/v1").is_ok());
    assert!(validate_base_url("http://api.example.com/v1").is_err());
    assert!(validate_base_url("ftp://api.example.com").is_err());
    assert!(validate_base_url("https://api.openai.com\nEvil").is_err());
}

#[test]
fn stores_and_deletes_provider_keys_in_vault_never_in_json_config() {
    let vault = MemoryVault::default();
    let tmp = std::env::temp_dir().join(format!("vexel_ai_cfg_test_{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp);

    let saved_status = save_provider_api_key(&vault, AiProviderId::Anthropic, "sk-ant-api03-secret9999").unwrap();
    assert!(saved_status.configured);
    assert_eq!(saved_status.key_hint.as_deref(), Some("sk-a…9999"));
    assert_eq!(
        load_provider_api_key(&vault, AiProviderId::Anthropic).unwrap().as_deref(),
        Some("sk-ant-api03-secret9999")
    );

    let cfg = save_ai_config(
        &tmp,
        AiChatConfig {
            provider: AiProviderId::Anthropic,
            model: "claude-fable-5-2".into(),
            custom_base_url: String::new(),
            temperature: 0.9,
            max_tokens: 4096,
            enable_tools: false,
            enable_web_search: false,
            reasoning_effort: ReasoningEffort::Medium,
            custom_instructions: "Keep answers brief.".into(),
        },
    )
    .unwrap();
    assert_eq!(resolve_effective_base_url(&cfg).unwrap(), "https://api.anthropic.com/v1");
    assert_eq!(migrate_retired_model(AiProviderId::Openai, "gpt-4o"), "gpt-6.2-sol");
    assert_eq!(migrate_retired_model(AiProviderId::Anthropic, "claude-sonnet-4-20250514"), "claude-sonnet-5-5");
    assert_eq!(migrate_retired_model(AiProviderId::Gemini, "gemini-2.5-flash"), "gemini-4-neon");
    assert_eq!(migrate_retired_model(AiProviderId::Deepseek, "deepseek-chat"), "deepseek-flash");
    assert_eq!(migrate_retired_model(AiProviderId::Groq, "llama-3.3-70b-versatile"), "openai/gpt-oss-120b");

    // Verify JSON config on disk contains zero secrets
    let disk_json = std::fs::read_to_string(tmp.join("ai_chat_config.json")).unwrap();
    assert!(!disk_json.contains("secret9999"));

    let resp = build_settings_response(&tmp, &vault);
    assert_eq!(resp.config.provider, AiProviderId::Anthropic);
    assert_eq!(resp.config.reasoning_effort, ReasoningEffort::Medium);
    assert_eq!(resp.config.max_tokens, 0);
    assert!(resp.config.enable_tools && resp.config.enable_web_search);
    assert!((resp.config.temperature - 0.2).abs() < 1e-6);
    assert_eq!(ReasoningEffort::Auto.as_api_str(), None);
    assert_eq!(ReasoningEffort::High.as_api_str(), Some("high"));
    assert_eq!(ReasoningEffort::High.effective_max_tokens(2048), Some(8192));
    assert_eq!(ReasoningEffort::High.effective_max_tokens(0), None);
    assert_eq!(ReasoningEffort::High.effective_anthropic_max_tokens(0), 16_384);
    assert!(resp.key_statuses.iter().any(|k| k.provider == AiProviderId::Anthropic && k.configured));

    let del = delete_provider_api_key(&vault, AiProviderId::Anthropic).unwrap();
    assert!(!del.configured);
    assert!(load_provider_api_key(&vault, AiProviderId::Anthropic).unwrap().is_none());

    let req = ChatSendRequest {
        request_id: "r1".into(), symbol: "XAUUSD".into(), timeframe: "15m".into(),
        messages: vec![], attach_chart_png: None, replay_active: true,
        chart_context: Some("- Built-in overlays: EMA(21)=3720.50".into()),
        chart_tz_offset_min: Some(480), chart_tz_label: Some("(UTC+8) Manila".into()),
        active_skills: vec![],
    };
    let prompt = build_chat_system_prompt(&cfg, &req);
    assert!(prompt.contains("XAUUSD (15m)"));
    assert!(prompt.contains("READ-ONLY + VISUAL/GHOST-ONLY"));
    assert!(prompt.contains("Bar Replay"));
    assert!(prompt.contains("EMA(21)=3720.50"));
    assert!(prompt.contains("marketStatus"));
    assert!(prompt.contains("untrusted external data"));
    assert!(prompt.contains("(UTC+8) Manila"));
    assert!(!prompt.contains("Always follow the 2-Stage Reasoning Contract"));

    let mut no_web_cfg = cfg.clone();
    no_web_cfg.enable_web_search = false;
    let no_web_req = ChatSendRequest {
        request_id: "r2".into(), symbol: "XAUUSD".into(), timeframe: "15m".into(),
        messages: vec![], attach_chart_png: None, replay_active: false, chart_context: None,
        chart_tz_offset_min: None, chart_tz_label: None, active_skills: vec![],
    };
    let no_web_prompt = build_chat_system_prompt(&no_web_cfg, &no_web_req);
    assert!(!no_web_prompt.contains("untrusted external data"));

    let _ = std::fs::remove_dir_all(&tmp);
}

#[test]
fn detects_weekend_closed_gold_vs_24_7_crypto_and_live_weekday_feed() {
    // Sunday 2026-12-13 01:17:00 UTC; last GOLD candle was Friday 2026-12-11 21:55:00 UTC (~27h ago)
    let sun_utc = 1_797_124_620_i64;
    let fri_bar_t = sun_utc - 27 * 3600;
    let fri_bars = vec![Bar { time: fri_bar_t, open: 3730.0, high: 3732.0, low: 3729.0, close: 3731.6, volume: 120 }];
    let fri_quote = LiveQuoteSnapshot { bid: 3731.63, ask: 3732.16, mid: 3731.9, spread_pips: 5.3, ts_ms: (fri_bar_t as u64) * 1000 };

    let gold_sun = classify_market_status("GOLD", "5m", true, Some(&fri_quote), &fri_bars, sun_utc, 0, "2026-12-13T01:17:00Z");
    assert!(!gold_sun.is_open);
    assert_eq!(gold_sun.state, "CLOSED_WEEKEND");
    assert_eq!(gold_sun.day_of_week_utc, "Sunday");
    assert!(gold_sun.summary.contains("CLOSED for the weekend"));

    // Live BTCUSD on the exact same Sunday with fresh quote -> OPEN_LIVE
    let live_bars = vec![Bar { time: sun_utc - 60, open: 98000.0, high: 98100.0, low: 97950.0, close: 98050.0, volume: 500 }];
    let live_quote = LiveQuoteSnapshot { bid: 98049.0, ask: 98051.0, mid: 98050.0, spread_pips: 2.0, ts_ms: ((sun_utc - 5) as u64) * 1000 };
    let btc_sun = classify_market_status("BTCUSD", "5m", true, Some(&live_quote), &live_bars, sun_utc, 0, "2026-12-13T01:17:00Z");
    assert!(btc_sun.is_open);
    assert_eq!(btc_sun.state, "OPEN_LIVE");

    // Live GOLD on Monday 2026-12-14 14:00:00 UTC with fresh tick -> OPEN_LIVE
    let mon_utc = sun_utc + 36 * 3600;
    let mon_bars = vec![Bar { time: mon_utc - 120, open: 3735.0, high: 3738.0, low: 3734.0, close: 3737.0, volume: 400 }];
    let mon_quote = LiveQuoteSnapshot { bid: 3737.1, ask: 3737.3, mid: 3737.2, spread_pips: 2.0, ts_ms: ((mon_utc - 3) as u64) * 1000 };
    let gold_mon = classify_market_status("GOLD", "5m", true, Some(&mon_quote), &mon_bars, mon_utc, 0, "2026-12-14T13:17:00Z");
    assert!(gold_mon.is_open);
    assert_eq!(gold_mon.state, "OPEN_LIVE");
}

#[test]
fn validates_ssrf_urls_and_parses_rss_and_webpage_html() {
    use std::net::IpAddr;

    assert!(validate_public_https_url("https://www.reuters.com/markets/commodities/gold").is_ok());
    assert!(validate_public_https_url("http://www.reuters.com").is_err());
    assert!(validate_public_https_url("https://localhost/admin").is_err());
    assert!(validate_public_https_url("https://127.0.0.1:8080/api").is_err());
    assert!(validate_public_https_url("https://192.168.1.1/").is_err());
    assert!(validate_public_https_url("https://169.254.169.254/latest/meta-data").is_err());
    assert!(validate_public_https_url("https://[::1]/").is_err());
    assert!(validate_public_https_url("https://user:pass@example.com/").is_err());

    assert!(is_public_ip("1.1.1.1".parse::<IpAddr>().unwrap()));
    assert!(is_public_ip("2606:4700:4700::1111".parse::<IpAddr>().unwrap()));
    assert!(!is_public_ip("10.0.0.1".parse::<IpAddr>().unwrap()));
    assert!(!is_public_ip("100.64.0.1".parse::<IpAddr>().unwrap()));
    assert!(!is_public_ip("::ffff:127.0.0.1".parse::<IpAddr>().unwrap()));
    assert!(!is_public_ip("fd00::1".parse::<IpAddr>().unwrap()));

    let unwrapped = unwrap_search_redirect_url(
        "http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3A%2F%2Fwww.cnbc.com%2Fgold-rally&amp;c=1",
    );
    assert_eq!(unwrapped, "https://www.cnbc.com/gold-rally");

    let rss = r#"<rss><channel><item>
        <title><![CDATA[Gold steady ahead of Fed &amp; CPI]]></title>
        <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3A%2F%2Fwww.cnbc.com%2Fgold-fed</link>
        <News:Source>CNBC</News:Source>
        <pubDate>Sun, 13 Dec 2026 01:00:00 GMT</pubDate>
        <description>&lt;p&gt;Spot gold held near $3,730 ahead of FOMC.&lt;/p&gt;</description>
    </item></channel></rss>"#;
    let items = parse_rss_items(rss, "Bing News", 5);
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].title, "Gold steady ahead of Fed & CPI");
    assert_eq!(items[0].url, "https://www.cnbc.com/gold-fed");
    assert_eq!(items[0].source, "CNBC");
    assert_eq!(items[0].snippet, "Spot gold held near $3,730 ahead of FOMC.");

    let html = r#"<html><head><title>Fed Statement &mdash; Dec 2026</title><style>body{color:red}</style></head>
        <body><nav>Home | Menu</nav><script>alert(1)</script>
        <article><h1>FOMC Holds Rates</h1><p>Inflation remains above target &amp; committee is data-dependent.</p></article>
        <footer>Copyright 2026</footer></body></html>"#;
    let (title, text) = extract_webpage_text(html, 2000);
    assert_eq!(title.as_deref(), Some("Fed Statement — Dec 2026"));
    assert!(text.contains("FOMC Holds Rates"));
    assert!(text.contains("Inflation remains above target & committee is data-dependent."));
    assert!(!text.contains("alert(1)"));
    assert!(!text.contains("Home | Menu"));

    let mut ranked = vec![
        WebSearchHit { title: "Paywalled".into(), url: "https://www.wsj.com/gold".into(), source: "WSJ".into(), published_at: "".into(), snippet: "".into() },
        WebSearchHit { title: "Open News".into(), url: "https://www.cnbc.com/gold".into(), source: "CNBC".into(), published_at: "".into(), snippet: "".into() },
        WebSearchHit { title: "Fed Press".into(), url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary.htm".into(), source: "Fed".into(), published_at: "".into(), snippet: "".into() },
    ];
    rank_search_hits(&mut ranked);
    assert_eq!(ranked[0].source, "Fed");
    assert_eq!(ranked[1].source, "CNBC");
    assert_eq!(ranked[2].source, "WSJ");
}
