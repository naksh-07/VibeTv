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
use std::net::{IpAddr, SocketAddr};
use std::path::Component;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncSeekExt};
use tokio::net::TcpListener;
use tokio::process::Command;
use tokio::sync::Semaphore;
use tokio_util::io::ReaderStream;
use url::Url;

use crate::captions::SharedCaptionManager;
use crate::store::{AppStore, USER_AGENT};

const MAX_MANIFEST_BYTES: usize = 4 * 1024 * 1024;

#[derive(Clone)]
pub struct ProxyState {
    pub client: Client,
    pub store: Arc<AppStore>,
    pub captions: SharedCaptionManager,
    pub port: u16,
    pub ffmpeg_path: String,
    pub remux_sem: Arc<Semaphore>,
}

#[derive(Deserialize)]
pub struct UrlQuery {
    pub url: String,
}

fn is_disallowed_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_broadcast()
                || v4.is_multicast()
                || (v4.octets()[0] == 100 && (64..=127).contains(&v4.octets()[1])) // CGNAT
        }
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_disallowed_ip(IpAddr::V4(mapped));
            }
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (v6.segments()[0] & 0xfe00) == 0xfc00 // ULA fc00::/7
                || (v6.segments()[0] & 0xffc0) == 0xfe80 // link-local fe80::/10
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
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let h = host.trim_matches(['[', ']']).to_lowercase();
    if h == "localhost" || h.ends_with(".localhost") || h.ends_with(".internal") || h.ends_with(".local") {
        return false;
    }
    if let Ok(ip) = h.parse::<IpAddr>() {
        if is_disallowed_ip(ip) {
            return false;
        }
    }
    true
}

fn cors_headers(req_headers: &HeaderMap) -> HeaderMap {
    let mut h = HeaderMap::new();
    let origin = req_headers
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    // Allow strictly Tauri WebView & local Vite dev origins (prevents random browser tabs abusing localhost!)
    let allowed_origin = if origin == "http://tauri.localhost"
        || origin == "https://tauri.localhost"
        || origin == "tauri://localhost"
        || origin == "http://localhost:1420"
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
    h
}

async fn handle_options(req_headers: HeaderMap) -> Response {
    (StatusCode::NO_CONTENT, cors_headers(&req_headers)).into_response()
}

/// Custom DNS resolver blocking any hostname that resolves to loopback/private/link-local/CGNAT.
struct SafeDnsResolver;

impl Resolve for SafeDnsResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host = name.as_str().to_string();
        Box::pin(async move {
            let addrs: Vec<SocketAddr> = tokio::net::lookup_host((host.as_str(), 0))
                .await?
                .collect();
            if addrs.is_empty() {
                return Err(Box::new(std::io::Error::new(
                    std::io::ErrorKind::NotFound,
                    "DNS lookup returned no addresses",
                )) as Box<dyn std::error::Error + Send + Sync>);
            }
            for addr in &addrs {
                if is_disallowed_ip(addr.ip()) {
                    return Err(Box::new(std::io::Error::new(
                        std::io::ErrorKind::PermissionDenied,
                        "Blocked DNS target (private/local IP)",
                    )) as Box<dyn std::error::Error + Send + Sync>);
                }
            }
            Ok(Box::new(addrs.into_iter()) as Addrs)
        })
    }
}

fn find_uri_attr(haystack: &str) -> Option<usize> {
    let bytes = haystack.as_bytes();
    if bytes.len() < 5 {
        return None;
    }
    bytes.windows(5).position(|w| {
        w[0].eq_ignore_ascii_case(&b'u')
            && w[1].eq_ignore_ascii_case(&b'r')
            && w[2].eq_ignore_ascii_case(&b'i')
            && w[3] == b'='
            && w[4] == b'"'
    })
}

fn rewrite_manifest(manifest: &str, base_url: &Url, proxy_port: u16) -> String {
    let wrap = |resolved: &str| -> String {
        let encoded = url::form_urlencoded::byte_serialize(resolved.as_bytes()).collect::<String>();
        format!("http://127.0.0.1:{proxy_port}/proxy?url={encoded}")
    };

    let rewrite_all_uris = |line: &str| -> String {
        let mut out = String::with_capacity(line.len() + 64);
        let mut rest = line;
        while let Some(pos) = find_uri_attr(rest) {
            let start = pos + 5;
            out.push_str(&rest[..start]);
            let after = &rest[start..];
            if let Some(end) = after.find('"') {
                let orig = &after[..end];
                if let Ok(resolved) = base_url.join(orig) {
                    if is_safe_remote_url(resolved.as_str()) {
                        out.push_str(&wrap(resolved.as_str()));
                    } else {
                        out.push_str(orig);
                    }
                } else {
                    out.push_str(orig);
                }
                out.push('"');
                rest = &after[end + 1..];
            } else {
                out.push_str(after);
                return out;
            }
        }
        out.push_str(rest);
        out
    };

    let mut out = Vec::new();
    for line in manifest.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            out.push(String::new());
            continue;
        }
        if trimmed.starts_with('#') {
            if find_uri_attr(trimmed).is_some() {
                out.push(rewrite_all_uris(line));
            } else {
                out.push(line.to_string());
            }
            continue;
        }
        if let Ok(resolved) = base_url.join(trimmed) {
            if is_safe_remote_url(resolved.as_str()) {
                out.push(wrap(resolved.as_str()));
                continue;
            }
        }
        out.push(line.to_string());
    }
    out.join("\n")
}

