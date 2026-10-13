import json

with open("cloudflare-worker/src/index.js", "r", encoding="utf-8") as f:
    code = f.read()

with open("cloudflare-worker/src/fallback_channels.json", "r", encoding="utf-8") as f:
    channels = json.load(f)

import_line = 'import fallbackChannels from "./fallback_channels.json" with { type: "json" };'
inlined = f"const fallbackChannels = {json.dumps(channels, ensure_ascii=False)};"

bundle = code.replace(import_line, inlined)

with open("cloudflare-worker/src/bundled_worker.js", "w", encoding="utf-8") as f:
    f.write(bundle)

print(f"Bundled worker created: {len(bundle)} bytes, {len(channels)} fallback channels.")
