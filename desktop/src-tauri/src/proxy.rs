use axum::{
    body::Body,
    extract::{Path as AxumPath, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use reqwest::Client;
use serde::Deserialize;
use std::net::SocketAddr;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncSeekExt};
use tokio::net::TcpListener;
use tokio::process::Command;
use tokio_util::io::ReaderStream;
use url::Url;

use crate::store::{AppStore, USER_AGENT};

#[derive(Clone)]
pub struct ProxyState {
    pub client: Client,
    pub store: Arc<AppStore>,
    pub port: u16,
    pub ffmpeg_path: String,
}

#[derive(Deserialize)]
pub struct UrlQuery {
    pub url: String,
}

fn is_safe_remote_url(raw: &str) -> bool {
    let Ok(parsed) = Url::parse(raw) else {
        return false;
    };
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let h = host.to_lowercase();
    if h == "localhost" || h == "127.0.0.1" || h == "::1" || h == "[::1]" || h == "0.0.0.0" {
        return false;
    }
    if h == "169.254.169.254" || h.ends_with(".internal") || h.ends_with(".local") {
        return false;
    }
    true
}

fn cors_headers() -> HeaderMap {
    let mut h = HeaderMap::new();
    h.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    h.insert(
        header::ACCESS_CONTROL_ALLOW_METHODS,
        HeaderValue::from_static("GET, HEAD, OPTIONS"),
    );
    h.insert(
        header::ACCESS_CONTROL_ALLOW_HEADERS,
        HeaderValue::from_static("*"),
    );
    h
}

fn rewrite_manifest(manifest: &str, base_url: &Url, proxy_port: u16) -> String {
    let wrap = |resolved: &str| -> String {
        let encoded = url::form_urlencoded::byte_serialize(resolved.as_bytes()).collect::<String>();
        format!("http://127.0.0.1:{proxy_port}/proxy?url={encoded}")
    };
    let mut out = Vec::new();
    for line in manifest.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            out.push(String::new());
            continue;
        }
        if trimmed.starts_with('#') {
            // Rewrite URI="..." inside #EXT-X-KEY, #EXT-X-MEDIA, #EXT-X-MAP, etc.
            if let Some(pos) = trimmed.find("URI=\"") {
                let start = pos + 5;
                if let Some(rel_end) = trimmed[start..].find('"') {
                    let end = start + rel_end;
                    let orig_uri = &trimmed[start..end];
                    if let Ok(resolved) = base_url.join(orig_uri) {
                        let replaced = format!(
                            "{}{}{}",
                            &trimmed[..start],
                            wrap(resolved.as_str()),
                            &trimmed[end..]
                        );
                        out.push(replaced);
                        continue;
                    }
                }
            }
            out.push(line.to_string());
            continue;
        }
        if let Ok(resolved) = base_url.join(trimmed) {
            out.push(wrap(resolved.as_str()));
        } else {
            out.push(line.to_string());
        }
    }
    out.join("\n")
}

async fn handle_proxy(
    State(state): State<ProxyState>,
    Query(q): Query<UrlQuery>,
) -> Response {
    if !is_safe_remote_url(&q.url) {
        return (StatusCode::BAD_REQUEST, cors_headers(), "Blocked or invalid URL").into_response();
    }

    let resp = match state
        .client
        .get(&q.url)
        .header(header::USER_AGENT, USER_AGENT)
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            return (
                StatusCode::BAD_GATEWAY,
                cors_headers(),
                format!("Upstream fetch failed: {e}"),
            )
                .into_response();
        }
    };

    let status = resp.status();
    let final_url = resp.url().clone();
    let content_type = resp
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();

    let is_manifest = content_type.contains("mpegurl")
        || final_url.path().to_lowercase().ends_with(".m3u8")
        || q.url.to_lowercase().contains(".m3u8");

    if is_manifest && status.is_success() {
        match resp.text().await {
            Ok(body_text) => {
                if body_text.trim_start().starts_with("#EXTM3U") {
                    let rewritten = rewrite_manifest(&body_text, &final_url, state.port);
                    let mut headers = cors_headers();
                    headers.insert(
                        header::CONTENT_TYPE,
                        HeaderValue::from_static("application/vnd.apple.mpegurl; charset=utf-8"),
                    );
                    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
                    return (StatusCode::OK, headers, rewritten).into_response();
                }
                let mut headers = cors_headers();
                headers.insert(
                    header::CONTENT_TYPE,
                    HeaderValue::from_static("text/plain; charset=utf-8"),
                );
                return (status, headers, body_text).into_response();
            }
            Err(e) => {
                return (StatusCode::BAD_GATEWAY, cors_headers(), e.to_string()).into_response();
            }
        }
    }

    let mut headers = cors_headers();
    if let Ok(hv) = HeaderValue::from_str(if content_type.is_empty() {
        "video/mp2t"
    } else {
        &content_type
    }) {
        headers.insert(header::CONTENT_TYPE, hv);
    }
    let stream = resp.bytes_stream();
    (status, headers, Body::from_stream(stream)).into_response()
}

