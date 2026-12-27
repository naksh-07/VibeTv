use axum::{
    body::{Body, Bytes},
    extract::{DefaultBodyLimit, Path as AxumPath, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Router,
};
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use reqwest::Client;
use serde::Deserialize;
use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncSeekExt};
use tokio::net::TcpListener;
use tokio::process::Command;
use tokio::sync::{watch, Semaphore};
use tokio_util::io::ReaderStream;
use url::Url;

use crate::captions::SharedCaptionManager;
use crate::store::{is_safe_dvr_file_path, AppStore, USER_AGENT};

const MAX_MANIFEST_BYTES: usize = 4 * 1024 * 1024;

pub struct ProxyHandle {
    pub port: u16,
    pub token: String,
    pub shutdown: watch::Sender<bool>,
}

pub fn proxy_url_for(port: u16, token: &str, raw_url: &str) -> String {
    let encoded = url::form_urlencoded::byte_serialize(raw_url.as_bytes()).collect::<String>();
    format!("http://127.0.0.1:{port}/s/{token}/proxy?url={encoded}")
}

#[derive(Clone)]
pub struct ProxyState {
    pub client: Client,
    pub store: Arc<AppStore>,
    pub captions: SharedCaptionManager,
    pub port: u16,
    pub token: String,
    pub ffmpeg_path: String,
    pub remux_sem: Arc<Semaphore>,
    pub shutdown_tx: watch::Sender<bool>,
}

#[derive(Deserialize)]
pub struct UrlQuery {
    pub url: String,
}

fn is_disallowed_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let o = v4.octets();
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_broadcast()
                || v4.is_multicast()
                || o[0] == 0                                          // 0.0.0.0/8
                || (o[0] == 100 && (64..=127).contains(&o[1]))        // CGNAT 100.64.0.0/10
                || (o[0] == 192 && o[1] == 0 && o[2] == 0)            // 192.0.0.0/24
                || (o[0] == 192 && o[1] == 0 && o[2] == 2)            // TEST-NET-1 192.0.2.0/24
                || (o[0] == 192 && o[1] == 88 && o[2] == 99)          // 6to4 relay 192.88.99.0/24
                || (o[0] == 198 && (18..=19).contains(&o[1]))         // benchmarking 198.18.0.0/15
                || (o[0] == 198 && o[1] == 51 && o[2] == 100)         // TEST-NET-2 198.51.100.0/24
                || (o[0] == 203 && o[1] == 0 && o[2] == 113)          // TEST-NET-3 203.0.113.0/24
                || o[0] >= 240                                        // reserved 240.0.0.0/4
        }
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_disallowed_ip(IpAddr::V4(mapped));
            }
            let seg = v6.segments();
            // NAT64 / DNS64 well-known prefix (64:ff9b::/96, used by Jio & IPv6-only ISPs):
            // validate the embedded IPv4 destination instead of blindly blocking public CDNs!
            if seg[0] == 0x0064
                && seg[1] == 0xff9b
                && seg[2] == 0
                && seg[3] == 0
                && seg[4] == 0
                && seg[5] == 0
            {
                let embedded = std::net::Ipv4Addr::new(
                    (seg[6] >> 8) as u8,
                    (seg[6] & 0xff) as u8,
                    (seg[7] >> 8) as u8,
                    (seg[7] & 0xff) as u8,
                );
                return is_disallowed_ip(IpAddr::V4(embedded));
            }
            // Deprecated IPv4-compatible IPv6 (::/96)
            if seg[0..6] == [0; 6] {
                return true;
            }
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (seg[0] & 0xfe00) == 0xfc00                           // ULA fc00::/7
                || (seg[0] & 0xffc0) == 0xfe80                           // link-local fe80::/10
                || (seg[0] & 0xffc0) == 0xfec0                           // deprecated site-local fec0::/10
                || seg[0] == 0x2002                                      // 6to4 2002::/16
                || (seg[0] == 0x2001 && seg[1] == 0x0000)                // Teredo 2001::/32
                || (seg[0] == 0x2001 && seg[1] == 0x0db8)                // documentation 2001:db8::/32
                || (seg[0] == 0x2001 && seg[1] == 0x0002 && seg[2] == 0) // benchmarking 2001:2::/48
                || (seg[0] == 0x0100 && seg[1] == 0 && seg[2] == 0 && seg[3] == 0) // discard 100::/64
                || (seg[0] == 0x0064 && seg[1] == 0xff9b && seg[2] == 1) // local-use NAT64 64:ff9b:1::/48
        }
    }
}

pub fn is_safe_remote_url(raw: &str) -> bool {
    let Ok(parsed) = Url::parse(raw) else {
        return false;
    };
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return false;
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let h = host.trim_matches(['[', ']']).trim_end_matches('.').to_lowercase();
    if h.is_empty() || h == "localhost" || h.ends_with(".localhost") || h.ends_with(".internal") || h.ends_with(".local") {
        return false;
    }
    if let Ok(ip) = h.parse::<IpAddr>() {
        if is_disallowed_ip(ip) {
            return false;
        }
    }
    true
}

fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn is_allowed_host_header(req_headers: &HeaderMap, port: u16) -> bool {
    let Some(host) = req_headers.get(header::HOST).and_then(|v| v.to_str().ok()) else {
        return true;
    };
    host == format!("127.0.0.1:{port}")
}

fn is_allowed_origin_header(req_headers: &HeaderMap) -> bool {
    let Some(origin_val) = req_headers.get(header::ORIGIN) else {
        // Native <video>/<img>/FFmpeg callers omit Origin; protected by per-session path token + Host check
        return true;
    };
    let Ok(origin) = origin_val.to_str() else {
        return false;
    };
    #[cfg(debug_assertions)]
    if origin == "http://localhost:1420" {
        return true;
    }
    origin == "http://tauri.localhost"
        || origin == "https://tauri.localhost"
        || origin == "tauri://localhost"
}

