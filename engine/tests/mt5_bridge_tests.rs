use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use vexel_lib::adapters::mt5_bridge::{Mt5BridgeServer, OrderReply};
use vexel_lib::adapters::mt5_listeners::serve_stream;
use vexel_lib::domain::bridge_protocol::EaOutboundMsg;

#[tokio::test]
async fn duplex_stream_handles_hello_ping_and_order_ack() {
    let bridge = Arc::new(Mt5BridgeServer::default());
    let (server_io, client_io) = tokio::io::duplex(4096);

    let srv_bridge = Arc::clone(&bridge);
    tokio::spawn(async move {
        serve_stream(srv_bridge, "NAMED_PIPE", server_io).await;
    });

    let (cr, mut cw) = tokio::io::split(client_io);
    let mut clines = BufReader::new(cr).lines();

    let welcome = clines.next_line().await.unwrap().unwrap();
    assert!(welcome.contains("welcome"));

    cw.write_all(b"{\"type\":\"hello\",\"protocol\":\"vexel.bridge.v1\",\"ea_version\":\"1.47\",\"transport\":\"NAMED_PIPE\",\"login\":\"12345\",\"server\":\"Demo\"}\n")
        .await
        .unwrap();
    tokio::time::sleep(Duration::from_millis(30)).await;
    assert!(bridge.is_connected());

    let seq = bridge.send_ping().expect("ping");
    let ping_line = clines.next_line().await.unwrap().unwrap();
    assert!(ping_line.contains(&format!("\"seq\":{seq}")));
    cw.write_all(format!("{{\"type\":\"pong\",\"seq\":{seq},\"ea_ts_ms\":1000}}\n").as_bytes())
        .await
        .unwrap();

    let req_id = bridge.next_req_id("ord");
    let ord_bridge = Arc::clone(&bridge);
    let rid_clone = req_id.clone();
    let wait_handle = tokio::spawn(async move {
        ord_bridge
            .send_order_and_wait(
                rid_clone.clone(),
                EaOutboundMsg::OrderSend {
                    req_id: rid_clone,
                    symbol: "XAUUSD".into(),
                    side: "LONG".into(),
                    order_type: "MARKET".into(),
                    lots: 0.5,
                    price: 3736.5,
                    sl: 3730.0,
                    tp: 3750.0,
                    comment: "Vexel".into(),
                },
                Duration::from_secs(2),
            )
            .await
    });

    let ord_line = clines.next_line().await.unwrap().unwrap();
    assert!(ord_line.contains(&req_id));
    cw.write_all(
        format!("{{\"type\":\"order_ack\",\"req_id\":\"{req_id}\",\"ticket\":\"900123\",\"price\":3736.52,\"lots\":0.5}}\n")
            .as_bytes(),
    )
    .await
    .unwrap();

    match wait_handle.await.unwrap().expect("ack") {
        OrderReply::Ack { ticket, price, lots } => {
            assert_eq!(ticket, "900123");
            assert!((price - 3736.52).abs() < 1e-6);
            assert!((lots - 0.5).abs() < 1e-6);
        }
        OrderReply::Err { message, .. } => panic!("unexpected err: {message}"),
    }
    assert!(bridge.stats().rtt_ms >= 0.0);
}

#[tokio::test]
async fn detach_if_stale_tears_down_stream_immediately_so_ea_can_reconnect_and_touch_rx_protects_wake() {
    let bridge = Arc::new(Mt5BridgeServer::default());
    let (server_io, client_io) = tokio::io::duplex(4096);

    let srv_bridge = Arc::clone(&bridge);
    let handle = tokio::spawn(async move {
        serve_stream(srv_bridge, "NAMED_PIPE", server_io).await;
    });

    let (cr, _cw) = tokio::io::split(client_io);
    let mut clines = BufReader::new(cr).lines();
    let _welcome = clines.next_line().await.unwrap().unwrap();
    assert!(bridge.is_connected());

    // System wake grace: touch_rx resets staleness so live session is NOT falsely dropped on resume.
    tokio::time::sleep(Duration::from_millis(35)).await;
    bridge.touch_rx();
    assert!(!bridge.detach_if_stale(Duration::from_millis(25)));
    assert!(bridge.is_connected());

    // Real staleness: detach_if_stale MUST abort serve_stream and close both pipe halves so client sees EOF.
    tokio::time::sleep(Duration::from_millis(40)).await;
    assert!(bridge.detach_if_stale(Duration::from_millis(20)));
    assert!(!bridge.is_connected());

    let eof = tokio::time::timeout(Duration::from_millis(500), clines.next_line())
        .await
        .expect("stream must close promptly without zombie half-open pipe")
        .unwrap();
    assert!(eof.is_none(), "client side must observe EOF so VexelBridge EA immediately reconnects");
    tokio::time::timeout(Duration::from_millis(500), handle)
        .await
        .expect("serve_stream task must exit promptly")
        .unwrap();
}