/// Picks the best <=1080p video sub-playlist + optional demuxed audio URI from an HLS master
/// so FFmpeg doesn't stall probing 4K + multi-bitrate variants before emitting the first fMP4 frame.
async fn resolve_remux_inputs(client: &Client, master_url: &str) -> (String, Option<String>) {
    let Ok(base) = Url::parse(master_url) else {
        return (master_url.to_string(), None);
    };
    let Ok(resp) = client
        .get(master_url)
        .header(header::USER_AGENT, USER_AGENT)
        .send()
        .await
    else {
        return (master_url.to_string(), None);
    };
    let final_base = resp.url().clone();
    let Ok(body) = resp.text().await else {
        return (master_url.to_string(), None);
    };
    if !body.contains("#EXT-X-STREAM-INF") {
        return (final_base.to_string(), None);
    }
    let lines: Vec<&str> = body.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let mut audio_uri: Option<String> = None;
    let mut best_video: Option<(u32, String)> = None;

    for (i, line) in lines.iter().enumerate() {
        if line.starts_with("#EXT-X-MEDIA:") && line.contains("TYPE=AUDIO") && audio_uri.is_none() {
            if let Some(pos) = line.find("URI=\"") {
                let s = pos + 5;
                if let Some(rel_e) = line[s..].find('"') {
                    if let Ok(resolved) = final_base.join(&line[s..s + rel_e]) {
                        audio_uri = Some(resolved.to_string());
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
                    if best_video.as_ref().map_or(true, |(bh, _)| height >= *bh) {
                        best_video = Some((height, resolved.to_string()));
                    }
                }
            }
        }
    }

    let video_out = best_video
        .map(|(_, u)| u)
        .unwrap_or_else(|| base.to_string());
    (video_out, audio_uri)
}

/// On-demand FFmpeg H.264/AAC fragmented-MP4 remux fallback for streams whose codec WebView2
/// cannot decode natively (e.g., HEVC/H.265 without Microsoft HEVC Video Extensions).
/// Fragmented MP4 (video/mp4) plays natively inside Chromium/WebView2 <video> elements!
async fn handle_remux(
    State(state): State<ProxyState>,
    Query(q): Query<UrlQuery>,
) -> Response {
    if !is_safe_remote_url(&q.url) {
        return (StatusCode::BAD_REQUEST, cors_headers(), "Invalid stream URL").into_response();
    }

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
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    let mut child = match cmd
        .args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
    {
        Ok(c) => c,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                cors_headers(),
                format!("FFmpeg spawn failed: {e}"),
            )
                .into_response();
        }
    };

    let stdout = match child.stdout.take() {
        Some(s) => s,
        None => {
            return (StatusCode::INTERNAL_SERVER_ERROR, cors_headers(), "No FFmpeg stdout")
                .into_response();
        }
    };

    let stream = futures_util::stream::unfold((stdout, child), |(mut out, mut child)| async move {
        let mut buf = vec![0u8; 32 * 1024];
        match out.read(&mut buf).await {
            Ok(0) | Err(_) => {
                let _ = child.kill().await;
                None
            }
            Ok(n) => {
                buf.truncate(n);
                Some((Ok::<_, std::io::Error>(bytes::Bytes::from(buf)), (out, child)))
            }
        }
    });

    let mut headers = cors_headers();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("video/mp4"));
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    (StatusCode::OK, headers, Body::from_stream(stream)).into_response()
}

/// Serves 30-min Live TV Pause ring-buffer segments & playlist from %APPDATA%\VibeTV\timeshift\.
async fn handle_timeshift(
    State(state): State<ProxyState>,
    AxumPath(file): AxumPath<String>,
) -> Response {
    if file.contains("..") || file.contains('/') || file.contains('\\') {
        return (StatusCode::BAD_REQUEST, cors_headers(), "Invalid filename").into_response();
    }
    let path = state.store.timeshift_dir().join(&file);
    match tokio::fs::read(&path).await {
        Ok(data) => {
            let mut headers = cors_headers();
            let ct = if file.ends_with(".m3u8") {
                "application/vnd.apple.mpegurl; charset=utf-8"
            } else {
                "video/mp2t"
            };
            headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(ct));
            headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
            (StatusCode::OK, headers, data).into_response()
        }
        Err(_) => (StatusCode::NOT_FOUND, cors_headers(), "Not found").into_response(),
    }
}