async fn handle_proxy(
    State(state): State<ProxyState>,
    req_headers: HeaderMap,
    Query(q): Query<UrlQuery>,
) -> Response {
    let ch = cors_headers(&req_headers);
    if !is_safe_remote_url(&q.url) {
        return (StatusCode::BAD_REQUEST, ch, "Blocked or invalid URL").into_response();
    }

    let mut req = state.client.get(&q.url).header(header::USER_AGENT, USER_AGENT);
    if let Some(range) = req_headers.get(header::RANGE) {
        req = req.header(header::RANGE, range);
    }
    let resp = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            return (StatusCode::BAD_GATEWAY, ch, format!("Upstream fetch failed: {e}")).into_response();
        }
    };

    let status = resp.status();
    let final_url = resp.url().clone();
    if !is_safe_remote_url(final_url.as_str()) {
        return (StatusCode::FORBIDDEN, ch, "Redirect blocked").into_response();
    }

    let content_type = resp
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    let path_is_m3u8 = final_url.path().to_lowercase().ends_with(".m3u8")
        || Url::parse(&q.url)
            .map(|u| u.path().to_lowercase().ends_with(".m3u8"))
            .unwrap_or(false);
    let is_manifest = content_type.contains("mpegurl") || path_is_m3u8;

    if is_manifest && status.is_success() {
        let len_ok = resp
            .content_length()
            .map(|l| l as usize <= MAX_MANIFEST_BYTES)
            .unwrap_or(true);
        if !len_ok {
            return (StatusCode::PAYLOAD_TOO_LARGE, ch, "Manifest too large").into_response();
        }
        match resp.bytes().await {
            Ok(raw_bytes) if raw_bytes.len() <= MAX_MANIFEST_BYTES => {
                let body_text = String::from_utf8_lossy(&raw_bytes).into_owned();
                let mut headers = ch;
                if body_text.trim_start_matches('\u{feff}').trim_start().starts_with("#EXTM3U") {
                    let rewritten = rewrite_manifest(&body_text, &final_url, state.port);
                    headers.insert(
                        header::CONTENT_TYPE,
                        HeaderValue::from_static("application/vnd.apple.mpegurl; charset=utf-8"),
                    );
                    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
                    return (StatusCode::OK, headers, rewritten).into_response();
                }
                headers.insert(
                    header::CONTENT_TYPE,
                    HeaderValue::from_static("text/plain; charset=utf-8"),
                );
                return (status, headers, body_text).into_response();
            }
            Ok(_) => return (StatusCode::PAYLOAD_TOO_LARGE, ch, "Manifest too large").into_response(),
            Err(e) => return (StatusCode::BAD_GATEWAY, ch, e.to_string()).into_response(),
        }
    }

    let mut headers = ch;
    if let Ok(hv) = HeaderValue::from_str(if content_type.is_empty() { "video/mp2t" } else { &content_type }) {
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

/// Resolves <=1080p video sub-playlist + preferred audio track (DEFAULT=YES / Hindi / English)
/// so FFmpeg skips probing 4K master variants before emitting the first fMP4 frame.
async fn resolve_remux_inputs(client: &Client, master_url: &str) -> (String, Option<String>) {
    let Ok(resp) = client
        .get(master_url)
        .header(header::USER_AGENT, USER_AGENT)
        .send()
        .await
    else {
        return (master_url.to_string(), None);
    };
    let final_base = resp.url().clone();
    if !resp.status().is_success() || !is_safe_remote_url(final_base.as_str()) {
        return (master_url.to_string(), None);
    }
    if resp.content_length().map(|l| l as usize > MAX_MANIFEST_BYTES).unwrap_or(false) {
        return (final_base.to_string(), None);
    }
    let Ok(raw_bytes) = resp.bytes().await else {
        return (final_base.to_string(), None);
    };
    if raw_bytes.len() > MAX_MANIFEST_BYTES {
        return (final_base.to_string(), None);
    }
    let body = String::from_utf8_lossy(&raw_bytes);
    if !body.contains("#EXT-X-STREAM-INF") {
        return (final_base.to_string(), None);
    }
    let lines: Vec<&str> = body.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let mut best_audio: Option<(i32, String)> = None;
    let mut best_video: Option<(u32, String)> = None;

    for (i, line) in lines.iter().enumerate() {
        if line.starts_with("#EXT-X-MEDIA:") && line.contains("TYPE=AUDIO") {
            if let Some(pos) = line.find("URI=\"") {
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
                            if best_audio.as_ref().map_or(true, |(bs, _)| score > *bs) {
                                best_audio = Some((score, resolved.to_string()));
                            }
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
            if height <= 1080 {
                if let Ok(resolved) = final_base.join(lines[i + 1]) {
                    if is_safe_remote_url(resolved.as_str())
                        && best_video.as_ref().map_or(true, |(bh, _)| height >= *bh)
                    {
                        best_video = Some((height, resolved.to_string()));
                    }
                }
            }
        }
    }

    let video_out = best_video
        .map(|(_, u)| u)
        .unwrap_or_else(|| final_base.to_string());
    (video_out, best_audio.map(|(_, u)| u))
}

/// On-demand FFmpeg H.264/AAC fragmented-MP4 remux fallback (concurrency-capped to 2).
async fn handle_remux(
    State(state): State<ProxyState>,
    req_headers: HeaderMap,
    Query(q): Query<UrlQuery>,
) -> Response {
    let ch = cors_headers(&req_headers);
    if !is_safe_remote_url(&q.url) {
        return (StatusCode::BAD_REQUEST, ch, "Invalid stream URL").into_response();
    }

    let permit = match state.remux_sem.clone().try_acquire_owned() {
        Ok(p) => p,
        Err(_) => {
            return (StatusCode::TOO_MANY_REQUESTS, ch, "Remux busy — retry shortly").into_response();
        }
    };

    let (video_url, audio_url) = resolve_remux_inputs(&state.client, &q.url).await;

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
        "-i".to_string(),
        video_url,
    ];
    if let Some(au) = &audio_url {
        args.extend([
            "-user_agent".to_string(),
            USER_AGENT.to_string(),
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
        "50".to_string(),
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

    // Guard ensures semaphore permit is only released AFTER FFmpeg is killed & reaped (even on client disconnect!)
    struct RemuxGuard {
        child: Option<tokio::process::Child>,
        permit: Option<tokio::sync::OwnedSemaphorePermit>,
    }
    impl Drop for RemuxGuard {
        fn drop(&mut self) {
            if let (Some(mut child), Some(permit)) = (self.child.take(), self.permit.take()) {
                tokio::spawn(async move {
                    let _ = child.kill().await;
                    let _ = child.wait().await;
                    drop(permit);
                });
            }
        }
    }

    let guard = RemuxGuard {
        child: Some(child),
        permit: Some(permit),
    };

    let stream = futures_util::stream::unfold(
        (stdout, guard),
        |(mut out, mut guard)| async move {
            let mut buf = vec![0u8; 32 * 1024];
            match tokio::time::timeout(Duration::from_secs(20), out.read(&mut buf)).await {
                Ok(Ok(n)) if n > 0 => {
                    buf.truncate(n);
                    Some((Ok::<_, std::io::Error>(bytes::Bytes::from(buf)), (out, guard)))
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
        },
    );

    let mut headers = ch;
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("video/mp4"));
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    (StatusCode::OK, headers, Body::from_stream(stream)).into_response()
}

/// Streams rolling 30-min Live TV Pause segments from local cache dir without buffering whole files in RAM.
async fn handle_timeshift(
    State(state): State<ProxyState>,
    req_headers: HeaderMap,
    AxumPath(file): AxumPath<String>,
) -> Response {
    let ch = cors_headers(&req_headers);
    let mut comps = std::path::Path::new(&file).components();
    let is_single_normal = matches!((comps.next(), comps.next()), (Some(Component::Normal(_)), None));
    if !is_single_normal || file.contains(':') {
        return (StatusCode::BAD_REQUEST, ch, "Invalid filename").into_response();
    }
    let path = state.store.timeshift_dir().join(&file);
    match tokio::fs::File::open(&path).await {
        Ok(f) => {
            let mut headers = ch;
            let ct = if file.ends_with(".m3u8") {
                "application/vnd.apple.mpegurl; charset=utf-8"
            } else {
                "video/mp2t"
            };
            headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(ct));
            headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
            (StatusCode::OK, headers, Body::from_stream(ReaderStream::new(f))).into_response()
        }
        Err(_) => (StatusCode::NOT_FOUND, ch, "Not found").into_response(),
    }
}

/// Streams local plain .mp4/.mkv recordings with full HTTP Range seeking (416 on invalid ranges).
async fn handle_dvr(
    State(state): State<ProxyState>,
    AxumPath(id): AxumPath<String>,
    req_headers: HeaderMap,
) -> Response {
    let ch = cors_headers(&req_headers);
    let recs = state.store.load_recordings();
    let Some(rec) = recs.into_iter().find(|r| r.id == id) else {
        return (StatusCode::NOT_FOUND, ch, "Recording not found").into_response();
    };
    let path = std::path::PathBuf::from(&rec.file_path);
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
    let mut headers = ch;
    if let Ok(hv) = HeaderValue::from_str(mime.as_ref()) {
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
                    headers.insert(
                        header::CONTENT_RANGE,
                        HeaderValue::from_str(&format!("bytes {start}-{end}/{total}")).unwrap(),
                    );
                    headers.insert(header::CONTENT_LENGTH, HeaderValue::from_str(&len.to_string()).unwrap());
                    return (StatusCode::PARTIAL_CONTENT, headers, Body::from_stream(ReaderStream::new(limited))).into_response();
                }
            }
            None => {
                headers.insert(
                    header::CONTENT_RANGE,
                    HeaderValue::from_str(&format!("bytes */{total}")).unwrap(),
                );
                return (StatusCode::RANGE_NOT_SATISFIABLE, headers, Body::empty()).into_response();
            }
        }
    }

    headers.insert(header::CONTENT_LENGTH, HeaderValue::from_str(&total.to_string()).unwrap());
    (StatusCode::OK, headers, Body::from_stream(ReaderStream::new(file))).into_response()
}

async fn handle_captions_pcm(
    State(state): State<ProxyState>,
    req_headers: HeaderMap,
    body: Bytes,
) -> Response {
    let ch = cors_headers(&req_headers);
    if body.is_empty() {
        return (StatusCode::NO_CONTENT, ch).into_response();
    }
    let _ = state.captions.push_pcm(body.to_vec()).await;
    (StatusCode::NO_CONTENT, ch).into_response()
}

pub async fn start_proxy_server(
    store: Arc<AppStore>,
    captions: SharedCaptionManager,
    ffmpeg_path: String,
) -> Result<u16, String> {
    let listener = TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0)))
        .await
        .map_err(|e| format!("Failed binding localhost proxy: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();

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
        .dns_resolver(Arc::new(SafeDnsResolver))
        .connect_timeout(Duration::from_secs(10))
        .read_timeout(Duration::from_secs(15))
        .redirect(redirect_policy)
        .danger_accept_invalid_certs(false)
        .build()
        .map_err(|e| e.to_string())?;

    let state = ProxyState {
        client,
        store,
        captions,
        port,
        ffmpeg_path,
        remux_sem: Arc::new(Semaphore::new(2)),
    };

    let app = Router::new()
        .route("/health", get(|| async { "ok" }))
        .route("/proxy", get(handle_proxy).options(handle_options))
        .route("/remux", get(handle_remux).options(handle_options))
        .route("/timeshift/:file", get(handle_timeshift).options(handle_options))
        .route("/dvr/:id", get(handle_dvr).options(handle_options))
        .route(
            "/captions/pcm",
            post(handle_captions_pcm)
                .options(handle_options)
                .layer(DefaultBodyLimit::max(256 * 1024)),
        )
        .with_state(state);

    tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    Ok(port)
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
        let out = rewrite_manifest(raw, &base, 54321);
        assert!(out.contains("http://127.0.0.1:54321/proxy?url=https%3A%2F%2Fcdn.example.com%2Flive%2Fkey.bin"));
        assert!(out.contains("http://127.0.0.1:54321/proxy?url=https%3A%2F%2Fcdn.example.com%2Flive%2Fbackup.bin"));
        assert!(out.contains("http://127.0.0.1:54321/proxy?url=https%3A%2F%2Fcdn.example.com%2Flive%2Fchunk_01.ts"));
    }

    #[test]
    fn finds_case_insensitive_uri_attr() {
        assert_eq!(find_uri_attr("#EXT-X-MAP:uri=\"init.mp4\""), Some(11));
        assert_eq!(find_uri_attr("#EXT-X-KEY:URI=\"k.bin\""), Some(11));
        assert_eq!(find_uri_attr("#EXT-X-ENDLIST"), None);
    }
}
