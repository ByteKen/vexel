use std::fs;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use vexel_lib::adapters::whisper_model_http::{
    parse_byte_range, sanitize_model_rel_path, serve_whisper_http_loop,
};
use vexel_lib::adapters::whisper_model_store::whisper_store_root;

#[test]
fn rejects_path_traversal_and_parses_ranges() {
    assert!(sanitize_model_rel_path("/../secrets.json").is_none());
    assert!(sanitize_model_rel_path("/onnx-community\\whisper-base\\config.json").is_none());
    assert!(sanitize_model_rel_path("/").is_none());
    assert!(sanitize_model_rel_path("/onnx-community/moonshine-base-ONNX/onnx/encoder_model_quantized.onnx").is_some());
    assert_eq!(parse_byte_range("bytes=0-15", 100), Some((0, 15)));
    assert_eq!(parse_byte_range("bytes=90-500", 100), Some((90, 99)));
    assert_eq!(parse_byte_range("bytes=-10", 100), Some((90, 99)));
    assert_eq!(parse_byte_range("bytes=100-120", 100), None);
}

#[tokio::test]
async fn streams_model_files_with_token_range_and_corp_headers() {
    let base = std::env::temp_dir().join(format!("vexel_model_http_test_{}", std::process::id()));
    let _ = fs::remove_dir_all(&base);
    let target = whisper_store_root(&base).join("onnx-community/moonshine-base-ONNX/config.json");
    fs::create_dir_all(target.parent().unwrap()).unwrap();
    fs::write(&target, b"0123456789abcdef").unwrap();

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let tok = "deadbeefcafebabe".to_string();
    let task = tokio::spawn(serve_whisper_http_loop(listener, base.clone(), tok.clone()));

    let send_raw = |raw: String| async move {
        let mut s = TcpStream::connect(addr).await.unwrap();
        s.write_all(raw.as_bytes()).await.unwrap();
        let mut resp = Vec::new();
        s.read_to_end(&mut resp).await.unwrap();
        String::from_utf8_lossy(&resp).into_owned()
    };

    let bad = send_raw("GET /wrong/onnx-community/moonshine-base-ONNX/config.json HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n".into()).await;
    assert!(bad.starts_with("HTTP/1.1 403"));

    let ok = send_raw(format!("GET /{tok}/onnx-community/moonshine-base-ONNX/config.json HTTP/1.1\r\nHost: 127.0.0.1\r\nRange: bytes=4-9\r\n\r\n")).await;
    assert!(ok.starts_with("HTTP/1.1 206"));
    assert!(ok.contains("Cross-Origin-Resource-Policy: cross-origin"));
    assert!(ok.contains("Content-Range: bytes 4-9/16"));
    assert!(ok.ends_with("\r\n\r\n456789"));

    task.abort();
    let _ = fs::remove_dir_all(&base);
}