fn verify_request(req_headers: &HeaderMap, token: &str, state: &ProxyState) -> Result<(), StatusCode> {
    if !constant_time_eq(token, &state.token) {
        return Err(StatusCode::FORBIDDEN);
    }
    if !is_allowed_host_header(req_headers, state.port) {
        return Err(StatusCode::FORBIDDEN);
    }
    if !is_allowed_origin_header(req_headers) {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(())
}

fn cors_headers(req_headers: &HeaderMap) -> HeaderMap {
    let mut h = HeaderMap::new();
    let origin = req_headers
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let is_dev_ok = cfg!(debug_assertions) && origin == "http://localhost:1420";
    // Allow strictly Tauri WebView (and local Vite dev origin in debug builds only)
    let allowed_origin = if origin == "http://tauri.localhost"
        || origin == "https://tauri.localhost"
        || origin == "tauri://localhost"
        || is_dev_ok
    {
        origin
    } else {
        "http://tauri.localhost"
    };
    if let Ok(ov) = HeaderValue::from_str(allowed_origin) {
        h.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, ov);
    }
    h.insert(header::VARY, HeaderValue::from_static("Origin"));
    h.insert(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, POST, HEAD, OPTIONS"),
    );
    h.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("Range, Content-Type, Accept"),
    );
    h.insert(
        header::ACCESS_CONTROL_EXPOSE_HEADERS,
        HeaderValue::from_static("Content-Range, Content-Length, Accept-Ranges"),
    );
    h
}

async fn handle_options(req_headers: HeaderMap) -> Response {
    (StatusCode::NO_CONTENT, cors_headers(&req_headers)).into_response()
}

const DNS_CACHE_TTL: Duration = Duration::from_secs(300);
const DNS_CACHE_MAX_ENTRIES: usize = 256;

fn validate_dns_addrs(addrs: &[SocketAddr]) -> bool {
    !addrs.is_empty() && addrs.iter().all(|a| !is_disallowed_ip(a.ip()))
}

type DnsCacheMap = HashMap<String, (Instant, Vec<SocketAddr>)>;

/// Custom DNS resolver with a 5-minute TTL cache that blocks any hostname resolving
/// to loopback/private/link-local/CGNAT. Disallowed or failed lookups are never cached.
#[derive(Clone, Default)]
struct SafeDnsResolver {
    cache: Arc<Mutex<DnsCacheMap>>,
}

impl SafeDnsResolver {
    fn get_cached(&self, key: &str, now: Instant) -> Option<Vec<SocketAddr>> {
        let mut guard = self.cache.lock().ok()?;
        if let Some((exp, addrs)) = guard.get(key) {
            if now < *exp {
                return Some(addrs.clone());
            }
            guard.remove(key);
        }
        None
    }

    fn insert_cached(&self, key: String, addrs: Vec<SocketAddr>, now: Instant) {
        if !validate_dns_addrs(&addrs) {
            return;
        }
        let Ok(mut guard) = self.cache.lock() else {
            return;
        };
        if guard.len() >= DNS_CACHE_MAX_ENTRIES {
            guard.retain(|_, (exp, _)| now < *exp);
            if guard.len() >= DNS_CACHE_MAX_ENTRIES {
                guard.clear();
            }
        }
        guard.insert(key, (now + DNS_CACHE_TTL, addrs));
    }
}

impl Resolve for SafeDnsResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host = name.as_str().to_string();
        let key = host.to_lowercase();
        let resolver = self.clone();
        Box::pin(async move {
            let now = Instant::now();
            if let Some(cached) = resolver.get_cached(&key, now) {
                return Ok(Box::new(cached.into_iter()) as Addrs);
            }
            let addrs: Vec<SocketAddr> = tokio::net::lookup_host((host.as_str(), 0))
                .await?
                .collect();
            if addrs.is_empty() {
                return Err(Box::new(std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    "DNS lookup returned no addresses",
                )) as Box<dyn std::error::Error + Send + Sync>);
            }
            if !validate_dns_addrs(&addrs) {
                return Err(Box::new(std::io::Error::new(
                    std::io::ErrorKind::PermissionDenied,
                    "Blocked DNS target (private/local IP)",
                )) as Box<dyn std::error::Error + Send + Sync>);
            }
            resolver.insert_cached(key, addrs.clone(), now);
            Ok(Box::new(addrs.into_iter()) as Addrs)
        })
    }
}

fn find_uri_attr(haystack: &str) -> Option<usize> {
    let bytes = haystack.as_bytes();
    if bytes.len() < 5 {
        return None;
    }
    for i in 0..=bytes.len() - 5 {
        // Require attribute boundary before URI=" so MYURI="..." never matches
        if i > 0 && !matches!(bytes[i - 1], b':' | b',' | b' ' | b'\t') {
            continue;
        }
        let w = &bytes[i..i + 5];
        if w[0].eq_ignore_ascii_case(&b'u')
            && w[1].eq_ignore_ascii_case(&b'r')
            && w[2].eq_ignore_ascii_case(&b'i')
            && w[3] == b'='
            && w[4] == b'"'
        {
            return Some(i);
        }
    }
    None
}

async fn read_body_capped(resp: reqwest::Response, max_bytes: usize) -> Result<Vec<u8>, String> {
    if resp.content_length().map(|l| l > max_bytes as u64).unwrap_or(false) {
        return Err("Manifest too large".to_string());
    }
    use futures_util::StreamExt;
    let mut stream = resp.bytes_stream();
    let mut buf = Vec::new();
    while let Some(chunk) = stream.next().await {
        let c = chunk.map_err(|e| e.to_string())?;
        if buf.len().saturating_add(c.len()) > max_bytes {
            return Err("Manifest too large".to_string());
        }
        buf.extend_from_slice(&c);
    }
    Ok(buf)
}

/// Returns `None` if any URI attribute inside the line resolves to a disallowed target,
/// so callers drop the whole tag line instead of emitting self-referential `URI=""`.
fn rewrite_uri_attrs_strict(line: &str, base_url: &Url, wrap: &dyn Fn(&str) -> String) -> Option<String> {
    let mut out = String::with_capacity(line.len() + 64);
    let mut rest = line;
    while let Some(pos) = find_uri_attr(rest) {
        let start = pos + 5;
        out.push_str(&rest[..start]);
        let after = &rest[start..];
        let end = after.find('"')?;
        let orig = &after[..end];
        let resolved = base_url.join(orig).ok()?;
        if !is_safe_remote_url(resolved.as_str()) {
            return None;
        }
        out.push_str(&wrap(resolved.as_str()));
        out.push('"');
        rest = &after[end + 1..];
    }
    out.push_str(rest);
    Some(out)
}

