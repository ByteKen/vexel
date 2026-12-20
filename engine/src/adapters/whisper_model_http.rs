use std::fs;
use std::path::{Path, PathBuf};
use tauri::http::{Method, Request, Response};
use crate::adapters::whisper_model_store::whisper_store_root;

pub fn sanitize_model_rel_path(uri_path: &str) -> Option<PathBuf> {
    let trimmed = uri_path.trim_start_matches('/');
    if trimmed.is_empty() || trimmed.contains('\\') || trimmed.contains('\0') {
        return None;
    }
    let mut out = PathBuf::new();
    for seg in trimmed.split('/') {
        if seg.is_empty() || seg == "." || seg == ".." {
            return None;
        }
        if !seg.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_')) {
            return None;
        }
        out.push(seg);
    }
    Some(out)
}

fn build_cors_response(status: u16, ct: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header("Access-Control-Allow-Origin", "*")
        .header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        .header("Access-Control-Allow-Headers", "*")
        .header("Content-Type", ct)
        .header("Cache-Control", "no-store")
        .body(body)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

pub fn serve_whisper_model_request(app_dir: &Path, req: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    if req.method() == Method::OPTIONS {
        return build_cors_response(204, "text/plain", Vec::new());
    }
    if req.method() != Method::GET && req.method() != Method::HEAD {
        return build_cors_response(405, "text/plain", Vec::new());
    }
    let Some(rel) = sanitize_model_rel_path(req.uri().path()) else {
        return build_cors_response(400, "text/plain", Vec::new());
    };
    let full = whisper_store_root(app_dir).join(rel);
    let Ok(meta) = fs::metadata(&full) else {
        return build_cors_response(404, "text/plain", Vec::new());
    };
    if !meta.is_file() {
        return build_cors_response(404, "text/plain", Vec::new());
    }
    let ct = if full.extension().and_then(|e| e.to_str()) == Some("json") {
        "application/json"
    } else {
        "application/octet-stream"
    };
    if req.method() == Method::HEAD {
        return Response::builder()
            .status(200)
            .header("Access-Control-Allow-Origin", "*")
            .header("Content-Type", ct)
            .header("Content-Length", meta.len().to_string())
            .body(Vec::new())
            .unwrap_or_else(|_| Response::new(Vec::new()));
    }
    match fs::read(&full) {
        Ok(bytes) => Response::builder()
            .status(200)
            .header("Access-Control-Allow-Origin", "*")
            .header("Content-Type", ct)
            .header("Content-Length", bytes.len().to_string())
            .header("Cache-Control", "no-store")
            .body(bytes)
            .unwrap_or_else(|_| Response::new(Vec::new())),
        Err(_) => build_cors_response(500, "text/plain", Vec::new()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_path_traversal_and_accepts_model_paths() {
        assert!(sanitize_model_rel_path("/../secrets.json").is_none());
        assert!(sanitize_model_rel_path("/onnx-community\\whisper-base\\config.json").is_none());
        assert!(sanitize_model_rel_path("/").is_none());
        let ok = sanitize_model_rel_path("/onnx-community/moonshine-base-ONNX/onnx/encoder_model_quantized.onnx");
        assert!(ok.is_some());
    }
}
