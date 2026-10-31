import json

with open("cloudflare-worker/src/fallback_channels.json", "r", encoding="utf-8") as f:
    channels = json.load(f)

json_str = json.dumps(channels)

with open("cloudflare-worker/src/bundled_worker.js", "r", encoding="utf-8") as f:
    worker_js = f.read()

start_marker = "const fallbackChannels = "
end_marker = ";\n/**"

start_idx = worker_js.find(start_marker)
end_idx = worker_js.find(end_marker, start_idx)

assert start_idx != -1 and end_idx != -1, f"Indices: start={start_idx}, end={end_idx}"

updated_worker = worker_js[:start_idx + len(start_marker)] + json_str + worker_js[end_idx:]
updated_worker = updated_worker.replace("fast_elite_curated_v15", "fast_elite_curated_v16")

with open("cloudflare-worker/src/bundled_worker.js", "w", encoding="utf-8") as f:
    f.write(updated_worker)

print("Updated bundled_worker.js with 64 channels and cache rev fast_elite_curated_v16!")