fn rewrite_manifest(manifest: &str, base_url: &Url, proxy_port: u16, token: &str) -> String {
    let wrap = |resolved: &str| -> String { proxy_url_for(proxy_port, token, resolved) };

    let mut out: Vec<String> = Vec::new();
    let mut pending_meta_idx: Option<usize> = None;
    for line in manifest.trim_start_matches('\u{feff}').lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            out.push(String::new());
            continue;
        }
        if trimmed.starts_with('#') {
            if trimmed.starts_with("#EXTINF:") || trimmed.starts_with("#EXT-X-STREAM-INF:") {
                pending_meta_idx = Some(out.len());
                out.push(line.to_string());
            } else if find_uri_attr(trimmed).is_some() {
                if let Some(rewritten) = rewrite_uri_attrs_strict(line, base_url, &wrap) {
                    out.push(rewritten);
                }
                // Disallowed URI tag is dropped completely (never emits empty URI="")
            } else {
                out.push(line.to_string());
            }
            continue;
        }
        if let Ok(resolved) = base_url.join(trimmed) {
            if is_safe_remote_url(resolved.as_str()) {
                pending_meta_idx = None;
                out.push(wrap(resolved.as_str()));
                continue;
            }
        }
        // Truncate back to preceding #EXTINF / #EXT-X-STREAM-INF even across intermediate tags
        if let Some(idx) = pending_meta_idx.take() {
            out.truncate(idx);
        }
    }
    out.join("\n")
}

fn allowlisted_content_type(raw_ct: &str) -> &str {
    let base = raw_ct.split(';').next().unwrap_or("").trim();
    if base.starts_with("video/")
        || base.starts_with("audio/")
        || matches!(
            base,
            "image/png"
                | "image/jpeg"
                | "image/webp"
                | "image/gif"
                | "application/vnd.apple.mpegurl"
                | "application/x-mpegurl"
                | "application/json"
                | "text/plain"
                | "text/vtt"
        )
    {
        raw_ct
    } else {
        "application/octet-stream"
    }
}

async fn handle_proxy(
    State(state): State<ProxyState>,
    AxumPath(token): AxumPath<String>,
    req_headers: HeaderMap,
    Query(q): Query<UrlQuery>,
) -> Response {
    let ch = cors_headers(&req_headers);
    if let Err(code) = verify_request(&req_headers, &token, &state) {
        return (code, ch, "Forbidden").into_response();
    }
    if !is_safe_remote_url(&q.url) {
        return (StatusCode::BAD_REQUEST, ch, "Blocked or invalid URL").into_response();
    }

    let req_is_m3u8 = Url::parse(&q.url)
        .map(|u| u.path().to_lowercase().ends_with(".m3u8"))
        .unwrap_or(false);
    let mut req = state.client.get(&q.url).header(header::USER_AGENT, USER_AGENT);
    if !req_is_m3u8 {
        if let Some(range) = req_headers.get(header::RANGE) {
            req = req.header(header::RANGE, range);
        }
    }
    let mut resp = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            eprintln!("VibeTV proxy upstream error: {e}");
            return (StatusCode::BAD_GATEWAY, ch, "Upstream fetch failed").into_response();
        }
    };

    let mut status = resp.status();
    let mut final_url = resp.url().clone();
    if !is_safe_remote_url(final_url.as_str()) {
        return (StatusCode::FORBIDDEN, ch, "Redirect blocked").into_response();
    }

    let mut content_type = resp
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    let mut path_is_m3u8 = final_url.path().to_lowercase().ends_with(".m3u8")
        || Url::parse(&q.url)
            .map(|u| u.path().to_lowercase().ends_with(".m3u8"))
            .unwrap_or(false);
    let mut is_manifest = content_type.contains("mpegurl") || path_is_m3u8;

    // If a redirect (e.g. jmp2.uk) landed on an HLS manifest after forwarding Range, refetch cleanly without Range
    if is_manifest && status == StatusCode::PARTIAL_CONTENT {
        match state.client.get(&q.url).header(header::USER_AGENT, USER_AGENT).send().await {
            Ok(r) => {
                resp = r;
                status = resp.status();
                final_url = resp.url().clone();
                if !is_safe_remote_url(final_url.as_str()) {
                    return (StatusCode::FORBIDDEN, ch, "Redirect blocked").into_response();
                }
                content_type = resp
                    .headers()
                    .get(header::CONTENT_TYPE)
                    .and_then(|v| v.to_str().ok())
                    .unwrap_or("")
                    .to_lowercase();
                path_is_m3u8 = final_url.path().to_lowercase().ends_with(".m3u8");
                is_manifest = content_type.contains("mpegurl") || path_is_m3u8;
            }
            Err(e) => {
                eprintln!("VibeTV proxy manifest refetch error: {e}");
                return (StatusCode::BAD_GATEWAY, ch, "Upstream fetch failed").into_response();
            }
        }
    }

    if is_manifest && status.is_success() {
        match read_body_capped(resp, MAX_MANIFEST_BYTES).await {
            Ok(raw_bytes) => {
                let body_text = String::from_utf8_lossy(&raw_bytes).into_owned();
                let cleaned = body_text.trim_start_matches('\u{feff}');
                let mut headers = ch;
                headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
                if cleaned.trim_start().starts_with("#EXTM3U") {
                    let rewritten = rewrite_manifest(cleaned, &final_url, state.port, &state.token);
                    headers.insert(
                        header::CONTENT_TYPE,
                        HeaderValue::from_static("application/vnd.apple.mpegurl; charset=utf-8"),
                    );
                    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
                    return (StatusCode::OK, headers, rewritten).into_response();
                }
                headers.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("sandbox"));
                headers.insert(
                    header::CONTENT_TYPE,
                    HeaderValue::from_static("text/plain; charset=utf-8"),
                );
                return (status, headers, cleaned.to_string()).into_response();
            }
            Err(e) if e.contains("too large") => {
                return (StatusCode::PAYLOAD_TOO_LARGE, ch, "Manifest too large").into_response();
            }
            Err(e) => return (StatusCode::BAD_GATEWAY, ch, e).into_response(),
        }
    }

    let mut headers = ch;
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    headers.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("sandbox"));
    let safe_ct = allowlisted_content_type(&content_type);
    if let Ok(hv) = HeaderValue::from_str(safe_ct) {
        headers.insert(header::CONTENT_TYPE, hv);
    }
    for hname in [header::CONTENT_RANGE, header::CONTENT_LENGTH, header::ACCEPT_RANGES] {
        if let Some(val) = resp.headers().get(&hname) {
            headers.insert(hname, val.clone());
        }
    }
    let stream = resp.bytes_stream();
    (status, headers, Body::from_stream(stream)).into_response()
}

