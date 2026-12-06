use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

const MAX_HEADER_BYTES: usize = 65_536;
const MAX_BODY_BYTES: usize = 262_144;

pub struct ParsedHttpRequest {
    pub method: String,
    pub path: String,
    pub query: String,
    pub accept: String,
    pub body: String,
}

fn header_value<'a>(head: &'a str, name: &str) -> Option<&'a str> {
    head.lines().skip(1).find_map(|line| {
        let (k, v) = line.split_once(':')?;
        k.trim().eq_ignore_ascii_case(name).then(|| v.trim())
    })
}

/// Decodes an HTTP/1.1 `Transfer-Encoding: chunked` payload into raw bytes.
pub fn decode_chunked_body(raw: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let mut pos = 0;
    loop {
        let rel_end = raw.get(pos..)?.windows(2).position(|w| w == b"\r\n")?;
        let size_line = std::str::from_utf8(&raw[pos..pos + rel_end]).ok()?;
        let hex = size_line.split(';').next()?.trim();
        let chunk_len = usize::from_str_radix(hex, 16).ok()?;
        pos += rel_end + 2;
        if chunk_len == 0 {
            return Some(out);
        }
        if out.len().saturating_add(chunk_len) > MAX_BODY_BYTES {
            return None;
        }
        let end = pos.checked_add(chunk_len)?;
        if raw.len() < end + 2 {
            return None;
        }
        out.extend_from_slice(&raw[pos..end]);
        pos = end + 2;
    }
}

pub async fn read_http_request<S: AsyncRead + Unpin>(stream: &mut S) -> Option<ParsedHttpRequest> {
    let mut buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 2048];
    let header_end = loop {
        let n = stream.read(&mut tmp).await.ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break pos;
        }
        if buf.len() > MAX_HEADER_BYTES {
            return None;
        }
    };

    let head = String::from_utf8_lossy(&buf[..header_end]).into_owned();
    let mut parts = head.lines().next().unwrap_or("").split_whitespace();
    let method = parts.next().unwrap_or("").to_ascii_uppercase();
    let target = parts.next().unwrap_or("/");
    let (raw_path, raw_query) = target.split_once('?').unwrap_or((target, ""));
    let path = raw_path.to_string();
    let query = raw_query.to_string();
    let accept = header_value(&head, "accept").unwrap_or("").to_ascii_lowercase();
    let is_chunked = header_value(&head, "transfer-encoding")
        .map(|v| v.to_ascii_lowercase().contains("chunked"))
        .unwrap_or(false);

    let mut body_bytes = buf[header_end + 4..].to_vec();
    let body = if is_chunked {
        loop {
            if let Some(decoded) = decode_chunked_body(&body_bytes) {
                break String::from_utf8_lossy(&decoded).into_owned();
            }
            if body_bytes.len() > MAX_BODY_BYTES {
                return None;
            }
            match stream.read(&mut tmp).await {
                Ok(0) | Err(_) => break String::new(),
                Ok(n) => body_bytes.extend_from_slice(&tmp[..n]),
            }
        }
    } else {
        let content_len = header_value(&head, "content-length")
            .and_then(|v| v.parse::<usize>().ok())
            .unwrap_or(0)
            .min(MAX_BODY_BYTES);
        while body_bytes.len() < content_len {
            match stream.read(&mut tmp).await {
                Ok(0) | Err(_) => break,
                Ok(n) => body_bytes.extend_from_slice(&tmp[..n]),
            }
        }
        String::from_utf8_lossy(&body_bytes[..body_bytes.len().min(content_len)]).into_owned()
    };

    Some(ParsedHttpRequest { method, path, query, accept, body })
}

pub async fn write_http<S: AsyncWrite + Unpin>(
    stream: &mut S,
    status: &str,
    content_type: &str,
    extra_headers: &str,
    body: &str,
) {
    let resp = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: {content_type}\r\n\
         Cache-Control: no-store\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Headers: content-type, accept, authorization, mcp-session-id, mcp-protocol-version\r\n\
         Access-Control-Expose-Headers: mcp-session-id, mcp-protocol-version\r\n\
         Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\n\
         {extra_headers}\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n\
         {body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes()).await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_http_chunked_json_rpc_body() {
        let part1 = b"{\"jsonrpc\":\"2.0\",";
        let part2 = b"\"id\":1,\"method\":\"ping\"}";
        let mut wire = Vec::new();
        wire.extend_from_slice(format!("{:x}\r\n", part1.len()).as_bytes());
        wire.extend_from_slice(part1);
        wire.extend_from_slice(b"\r\n");
        wire.extend_from_slice(format!("{:x}\r\n", part2.len()).as_bytes());
        wire.extend_from_slice(part2);
        wire.extend_from_slice(b"\r\n0\r\n\r\n");

        let decoded = decode_chunked_body(&wire).expect("valid chunked stream");
        assert_eq!(String::from_utf8(decoded).unwrap(), "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}");
        assert!(decode_chunked_body(&wire[..10]).is_none());
    }
}
