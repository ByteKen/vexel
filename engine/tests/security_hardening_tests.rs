use std::sync::Arc;
use std::time::Duration;
use tokio::io::AsyncWriteExt;
use tokio::sync::mpsc;
use vexel_lib::adapters::agent_hub::AgentHub;
use vexel_lib::adapters::mt5_bridge::Mt5BridgeServer;
use vexel_lib::adapters::mt5_listeners::serve_stream;
use vexel_lib::domain::market::{AccountSnapshot, Bar};

#[test]
fn stale_session_detach_never_drops_reconnected_session() {
    let bridge = Mt5BridgeServer::default();
    let (tx1, _rx1) = mpsc::unbounded_channel();
    let (sid1, _close1) = bridge.attach_session("LOCAL_TCP", tx1);
    assert!(bridge.is_connected());

    let (tx2, mut rx2) = mpsc::unbounded_channel();
    let (sid2, _close2) = bridge.attach_session("NAMED_PIPE", tx2);
    assert_ne!(sid1, sid2);

    // Late exit from stale session #1 must be ignored
    assert!(!bridge.detach_session(Some(sid1)));
    assert!(bridge.is_connected());
    assert_eq!(bridge.stats().transport, "NAMED_PIPE");
    assert!(rx2.try_recv().is_ok()); // Welcome sent on session #2

    // Active session #2 detach succeeds cleanly
    assert!(bridge.detach_session(Some(sid2)));
    assert!(!bridge.is_connected());
}

#[tokio::test]
async fn bridge_listener_drops_oversized_unterminated_frame() {
    let bridge = Arc::new(Mt5BridgeServer::default());
    let (srv_io, mut cli_io) = tokio::io::duplex(65_536);
    let b_srv = Arc::clone(&bridge);
    let handle = tokio::spawn(async move {
        serve_stream(b_srv, "LOCAL_TCP", srv_io).await;
    });

    // Stream > 4 MiB without newline; serve_stream must terminate and detach
    let chunk = vec![b'A'; 65_536];
    for _ in 0..70 {
        if cli_io.write_all(&chunk).await.is_err() {
            break;
        }
    }
    let res = tokio::time::timeout(Duration::from_secs(2), handle).await;
    assert!(res.is_ok(), "serve_stream must exit promptly on oversized frame");
    assert!(!bridge.is_connected());
}

#[test]
fn agent_hub_exposes_live_spread_and_floating_drawdown_for_risk_guards() {
    let hub = AgentHub::default();
    hub.record_tick(
        "GOLD",
        3780.0,
        3780.8,
        8.0,
        1_796_000_000_000,
        &Bar { time: 1_796_000_000, open: 3780.0, high: 3781.0, low: 3779.0, close: 3780.5, volume: 10 },
    );
    assert_eq!(hub.latest_spread_pips("gold"), Some(8.0));
    assert_eq!(hub.latest_spread_pips("EURUSD"), None);

    hub.record_account(AccountSnapshot {
        login: "100".into(), server: "Demo".into(), balance: 10_000.0, equity: 9_650.0,
        free_margin: 9_000.0, currency: "USD".into(), leverage: 100,
    });
    let dd = hub.floating_drawdown_pct().expect("drawdown");
    assert!((dd - 3.5).abs() < 1e-6);
}
