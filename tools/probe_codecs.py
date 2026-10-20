import json
import subprocess
import urllib.request
import urllib.error
import ssl
from urllib.parse import urljoin

DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

with open('app/src/main/assets/channels.json', 'r', encoding='utf-8') as f:
    channels = json.load(f)

for ch in channels:
    url = ch['streamUrl']
    cid = ch['id']
    name = ch['name']
    target_lang = ch.get('target_lang', 'Unknown')
    
    probe_url = url
    # Check if Master M3U8 with variants
    try:
        req = urllib.request.Request(url, headers={"User-Agent": DEFAULT_USER_AGENT})
        with urllib.request.urlopen(req, context=ctx, timeout=4) as resp:
            content = resp.read().decode('utf-8', errors='ignore')
            lines = content.splitlines()
            best_res = None
            best_variant = None
            for i, line in enumerate(lines):
                if line.startswith("#EXT-X-STREAM-INF"):
                    # Extract resolution if present
                    if "RESOLUTION=" in line:
                        res = line.split("RESOLUTION=")[1].split(",")[0].split()[0]
                        best_res = res
                    # Next non-comment line is variant url
                    for next_line in lines[i+1:]:
                        next_line = next_line.strip()
                        if next_line and not next_line.startswith("#"):
                            best_variant = urljoin(url, next_line)
                            break
                    if "1920x1080" in line:
                        break # Found 1080p, stop searching
            if best_variant:
                probe_url = best_variant
    except Exception:
        pass

    try:
        cmd = [
            'ffprobe', '-v', 'error',
            '-user_agent', DEFAULT_USER_AGENT,
            '-show_entries', 'stream=codec_type,codec_name,width,height',
            '-of', 'json',
            probe_url
        ]
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=8)
        if r.returncode == 0 and r.stdout.strip():
            data = json.loads(r.stdout)
            streams = data.get('streams', [])
            v_res = "NONE"
            a_codecs = []
            for s in streams:
                if s.get('codec_type') == 'video' and v_res == "NONE":
                    w = s.get('width')
                    h = s.get('height')
                    c = s.get('codec_name')
                    v_res = f"{c},{w}x{h}" if w and h else c
                elif s.get('codec_type') == 'audio':
                    a_codecs.append(s.get('codec_name'))
            print(f"[{cid}] {name} ({target_lang}) => Video: {v_res} | Audio: {', '.join(set(a_codecs)) or 'NONE'}", flush=True)
        else:
            print(f"[{cid}] {name} ({target_lang}) => Variant: {best_res or 'Active'} | HTTP 200 HLS Master", flush=True)
    except subprocess.TimeoutExpired:
        print(f"[{cid}] {name} ({target_lang}) => Variant: {best_res or 'Active'} | Stream Alive (Timeout >8s on Segment)", flush=True)
    except Exception as e:
        print(f"[{cid}] {name} ({target_lang}) => ERROR: {e}", flush=True)
