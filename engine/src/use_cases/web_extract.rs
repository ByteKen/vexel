use serde::Serialize;
use super::web_guard::{host_label, percent_decode};

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WebSearchHit {
    pub title: String,
    pub url: String,
    pub source: String,
    pub published_at: String,
    pub snippet: String,
}

/// Unwraps Bing News RSS redirect links (`apiclick.aspx?...&url=https%3A%2F%2F...`) to direct publisher URLs.
pub fn unwrap_search_redirect_url(raw: &str) -> String {
    let clean = decode_entities(raw).trim().to_string();
    let lower = clean.to_ascii_lowercase();
    if lower.contains("bing.com/news/apiclick") || lower.contains("bing.com/ck/a") {
        if let Some(q) = clean.split_once('?').map(|(_, q)| q) {
            for pair in q.split('&') {
                if let Some((k, v)) = pair.split_once('=') {
                    if k.eq_ignore_ascii_case("url") {
                        let decoded = percent_decode(v);
                        if decoded.starts_with("https://") || decoded.starts_with("http://") {
                            return decoded;
                        }
                    }
                }
            }
        }
    }
    clean
}

pub fn parse_rss_items(xml: &str, default_source: &str, max_items: usize) -> Vec<WebSearchHit> {
    let mut hits = Vec::new();
    let mut rest = xml;
    while hits.len() < max_items {
        let Some(start) = rest.find("<item>").or_else(|| rest.find("<item ")) else { break; };
        let after = &rest[start + 6..];
        let Some(end) = after.find("</item>") else { break; };
        let block = &after[..end];
        rest = &after[end + 7..];

        let title = strip_tags(&extract_tag(block, "title").unwrap_or_default());
        let link = unwrap_search_redirect_url(&extract_tag(block, "link").unwrap_or_default());
        if title.is_empty() || link.is_empty() {
            continue;
        }
        let source = extract_tag(block, "News:Source")
            .or_else(|| extract_tag(block, "source"))
            .map(|s| strip_tags(&s))
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| host_label(&link).unwrap_or_else(|| default_source.into()));
        let published_at = extract_tag(block, "pubDate").map(|s| strip_tags(&s)).unwrap_or_default();
        let snippet_raw = extract_tag(block, "description").map(|s| strip_tags(&s)).unwrap_or_default();
        let snippet: String = snippet_raw.chars().take(260).collect();
        hits.push(WebSearchHit { title, url: link, source, published_at, snippet });
    }
    hits
}

/// Ranks search results so open, authoritative primary/financial sources sort ahead of
/// generic broker blogs or hard-paywalled domains.
pub fn rank_search_hits(hits: &mut [WebSearchHit]) {
    hits.sort_by_key(|h| source_priority(&h.url));
}

fn source_priority(url: &str) -> u8 {
    let host = host_label(url).unwrap_or_default().to_ascii_lowercase();
    const PRIMARY: &[&str] = &[
        "federalreserve.gov", "bls.gov", "bea.gov", "treasury.gov", "sec.gov", "ecb.europa.eu",
        "bankofengland.co.uk", "boj.or.jp", "imf.org", "bis.org", "wikipedia.org",
    ];
    if PRIMARY.iter().any(|d| host == *d || host.ends_with(&format!(".{d}"))) {
        return 0;
    }
    const OPEN_FINANCE: &[&str] = &[
        "cnbc.com", "apnews.com", "marketwatch.com", "fxstreet.com", "moneycontrol.com",
        "investinglive.com", "forexlive.com", "finance.yahoo.com", "kitco.com", "tradingeconomics.com",
    ];
    if OPEN_FINANCE.iter().any(|d| host == *d || host.ends_with(&format!(".{d}"))) {
        return 1;
    }
    const DEPRIORITIZED: &[&str] = &[
        "wsj.com", "ft.com", "barrons.com", "bloomberg.com", "seekingalpha.com",
        "news.google.com", "admiralmarkets.com", "stocktitan.net",
    ];
    if DEPRIORITIZED.iter().any(|d| host == *d || host.ends_with(&format!(".{d}"))) {
        return 3;
    }
    2
}

