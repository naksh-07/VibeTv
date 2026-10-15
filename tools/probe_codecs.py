import json
import subprocess

with open('app/src/main/assets/channels.json', 'r', encoding='utf-8') as f:
    channels = json.load(f)

for ch in channels:
    url = ch['streamUrl']
    cid = ch['id']
    name = ch['name']
    try:
        r_v = subprocess.run(
            ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height', '-of', 'csv=p=0', url],
            capture_output=True, text=True, timeout=4
        )
        video_info = r_v.stdout.strip()
        r_a = subprocess.run(
            ['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', url],
            capture_output=True, text=True, timeout=4
        )
        audio_info = r_a.stdout.strip()
        print(f"[{cid}] {name} => Video: {video_info or 'NONE'} | Audio: {audio_info or 'NONE'}", flush=True)
    except subprocess.TimeoutExpired:
        print(f"[{cid}] {name} => TIMEOUT", flush=True)
    except Exception as e:
        print(f"[{cid}] {name} => ERROR: {e}", flush=True)