/// Resolves a fast HD video sub-playlist + preferred audio track (Hindi > English > DEFAULT=YES)
/// so FFmpeg skips probing 4K master variants before emitting the first fMP4 frame.
/// Prefers 720p when available for instant startup, falling back to the lowest <=1080p variant (e.g. #506).
fn select_fast_remux_video(candidates: &[(u32, u64, String)]) -> Option<String> {
    if candidates.is_empty() {
        return None;
    }
    // Tier 1: sharpest variant in the fast 540p..=720p sweet spot (lowest bandwidth on tie)
    let fast_hd = candidates
        .iter()
        .filter(|(h, _, _)| (540..=720).contains(h))
        .max_by(|a, b| a.0.cmp(&b.0).then_with(|| b.1.cmp(&a.1)));
    if let Some((_, _, url)) = fast_hd {
        return Some(url.clone());
    }
    // Tier 2: lowest-bandwidth <=1080p variant (handles 1080p-only feeds like #506 cleanly)
    let hd = candidates
        .iter()
        .filter(|(h, _, _)| *h <= 1080)
        .min_by(|a, b| a.1.cmp(&b.1).then_with(|| a.0.cmp(&b.0)));
    if let Some((_, _, url)) = hd {
        return Some(url.clone());
    }
    // Tier 3: smallest available variant
    candidates
        .iter()
        .min_by(|a, b| a.1.cmp(&b.1).then_with(|| a.0.cmp(&b.0)))
        .map(|(_, _, u)| u.clone())
}

fn extract_quoted_attr(line: &str, key: &str) -> Option<String> {
    let bytes = line.as_bytes();
    let klen = key.len();
    if klen == 0 || bytes.len() < klen {
        return None;
    }
    for i in 0..=bytes.len() - klen {
        // Require attribute boundary so SUB-AUDIO=" or MYGROUP-ID=" never matches
        if i > 0 && !matches!(bytes[i - 1], b':' | b',' | b' ' | b'\t') {
            continue;
        }
        if bytes[i..i + klen].eq_ignore_ascii_case(key.as_bytes()) {
            let rest = &line[i + klen..];
            let end = rest.find('"')?;
            return Some(rest[..end].to_string());
        }
    }
    None
}

/// Fail-closed manifest resolver: rejects DNS-blocked hosts, unsafe redirects, and non-2xx responses
/// so FFmpeg NEVER bypasses SafeDnsResolver or redirect_policy!
/// Also checks content-type/extension before reading up to 4MB and matches the selected variant's AUDIO group ID.
async fn resolve_remux_inputs(client: &Client, master_url: &str) -> Result<(String, Option<String>), String> {
    let resp = client
        .get(master_url)
        .header(header::USER_AGENT, USER_AGENT)
        .send()
        .await
        .map_err(|_| "Stream blocked or unreachable".to_string())?;
    let final_base = resp.url().clone();
    if !resp.status().is_success() || !is_safe_remote_url(final_base.as_str()) {
        return Err("Upstream rejected or redirect blocked".to_string());
    }
    let ct = resp
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();
    let is_m3u8 = ct.contains("mpegurl")
        || final_base.path().to_lowercase().ends_with(".m3u8")
        || Url::parse(master_url)
            .map(|u| u.path().to_lowercase().ends_with(".m3u8"))
            .unwrap_or(false);
    if !is_m3u8 {
        return Ok((final_base.to_string(), None));
    }
    let raw_bytes = read_body_capped(resp, MAX_MANIFEST_BYTES).await?;
    let body_raw = String::from_utf8_lossy(&raw_bytes);
    let body = body_raw.trim_start_matches('\u{feff}');
    if !body.contains("#EXT-X-STREAM-INF") {
        return Ok((final_base.to_string(), None));
    }
    let lines: Vec<&str> = body.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let mut audio_candidates: Vec<(String, i32, String)> = Vec::new();
    let mut video_candidates: Vec<(u32, u64, String, Option<String>)> = Vec::new();

    for (i, line) in lines.iter().enumerate() {
        if line.starts_with("#EXT-X-MEDIA:") && line.contains("TYPE=AUDIO") {
            let group_id = extract_quoted_attr(line, "GROUP-ID=\"").unwrap_or_default();
            if let Some(pos) = find_uri_attr(line) {
                let s = pos + 5;
                if let Some(rel_e) = line[s..].find('"') {
                    if let Ok(resolved) = final_base.join(&line[s..s + rel_e]) {
                        if is_safe_remote_url(resolved.as_str()) {
                            let low = line.to_lowercase();
                            let score = if low.contains("language=\"hin\"") || low.contains("language=\"hi\"") {
                                30
                            } else if low.contains("language=\"eng\"") || low.contains("language=\"en\"") {
                                20
                            } else {
                                0
                            } + if low.contains("default=yes") { 10 } else { 0 };
                            audio_candidates.push((group_id, score, resolved.to_string()));
                        }
                    }
                }
            }
        }
        if line.starts_with("#EXT-X-STREAM-INF") && i + 1 < lines.len() && !lines[i + 1].starts_with('#') {
            let height = line
                .find("RESOLUTION=")
                .and_then(|p| line[p + 11..].split(',').next())
                .and_then(|r| r.split('x').nth(1))
                .and_then(|h| h.parse::<u32>().ok())
                .unwrap_or(720);
            let bandwidth = line
                .find("AVERAGE-BANDWIDTH=")
                .map(|p| &line[p + 18..])
                .or_else(|| line.find("BANDWIDTH=").map(|p| &line[p + 10..]))
                .and_then(|s| s.split(',').next())
                .and_then(|b| b.parse::<u64>().ok())
                .unwrap_or(u64::MAX);
            let audio_group = extract_quoted_attr(line, "AUDIO=\"");
            if let Ok(resolved) = final_base.join(lines[i + 1]) {
                if is_safe_remote_url(resolved.as_str()) {
                    video_candidates.push((height, bandwidth, resolved.to_string(), audio_group));
                }
            }
        }
    }

    let simple_candidates: Vec<(u32, u64, String)> = video_candidates
        .iter()
        .map(|(h, bw, u, _)| (*h, *bw, u.clone()))
        .collect();
    let video_out = select_fast_remux_video(&simple_candidates)
        .unwrap_or_else(|| final_base.to_string());
    let chosen_group = video_candidates
        .iter()
        .find(|(_, _, u, _)| u == &video_out)
        .and_then(|(_, _, _, g)| g.as_deref());

    let best_audio = audio_candidates
        .iter()
        .filter(|(gid, _, _)| match chosen_group {
            Some(cg) if !cg.is_empty() => gid == cg,
            _ => true,
        })
        .max_by_key(|(_, score, _)| *score)
        .or_else(|| audio_candidates.iter().max_by_key(|(_, score, _)| *score))
        .map(|(_, _, u)| u.clone());

    Ok((video_out, best_audio))
}

