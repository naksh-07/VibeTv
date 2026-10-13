import re
import json

raw_output_path = r"C:\Users\Suraj\.gemini\antigravity\brain\83d9198d-0d00-4014-ae6f-c5468914da5b\.system_generated\steps\638\output.txt"
with open(raw_output_path, "r", encoding="utf-8", errors="ignore") as f:
    content = f.read()

lines = content.splitlines()
boundary = lines[0].strip()

# Find index.js part
start_marker = 'Content-Disposition: form-data; name="index.js"'
idx = content.find(start_marker)
if idx == -1:
    print("Could not find start marker")
    exit(1)

body_start = content.find("\n\n", idx)
if body_start == -1:
    body_start = content.find("\r\n\r\n", idx)
    body_start += 4
else:
    body_start += 2

body_end = content.find(boundary, body_start)
script = content[body_start:body_end].strip()

# Now find fallback_channels_default in script
start_fb = script.find("// src/fallback_channels.json\nvar fallback_channels_default = [")
if start_fb == -1:
    start_fb = script.find("// src/fallback_channels.json\r\nvar fallback_channels_default = [")

end_fb = script.find(";\n\n// src/index.js", start_fb)
if end_fb == -1:
    end_fb = script.find(";\r\n\r\n// src/index.js", start_fb)

print(f"Fallback channels slice: {start_fb} to {end_fb}")

with open("dist/master_catalog.json", "r", encoding="utf-8") as f:
    curated_channels = json.load(f)

new_fb_code = f"// src/fallback_channels.json\nvar fallback_channels_default = {json.dumps(curated_channels, indent=2, ensure_ascii=False)}"

updated_script = script[:start_fb] + new_fb_code + script[end_fb:]
print(f"Original script length: {len(script)} bytes")
print(f"Updated script length: {len(updated_script)} bytes")

with open("cloudflare-worker/src/bundled_worker.js", "w", encoding="utf-8") as f:
    f.write(updated_script)

print("[OK] Created cloudflare-worker/src/bundled_worker.js")
