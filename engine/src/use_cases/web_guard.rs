use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedHttpsUrl {
    pub normalized: String,
    pub host: String,
    pub port: u16,
}

/// Validates that a URL is strictly public `https://` (no credentials, control chars, localhost, or private IP literals).
pub fn validate_public_https_url(raw: &str) -> Result<ParsedHttpsUrl, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 || trimmed.chars().any(char::is_control) {
        return Err("Invalid URL.".into());
    }
    let rest = trimmed
        .strip_prefix("https://")
        .ok_or_else(|| "Only public https:// URLs are allowed.".to_string())?;
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() || authority.contains('@') {
        return Err("URL authority is invalid or contains credentials.".into());
    }
    let (host, port) = split_host_port(authority)?;
    let lower = host.to_ascii_lowercase();
    let is_local = lower == "localhost"
        || lower.ends_with(".localhost")
        || lower.ends_with(".local")
        || lower.ends_with(".internal")
        || lower.ends_with(".lan")
        || lower.ends_with(".home")
        || (!lower.contains('.') && lower.parse::<IpAddr>().is_err());
    if is_local {
        return Err("Local or internal hostnames are blocked.".into());
    }
    if let Ok(ip) = lower.parse::<IpAddr>() {
        if !is_public_ip(ip) {
            return Err("Private or loopback IP addresses are blocked.".into());
        }
    }
    Ok(ParsedHttpsUrl { normalized: trimmed.to_string(), host: lower, port })
}

fn split_host_port(authority: &str) -> Result<(String, u16), String> {
    if let Some(after_open) = authority.strip_prefix('[') {
        let end = after_open.find(']').ok_or_else(|| "Malformed IPv6 host.".to_string())?;
        let tail = &after_open[end + 1..];
        let port = if tail.is_empty() {
            443
        } else if let Some(p) = tail.strip_prefix(':') {
            p.parse::<u16>().map_err(|_| "Invalid URL port.".to_string())?
        } else {
            return Err("Invalid IPv6 authority.".into());
        };
        return Ok((after_open[..end].to_string(), port));
    }
    if let Some((h, p)) = authority.rsplit_once(':') {
        let port = p.parse::<u16>().map_err(|_| "Invalid URL port.".to_string())?;
        if h.is_empty() {
            return Err("Empty host.".into());
        }
        return Ok((h.to_string(), port));
    }
    Ok((authority.to_string(), 443))
}

pub fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_public_v4(v4),
        IpAddr::V6(v6) => is_public_v6(v6),
    }
}

fn is_public_v4(v4: Ipv4Addr) -> bool {
    let [a, b, _, _] = v4.octets();
    let cgnat = a == 100 && (64..=127).contains(&b);
    let benchmark = a == 198 && (b == 18 || b == 19);
    !(v4.is_private()
        || v4.is_loopback()
        || v4.is_link_local()
        || v4.is_broadcast()
        || v4.is_multicast()
        || v4.is_unspecified()
        || v4.is_documentation()
        || cgnat
        || benchmark
        || a == 0)
}

fn is_public_v6(v6: Ipv6Addr) -> bool {
    if let Some(v4) = v6.to_ipv4_mapped() {
        return is_public_v4(v4);
    }
    let seg0 = v6.segments()[0];
    let ula = (seg0 & 0xfe00) == 0xfc00;
    let link_local = (seg0 & 0xffc0) == 0xfe80;
    !(v6.is_loopback() || v6.is_unspecified() || v6.is_multicast() || ula || link_local)
}

pub fn url_encode_query(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len() * 2);
    for b in raw.trim().bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

pub fn percent_decode(raw: &str) -> String {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(val) = u8::from_str_radix(&raw[i + 1..i + 3], 16) {
                out.push(val);
                i += 3;
                continue;
            }
        }
        out.push(if bytes[i] == b'+' { b' ' } else { bytes[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn host_label(url: &str) -> Option<String> {
    let after = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://"))?;
    let host = after.split(['/', '?', '#', ':']).next()?.trim();
    if host.is_empty() { None } else { Some(host.trim_start_matches("www.").to_string()) }
}

pub fn resolve_redirect_url(base_url: &str, location: &str) -> Result<String, String> {
    let loc = location.trim();
    if loc.starts_with("https://") {
        return Ok(loc.to_string());
    }
    if loc.starts_with("http://") {
        return Err("Redirected to non-HTTPS URL (blocked).".into());
    }
    let after = base_url.strip_prefix("https://").ok_or_else(|| "Invalid base URL.".to_string())?;
    let origin = after.split('/').next().unwrap_or("");
    if loc.starts_with("//") {
        return Ok(format!("https:{loc}"));
    }
    if loc.starts_with('/') {
        return Ok(format!("https://{origin}{loc}"));
    }
    Ok(format!("https://{origin}/{loc}"))
}