/// Streams local plain .mp4/.mkv recordings from Videos\VibeTV with full HTTP Range seeking.
async fn handle_dvr(
    State(state): State<ProxyState>,
    AxumPath(id): AxumPath<String>,
    req_headers: HeaderMap,
) -> Response {
    let recs = state.store.load_recordings();
    let Some(rec) = recs.into_iter().find(|r| r.id == id) else {
        return (StatusCode::NOT_FOUND, cors_headers(), "Recording not found").into_response();
    };
    let path = std::path::PathBuf::from(&rec.file_path);
    let mut file = match tokio::fs::File::open(&path).await {
        Ok(f) => f,
        Err(_) => return (StatusCode::NOT_FOUND, cors_headers(), "File missing").into_response(),
    };
    let meta = match file.metadata().await {
        Ok(m) => m,
        Err(e) => {
            return (StatusCode::INTERNAL_SERVER_ERROR, cors_headers(), e.to_string()).into_response();
        }
    };
    let total = meta.len();
    let mime = mime_guess::from_path(&path).first_or_octet_stream();
    let mut headers = cors_headers();
    if let Ok(hv) = HeaderValue::from_str(mime.as_ref()) {
        headers.insert(header::CONTENT_TYPE, hv);
    }
    headers.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));

    if let Some(range_val) = req_headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
        if let Ok(ranges) = http_range_header::parse_range_header(range_val) {
            if let Ok(validated) = ranges.validate(total) {
                if let Some(r) = validated.first() {
                    let start = *r.start();
                    let end = *r.end();
                    let len = end - start + 1;
                    let _ = file.seek(std::io::SeekFrom::Start(start)).await;
                    let limited = file.take(len);
                    headers.insert(
                        header::CONTENT_RANGE,
                        HeaderValue::from_str(&format!("bytes {start}-{end}/{total}")).unwrap(),
                    );
                    headers.insert(header::CONTENT_LENGTH, HeaderValue::from_str(&len.to_string()).unwrap());
                    return (StatusCode::PARTIAL_CONTENT, headers, Body::from_stream(ReaderStream::new(limited))).into_response();
                }
            }
        }
    }

    headers.insert(header::CONTENT_LENGTH, HeaderValue::from_str(&total.to_string()).unwrap());
    (StatusCode::OK, headers, Body::from_stream(ReaderStream::new(file))).into_response()
}

pub async fn start_proxy_server(store: Arc<AppStore>, ffmpeg_path: String) -> Result<u16, String> {
    let listener = TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0)))
        .await
        .map_err(|e| format!("Failed binding localhost proxy: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| e.to_string())?
        .port();

    let client = Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::limited(6))
        .danger_accept_invalid_certs(false)
        .build()
        .map_err(|e| e.to_string())?;

    let state = ProxyState {
        client,
        store,
        port,
        ffmpeg_path,
    };

    let app = Router::new()
        .route("/health", get(|| async { "ok" }))
        .route("/proxy", get(handle_proxy))
        .route("/remux", get(handle_remux))
        .route("/timeshift/:file", get(handle_timeshift))
        .route("/dvr/:id", get(handle_dvr))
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
        assert!(!is_safe_remote_url("http://localhost/x.m3u8"));
        assert!(!is_safe_remote_url("http://169.254.169.254/latest/meta-data"));
        assert!(!is_safe_remote_url("file:///C:/Windows/win.ini"));
        assert!(is_safe_remote_url("https://deltatesttatasky.akamaized.net/out/i/968284.m3u8"));
    }

    #[test]
    fn rewrites_manifest_urls_and_key_uri() {
        let base = Url::parse("https://cdn.example.com/live/master.m3u8").unwrap();
        let raw = "#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\"\nchunk_01.ts\n";
        let out = rewrite_manifest(raw, &base, 54321);
        assert!(out.contains("http://127.0.0.1:54321/proxy?url=https%3A%2F%2Fcdn.example.com%2Flive%2Fkey.bin"));
        assert!(out.contains("http://127.0.0.1:54321/proxy?url=https%3A%2F%2Fcdn.example.com%2Flive%2Fchunk_01.ts"));
    }
}