pub fn extract_webpage_text(html: &str, max_chars: usize) -> (Option<String>, String) {
    let title = extract_tag(html, "title").map(|t| strip_tags(&t)).filter(|t| !t.is_empty());
    let focused = extract_tag(html, "article")
        .or_else(|| extract_tag(html, "main"))
        .filter(|s| s.len() >= 400);
    let source = focused.as_deref().unwrap_or(html);
    let cleaned = strip_ignored_blocks(source);
    let text = html_to_lines(&cleaned);
    let truncated: String = text.chars().take(max_chars).collect();
    (title, truncated)
}

fn extract_tag(src: &str, tag: &str) -> Option<String> {
    let lower = src.to_ascii_lowercase();
    let open = format!("<{}", tag.to_ascii_lowercase());
    let close = format!("</{}>", tag.to_ascii_lowercase());
    let mut pos = 0;
    while let Some(rel) = lower[pos..].find(&open) {
        let idx = pos + rel;
        let next_ch = lower.as_bytes().get(idx + open.len()).copied();
        if matches!(next_ch, Some(b'>' | b' ' | b'\t' | b'\r' | b'\n')) {
            let gt = lower[idx..].find('>')? + idx;
            let end = lower[gt + 1..].find(&close)? + gt + 1;
            let raw = src[gt + 1..end].trim();
            let unwrapped = raw.strip_prefix("<![CDATA[").and_then(|s| s.strip_suffix("]]>")).unwrap_or(raw);
            return Some(unwrapped.to_string());
        }
        pos = idx + open.len();
    }
    None
}

fn strip_ignored_blocks(html: &str) -> String {
    let mut current = html.to_string();
    for tag in ["script", "style", "noscript", "svg", "iframe", "nav", "footer", "aside"] {
        let open = format!("<{tag}");
        let close = format!("</{tag}>");
        loop {
            let lower = current.to_ascii_lowercase();
            let Some(start) = lower.find(&open) else { break; };
            let end = lower[start..].find(&close).map(|e| start + e + close.len()).unwrap_or(current.len());
            current.replace_range(start..end, " ");
        }
    }
    current
}

fn html_to_lines(html: &str) -> String {
    let mut raw = String::with_capacity(html.len() / 2);
    let mut in_tag = false;
    let mut tag_buf = String::new();
    for ch in html.chars() {
        if ch == '<' {
            in_tag = true;
            tag_buf.clear();
        } else if ch == '>' && in_tag {
            in_tag = false;
            let t = tag_buf.trim().to_ascii_lowercase();
            let name = t.trim_start_matches('/').split_whitespace().next().unwrap_or("");
            if matches!(name, "p" | "div" | "br" | "li" | "tr" | "h1" | "h2" | "h3" | "h4" | "section" | "article") {
                raw.push('\n');
            }
        } else if in_tag {
            if tag_buf.len() < 32 { tag_buf.push(ch); }
        } else {
            raw.push(ch);
        }
    }
    decode_entities(&raw)
        .lines()
        .map(|l| l.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

fn strip_tags(s: &str) -> String {
    let pre = if s.contains("&lt;") { decode_entities(s) } else { s.to_string() };
    html_to_lines(&pre).replace('\n', " ").split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn decode_entities(s: &str) -> String {
    let base = s
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .replace("&mdash;", "—")
        .replace("&ndash;", "–");
    let mut out = String::with_capacity(base.len());
    let mut chars = base.as_str();
    while let Some(idx) = chars.find("&#") {
        out.push_str(&chars[..idx]);
        let after = &chars[idx + 2..];
        if let Some(semi) = after.find(';').filter(|&n| n <= 8) {
            let code = &after[..semi];
            let parsed = if let Some(hex) = code.strip_prefix('x').or_else(|| code.strip_prefix('X')) {
                u32::from_str_radix(hex, 16).ok()
            } else {
                code.parse::<u32>().ok()
            };
            if let Some(ch) = parsed.and_then(char::from_u32) {
                out.push(ch);
                chars = &after[semi + 1..];
                continue;
            }
        }
        out.push_str("&#");
        chars = after;
    }
    out.push_str(chars);
    out
}