/// On-demand FFmpeg H.264/AAC fragmented-MP4 remux fallback (concurrency-capped to 3).
/// Routes FFmpeg inputs through the token-protected local /proxy so SafeDnsResolver & redirect policy apply to every hop!
async fn handle_remux(
    State(state): State<ProxyState>,
    AxumPath(token): AxumPath<String>,
    req_headers: HeaderMap,
    Query(q): Query<UrlQuery>,
) -> Response {
    let ch = cors_headers(&req_headers);
    if let Err(code) = verify_request(&req_headers, &token, &state) {
        return (code, ch, "Forbidden").into_response();
    }
    if !is_safe_remote_url(&q.url) {
        return (StatusCode::BAD_REQUEST, ch, "Invalid stream URL").into_response();
    }

    let permit = match state.remux_sem.clone().try_acquire_owned() {
        Ok(p) => p,
        Err(_) => {
            return (StatusCode::TOO_MANY_REQUESTS, ch, "Remux busy — retry shortly").into_response();
        }
    };

    let (video_url, audio_url) = match resolve_remux_inputs(&state.client, &q.url).await {
        Ok(pair) => pair,
        Err(msg) => return (StatusCode::BAD_GATEWAY, ch, msg).into_response(),
    };
    if !is_safe_remote_url(&video_url) {
        return (StatusCode::BAD_REQUEST, ch, "Resolved stream URL blocked").into_response();
    }
    if let Some(au) = &audio_url {
        if !is_safe_remote_url(au) {
            return (StatusCode::BAD_REQUEST, ch, "Resolved audio URL blocked").into_response();
        }
    }
    let proxied_video = proxy_url_for(state.port, &state.token, &video_url);
    let proxied_audio = audio_url
        .as_deref()
        .map(|au| proxy_url_for(state.port, &state.token, au));

    let mut args = vec![
        "-hide_banner".to_string(),
        "-loglevel".to_string(),
        "error".to_string(),
        "-user_agent".to_string(),
        USER_AGENT.to_string(),
        "-reconnect".to_string(),
        "1".to_string(),
        "-reconnect_streamed".to_string(),
        "1".to_string(),
        "-reconnect_delay_max".to_string(),
        "4".to_string(),
        "-protocol_whitelist".to_string(),
        "http,https,tcp,tls,crypto".to_string(),
        "-live_start_index".to_string(),
        "-1".to_string(),
        "-analyzeduration".to_string(),
        "1000000".to_string(),
        "-i".to_string(),
        proxied_video,
    ];
    if let Some(au) = &proxied_audio {
        args.extend([
            "-user_agent".to_string(),
            USER_AGENT.to_string(),
            "-reconnect".to_string(),
            "1".to_string(),
            "-reconnect_streamed".to_string(),
            "1".to_string(),
            "-reconnect_delay_max".to_string(),
            "4".to_string(),
            "-protocol_whitelist".to_string(),
            "http,https,tcp,tls,crypto".to_string(),
            "-live_start_index".to_string(),
            "-1".to_string(),
            "-analyzeduration".to_string(),
            "1000000".to_string(),
            "-i".to_string(),
            au.clone(),
            "-map".to_string(),
            "0:v:0".to_string(),
            "-map".to_string(),
            "1:a:0".to_string(),
        ]);
    } else {
        args.extend([
            "-map".to_string(),
            "0:v:0".to_string(),
            "-map".to_string(),
            "0:a:0?".to_string(),
        ]);
    }
    args.extend([
        "-c:v".to_string(),
        "libx264".to_string(),
        "-preset".to_string(),
        "ultrafast".to_string(),
        "-tune".to_string(),
        "zerolatency".to_string(),
        "-pix_fmt".to_string(),
        "yuv420p".to_string(),
        "-g".to_string(),
        "30".to_string(),
        "-c:a".to_string(),
        "aac".to_string(),
        "-b:a".to_string(),
        "128k".to_string(),
        "-movflags".to_string(),
        "frag_keyframe+empty_moov+default_base_moof".to_string(),
        "-flush_packets".to_string(),
        "1".to_string(),
        "-f".to_string(),
        "mp4".to_string(),
        "pipe:1".to_string(),
    ]);

    let mut cmd = Command::new(&state.ffmpeg_path);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000);
    let mut child = match cmd
        .args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
    {
        Ok(c) => c,
        Err(e) => {
            return (StatusCode::INTERNAL_SERVER_ERROR, ch, format!("FFmpeg spawn failed: {e}")).into_response();
        }
    };

    let stdout = match child.stdout.take() {
        Some(s) => s,
        None => return (StatusCode::INTERNAL_SERVER_ERROR, ch, "No FFmpeg stdout").into_response(),
    };

    // Guard ensures semaphore permit is only released AFTER FFmpeg is killed & reaped (even on client disconnect or app quit!)
    struct RemuxGuard {
        child: Option<tokio::process::Child>,
        permit: Option<tokio::sync::OwnedSemaphorePermit>,
    }
    impl Drop for RemuxGuard {
        fn drop(&mut self) {
            if let (Some(mut child), Some(permit)) = (self.child.take(), self.permit.take()) {
                if let Ok(handle) = tokio::runtime::Handle::try_current() {
                    handle.spawn(async move {
                        let _ = child.kill().await;
                        let _ = child.wait().await;
                        drop(permit);
                    });
                } else {
                    let _ = child.start_kill();
                    drop(permit);
                }
            }
        }
    }

    let guard = RemuxGuard {
        child: Some(child),
        permit: Some(permit),
    };
    let shutdown_rx = state.shutdown_tx.subscribe();

    let stream = futures_util::stream::unfold(
        (stdout, guard, shutdown_rx),
        |(mut out, mut guard, mut srx)| async move {
            if *srx.borrow() {
                if let (Some(mut c), Some(p)) = (guard.child.take(), guard.permit.take()) {
                    let _ = c.kill().await;
                    let _ = c.wait().await;
                    drop(p);
                }
                return None;
            }
            let mut buf = vec![0u8; 32 * 1024];
            tokio::select! {
                _ = srx.changed() => {
                    if let (Some(mut c), Some(p)) = (guard.child.take(), guard.permit.take()) {
                        let _ = c.kill().await;
                        let _ = c.wait().await;
                        drop(p);
                    }
                    None
                }
                read_res = tokio::time::timeout(Duration::from_secs(20), out.read(&mut buf)) => {
                    match read_res {
                        Ok(Ok(n)) if n > 0 => {
                            buf.truncate(n);
                            Some((Ok::<_, std::io::Error>(bytes::Bytes::from(buf)), (out, guard, srx)))
                        }
                        _ => {
                            if let (Some(mut c), Some(p)) = (guard.child.take(), guard.permit.take()) {
                                let _ = c.kill().await;
                                let _ = c.wait().await;
                                drop(p);
                            }
                            None
                        }
                    }
                }
            }
        },
    );

    let mut headers = ch;
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("video/mp4"));
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    (StatusCode::OK, headers, Body::from_stream(stream)).into_response()
}

