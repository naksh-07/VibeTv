import json

with open("cloudflare-worker/src/index.js", "r", encoding="utf-8") as f:
    code = f.read()

with open("cloudflare-worker/src/fallback_channels.json", "r", encoding="utf-8") as f:
    channels = json.load(f)

with open("cloudflare-worker/src/epg_lineups.js", "r", encoding="utf-8") as f:
    lineups_code = f.read()

# Inline fallback_channels.json
import_fb_line = 'import fallbackChannels from "./fallback_channels.json" with { type: "json" };'
inlined_fb = f"const fallbackChannels = {json.dumps(channels, ensure_ascii=False)};"
code = code.replace(import_fb_line, inlined_fb)

# Inline epg_lineups.js
import_lineups_line = 'import { JIO_CHANNEL_MAP, PLUTO_CHANNEL_MAP, CHANNEL_LINEUPS, GENRE_LINEUPS } from "./epg_lineups.js";'
# Strip export keywords from lineups code so they are top-level constants in bundled file
clean_lineups_code = lineups_code.replace("export const ", "const ")
code = code.replace(import_lineups_line, clean_lineups_code)

with open("cloudflare-worker/src/bundled_worker.js", "w", encoding="utf-8") as f:
    f.write(code)

print(f"Bundled self-contained worker created: {len(code)} bytes, {len(channels)} channels.")
