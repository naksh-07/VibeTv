import urllib.request
import os
import subprocess
import re

headers = {"User-Agent": "Mozilla/5.0"}

def fetch(url):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read().decode("utf-8", errors="replace")

def download(url, out_path):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=10) as r:
        with open(out_path, "wb") as f:
            f.write(r.read())

# Base host
base_host = "http://live.balajibroadband.com:3500"

# Travelxp master manifest
m_text = fetch("http://live.balajibroadband.com:3500/live/562.m3u8")

# Find a variant playlist (e.g. 720p or 1080p)
variant_path = None
for line in m_text.splitlines():
    if line.startswith("/render.m3u8"):
        variant_path = line
        break

print("Variant playlist path:", variant_path)
v_text = fetch(base_host + variant_path)
print("Variant playlist first 15 lines:")
print("\n".join(v_text.splitlines()[:15]))

# Find alternate audio URI
alt_audio_path = None
for line in m_text.splitlines():
    if 'TYPE=AUDIO' in line and 'URI="' in line:
        m = re.search(r'URI="([^"]+)"', line)
        if m:
            alt_audio_path = m.group(1)
            print("Found alt audio:", line)
            break

if alt_audio_path:
    a_text = fetch(base_host + alt_audio_path)
    print("Alt audio playlist first 15 lines:")
    print("\n".join(a_text.splitlines()[:15]))