fn is_allowed_timeshift_name(file: &str) -> bool {
    if file == "live.m3u8" {
        return true;
    }
    file.strip_prefix("seg_")
        .and_then(|s| s.strip_suffix(".ts"))
        .map(|digits| !digits.is_empty() && digits.len() <= 8 && digits.bytes().all(|b| b.is_ascii_digit()))
        .unwrap_or(false)
}

/// Streams rolling 30-min Live TV Pause segments from local cache dir without buffering whole files in RAM.
async fn handle_timeshift(
    State(state): State<ProxyState>,
    req_headers: HeaderMap,
    AxumPath((token, file)): AxumPath<(String, String)>,
) -> Response {
    let ch = cors_headers(&req_headers);
    if let Err(code) = verify_request(&req_headers, &token, &state) {
        return (code, ch, "Forbidden").into_response();
    }
    if !is_allowed_timeshift_name(&file) {
        return (StatusCode::BAD_REQUEST, ch, "Invalid filename").into_response();
    }
    let dir = state.store.timeshift_dir();
    let path = dir.join(&file);
    let (Ok(canon_path), Ok(canon_dir)) = (
        tokio::fs::canonicalize(&path).await,
        tokio::fs::canonicalize(&dir).await,
    ) else {
        return (StatusCode::NOT_FOUND, ch, "Not found").into_response();
    };
    if !canon_path.starts_with(&canon_dir) {
        return (StatusCode::FORBIDDEN, ch, "Forbidden").into_response();
    }
    match tokio::fs::File::open(&canon_path).await {
        Ok(f) => {
            let mut headers = ch;
            let ct = if file == "live.m3u8" {
                "application/vnd.apple.mpegurl; charset=utf-8"
            } else {
                "video/mp2t"
            };
            headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
            headers.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("sandbox"));
            headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(ct));
            headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
            (StatusCode::OK, headers, Body::from_stream(ReaderStream::new(f))).into_response()
        }
        Err(_) => (StatusCode::NOT_FOUND, ch, "Not found").into_response(),
    }
}

/// Streams local plain .mp4/.mkv/.ts recordings strictly inside dvr_dir with full HTTP Range seeking.
async fn handle_dvr(
    State(state): State<ProxyState>,
    AxumPath((token, id)): AxumPath<(String, String)>,
    req_headers: HeaderMap,
) -> Response {
    let ch = cors_headers(&req_headers);
    if let Err(code) = verify_request(&req_headers, &token, &state) {
        return (code, ch, "Forbidden").into_response();
    }
    let store = state.store.clone();
    let id_clone = id.clone();
    let lookup = tokio::task::spawn_blocking(move || -> Result<Option<std::path::PathBuf>, StatusCode> {
        let recs = store.load_recordings();
        let Some(rec) = recs.into_iter().find(|r| r.id == id_clone) else {
            return Ok(None);
        };
        let dvr_dir = store.resolve_dvr_dir(&store.load_settings());
        let path = std::path::PathBuf::from(&rec.file_path);
        if !is_safe_dvr_file_path(&path, &dvr_dir) {
            return Err(StatusCode::FORBIDDEN);
        }
        Ok(Some(path))
    })
    .await;
    let path = match lookup {
        Ok(Ok(Some(p))) => p,
        Ok(Ok(None)) => return (StatusCode::NOT_FOUND, ch, "Recording not found").into_response(),
        Ok(Err(code)) => return (code, ch, "Forbidden").into_response(),
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, ch, "Lookup failed").into_response(),
    };
    let mut file = match tokio::fs::File::open(&path).await {
        Ok(f) => f,
        Err(_) => return (StatusCode::NOT_FOUND, ch, "File missing").into_response(),
    };
    let meta = match file.metadata().await {
        Ok(m) => m,
        Err(e) => return (StatusCode::INTERNAL_SERVER_ERROR, ch, e.to_string()).into_response(),
    };
    let total = meta.len();
    let mime = mime_guess::from_path(&path).first_or_octet_stream();
    let safe_mime = allowlisted_content_type(mime.as_ref());
    let mut headers = ch;
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    headers.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("sandbox"));
    if let Ok(hv) = HeaderValue::from_str(safe_mime) {
        headers.insert(header::CONTENT_TYPE, hv);
    }
    headers.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));

    if let Some(range_val) = req_headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
        if total == 0 {
            headers.insert(header::CONTENT_RANGE, HeaderValue::from_static("bytes */0"));
            return (StatusCode::RANGE_NOT_SATISFIABLE, headers, Body::empty()).into_response();
        }
        match http_range_header::parse_range_header(range_val)
            .ok()
            .and_then(|r| r.validate(total).ok())
        {
            Some(validated) => {
                if let Some(r) = validated.first() {
                    let start = *r.start();
                    let end = *r.end();
                    let len = end - start + 1;
                    if let Err(e) = file.seek(std::io::SeekFrom::Start(start)).await {
                        return (StatusCode::INTERNAL_SERVER_ERROR, headers, e.to_string()).into_response();
                    }
                    let limited = file.take(len);
                    if let Ok(hv) = HeaderValue::from_str(&format!("bytes {start}-{end}/{total}")) {
                        headers.insert(header::CONTENT_RANGE, hv);
                    }
                    if let Ok(hv) = HeaderValue::from_str(&len.to_string()) {
                        headers.insert(header::CONTENT_LENGTH, hv);
                    }
                    return (StatusCode::PARTIAL_CONTENT, headers, Body::from_stream(ReaderStream::new(limited))).into_response();
                }
            }
            None => {
                if let Ok(hv) = HeaderValue::from_str(&format!("bytes */{total}")) {
                    headers.insert(header::CONTENT_RANGE, hv);
                }
                return (StatusCode::RANGE_NOT_SATISFIABLE, headers, Body::empty()).into_response();
            }
        }
    }

    if let Ok(hv) = HeaderValue::from_str(&total.to_string()) {
        headers.insert(header::CONTENT_LENGTH, hv);
    }
    (StatusCode::OK, headers, Body::from_stream(ReaderStream::new(file))).into_response()
}

async fn handle_captions_pcm(
    State(state): State<ProxyState>,
    AxumPath(token): AxumPath<String>,
    req_headers: HeaderMap,
    body: Bytes,
) -> Response {
    let ch = cors_headers(&req_headers);
    if let Err(code) = verify_request(&req_headers, &token, &state) {
        return (code, ch, "Forbidden").into_response();
    }
    // Enforce 2-byte s16le sample alignment so odd-sized chunks can never garble Whisper audio!
    let even_len = body.len() - (body.len() % 2);
    if even_len == 0 {
        return (StatusCode::NO_CONTENT, ch).into_response();
    }
    let _ = state.captions.push_pcm(body[..even_len].to_vec());
    (StatusCode::NO_CONTENT, ch).into_response()
}

pub async fn start_proxy_server(
    store: Arc<AppStore>,
    captions: SharedCaptionManager,
    ffmpeg_path: String,
) -> Result<ProxyHandle, String> {
    let listener = TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0)))
        .await
        .map_err(|e| format!("Failed binding localhost proxy: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = uuid::Uuid::new_v4().simple().to_string();
    let (shutdown_tx, _) = watch::channel(false);

    // Re-check SSRF policy on every HTTP redirect hop!
    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 6 {
            return attempt.error("Too many redirects");
        }
        if !is_safe_remote_url(attempt.url().as_str()) {
            return attempt.error("Redirect target blocked");
        }
        attempt.follow()
    });

    let client = Client::builder()
        .dns_resolver(Arc::new(SafeDnsResolver::default()))
        .tcp_nodelay(true)
        .pool_max_idle_per_host(16)
        .pool_idle_timeout(Duration::from_secs(90))
        .connect_timeout(Duration::from_secs(6))
        .read_timeout(Duration::from_secs(12))
        .redirect(redirect_policy)
        .danger_accept_invalid_certs(false)
        .build()
        .map_err(|e| e.to_string())?;

    let state = ProxyState {
        client,
        store,
        captions,
        port,
        token: token.clone(),
        ffmpeg_path,
        remux_sem: Arc::new(Semaphore::new(3)),
        shutdown_tx: shutdown_tx.clone(),
    };

    let app = Router::new()
        .route("/health", get(|| async { "ok" }))
        .route("/s/:token/proxy", get(handle_proxy).options(handle_options))
        .route("/s/:token/remux", get(handle_remux).options(handle_options))
        .route("/s/:token/timeshift/:file", get(handle_timeshift).options(handle_options))
        .route("/s/:token/dvr/:id", get(handle_dvr).options(handle_options))
        .route(
            "/s/:token/captions/pcm",
            post(handle_captions_pcm)
                .options(handle_options)
                .layer(DefaultBodyLimit::max(256 * 1024)),
        )
        .with_state(state);

    let mut server_shutdown = shutdown_tx.subscribe();
    tokio::spawn(async move {
        let _ = axum::serve(listener, app)
            .with_graceful_shutdown(async move {
                while !*server_shutdown.borrow() {
                    if server_shutdown.changed().await.is_err() {
                        break;
                    }
                }
            })
            .await;
    });

    Ok(ProxyHandle {
        port,
        token,
        shutdown: shutdown_tx,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_ssrf_targets() {
        assert!(!is_safe_remote_url("http://127.0.0.1:8080/x.m3u8"));
        assert!(!is_safe_remote_url("http://127.0.0.2/x.m3u8"));
        assert!(!is_safe_remote_url("http://10.0.0.1/x.m3u8"));
        assert!(!is_safe_remote_url("http://192.168.1.5/x.m3u8"));
        assert!(!is_safe_remote_url("http://172.16.0.1/x.m3u8"));
        assert!(!is_safe_remote_url("http://[::ffff:127.0.0.1]/x.m3u8"));
        assert!(!is_safe_remote_url("http://localhost/x.m3u8"));
        assert!(!is_safe_remote_url("http://169.254.169.254/latest/meta-data"));
        assert!(!is_safe_remote_url("file:///C:/Windows/win.ini"));
        assert!(is_safe_remote_url("https://deltatesttatasky.akamaized.net/out/i/968284.m3u8"));
    }

    #[test]
    fn rewrites_manifest_urls_and_all_key_uris() {
        let base = Url::parse("https://cdn.example.com/live/master.m3u8").unwrap();
        let raw = "#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\",IV=0x1,uri=\"backup.bin\"\nchunk_01.ts\n";
        let out = rewrite_manifest(raw, &base, 54321, "tok");
        assert!(out.contains("http://127.0.0.1:54321/s/tok/proxy?url=https%3A%2F%2Fcdn.example.com%2Flive%2Fkey.bin"));
        assert!(out.contains("http://127.0.0.1:54321/s/tok/proxy?url=https%3A%2F%2Fcdn.example.com%2Flive%2Fbackup.bin"));
        assert!(out.contains("http://127.0.0.1:54321/s/tok/proxy?url=https%3A%2F%2Fcdn.example.com%2Flive%2Fchunk_01.ts"));
    }

    #[test]
    fn finds_case_insensitive_uri_attr() {
        assert_eq!(find_uri_attr("#EXT-X-MAP:uri=\"init.mp4\""), Some(11));
        assert_eq!(find_uri_attr("#EXT-X-KEY:URI=\"k.bin\""), Some(11));
        assert_eq!(find_uri_attr("#EXT-X-ENDLIST"), None);
    }

    #[test]
    fn allows_samsung_in_and_preserves_service_id_query() {
        let samsung = "https://sis-global.prod.samsungtv.plus/v1/tvpprd/sc-ohk7kpeength5.m3u8?ads.device_did=%7BPSID%7D&ads.service_id=IN460000250";
        let amagi = "https://cdn-uw2-prod.tsv2.amagi.tv/linear/amg00861-terninternation-inwonder-samsungin/playlist.m3u8?ads.did=%7BPSID%7D&ads.coppa=0";
        let jmp = "https://jmp2.uk/stvp-IN460000250";
        assert!(is_safe_remote_url(samsung));
        assert!(is_safe_remote_url(amagi));
        assert!(is_safe_remote_url(jmp));

        let base = Url::parse(samsung).unwrap();
        let manifest = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3000000\nvariant_1080.m3u8?ads.service_id=IN460000250&token=abc\n";
        let out = rewrite_manifest(manifest, &base, 54321, "tok");
        assert!(out.contains("http://127.0.0.1:54321/s/tok/proxy?url=https%3A%2F%2Fsis-global.prod.samsungtv.plus%2Fv1%2Ftvpprd%2Fvariant_1080.m3u8%3Fads.service_id%3DIN460000250%26token%3Dabc"));

        // Hardening: trailing dot, user:pass, 0.0.0.1, and disallowed segment lines are stripped
        assert!(!is_safe_remote_url("http://localhost./x.m3u8"));
        assert!(!is_safe_remote_url("https://user:pass@cdn.example.com/x.m3u8"));
        assert!(!is_safe_remote_url("http://0.0.0.1/x.m3u8"));
        // NAT64 / DNS64 (Jio IPv6-only networks): allow public embedded IPv4, block private/loopback/metadata
        assert!(!is_disallowed_ip("64:ff9b::17d4:370b".parse().unwrap())); // 23.212.55.11 (Akamai)
        assert!(!is_disallowed_ip("64:ff9b::12a4:904b".parse().unwrap())); // 18.164.144.75 (CloudFront)
        assert!(!is_disallowed_ip("64:ff9b::2347:aea4".parse().unwrap())); // 35.71.174.164 (Samsung IN)
        assert!(is_disallowed_ip("64:ff9b::7f00:1".parse().unwrap()));     // 127.0.0.1
        assert!(is_disallowed_ip("64:ff9b::a9fe:a9fe".parse().unwrap()));  // 169.254.169.254
        assert!(is_disallowed_ip("64:ff9b::c0a8:101".parse().unwrap()));   // 192.168.1.1
        assert!(is_disallowed_ip("64:ff9b::a00:1".parse().unwrap()));      // 10.0.0.1

        let evil = "#EXTM3U\n#EXTINF:6.0,\nhttp://127.0.0.1:9999/secret\n#EXT-X-KEY:METHOD=AES-128,URI=\"http://169.254.169.254/key\"\n";
        let stripped = rewrite_manifest(evil, &base, 54321, "tok");
        assert!(!stripped.contains("127.0.0.1:9999"));
        assert!(!stripped.contains("169.254.169.254"));
        assert!(!stripped.contains("#EXTINF:6.0,"));
        assert!(!stripped.contains("URI=\"\""));
        // Also strip #EXTINF when an intermediate tag sits before the blocked URL
        let gap_evil = "#EXTM3U\n#EXTINF:6.0,\n#EXT-X-BYTERANGE:100@0\nhttp://127.0.0.1:9999/secret\n";
        let gap_stripped = rewrite_manifest(gap_evil, &base, 54321, "tok");
        assert!(!gap_stripped.contains("#EXTINF:6.0,"));
        assert!(!gap_stripped.contains("#EXT-X-BYTERANGE"));
        // Block extra IPv6 SSRF ranges while preserving public NAT64
        assert!(is_disallowed_ip("2002:7f00:0001::".parse().unwrap()));
        assert!(is_disallowed_ip("::127.0.0.1".parse().unwrap()));
        assert!(is_disallowed_ip("64:ff9b:1::1".parse().unwrap()));
        assert!(is_disallowed_ip("fec0::1".parse().unwrap()));
        assert!(is_allowed_timeshift_name("live.m3u8"));
        assert!(is_allowed_timeshift_name("seg_0001.ts"));
        assert!(!is_allowed_timeshift_name("CON"));
        assert!(!is_allowed_timeshift_name("../secret.ts"));
    }

    #[test]
    fn dns_cache_stores_public_and_rejects_private_or_expired() {
        let resolver = SafeDnsResolver::default();
        let now = Instant::now();
        let pub_addr: SocketAddr = "23.212.55.11:0".parse().unwrap();
        let priv_addr: SocketAddr = "192.168.1.1:0".parse().unwrap();

        resolver.insert_cached("public.cdn".to_string(), vec![pub_addr], now);
        assert_eq!(resolver.get_cached("public.cdn", now + Duration::from_secs(10)), Some(vec![pub_addr]));
        assert_eq!(resolver.get_cached("public.cdn", now + DNS_CACHE_TTL + Duration::from_secs(1)), None);

        resolver.insert_cached("evil.cdn".to_string(), vec![priv_addr], now);
        assert_eq!(resolver.get_cached("evil.cdn", now), None);
        resolver.insert_cached("mixed.cdn".to_string(), vec![pub_addr, priv_addr], now);
        assert_eq!(resolver.get_cached("mixed.cdn", now), None);
    }

    #[test]
    fn remux_selector_prefers_720p_then_lowest_1080p() {
        let samsung_like = vec![
            (1080, 3_625_600, "https://cdn/1080.m3u8".to_string()),
            (720, 1_975_600, "https://cdn/720.m3u8".to_string()),
            (540, 1_205_600, "https://cdn/540.m3u8".to_string()),
            (360, 655_600, "https://cdn/360.m3u8".to_string()),
        ];
        assert_eq!(select_fast_remux_video(&samsung_like).as_deref(), Some("https://cdn/720.m3u8"));

        let travelxp_like = vec![
            (2160, 15_808_045, "https://cdn/4k.m3u8".to_string()),
            (1440, 10_686_337, "https://cdn/1440.m3u8".to_string()),
            (1080, 5_468_255, "https://cdn/1080.m3u8".to_string()),
        ];
        assert_eq!(select_fast_remux_video(&travelxp_like).as_deref(), Some("https://cdn/1080.m3u8"));
    }

    #[test]
    fn strips_utf8_bom_blocks_encoded_ssrf_and_enforces_attr_boundaries() {
        let base = Url::parse("https://cdn.example.com/live/master.m3u8").unwrap();
        let bom_manifest = "\u{feff}#EXTM3U\n#EXTINF:4.0,\nseg1.ts?ads.service_id=IN460000250\n";
        let rewritten = rewrite_manifest(bom_manifest, &base, 54321, "tok");
        assert!(rewritten.starts_with("#EXTM3U"));
        assert!(!rewritten.contains('\u{feff}'));
        assert!(rewritten.contains("ads.service_id%3DIN460000250"));

        assert!(!is_safe_remote_url("http://2130706433/x.m3u8"));
        assert!(!is_safe_remote_url("http://0x7f000001/x.m3u8"));
        assert!(!is_safe_remote_url("http://0177.0.0.1/x.m3u8"));

        assert_eq!(
            extract_quoted_attr("SUB-AUDIO=\"wrong\",AUDIO=\"right\"", "AUDIO=\""),
            Some("right".to_string())
        );
        assert_eq!(
            extract_quoted_attr("MYGROUP-ID=\"wrong\",GROUP-ID=\"ok\"", "GROUP-ID=\""),
            Some("ok".to_string())
        );
        assert_eq!(extract_quoted_attr("SUB-AUDIO=\"wrong\"", "AUDIO=\""), None);
    }
}
