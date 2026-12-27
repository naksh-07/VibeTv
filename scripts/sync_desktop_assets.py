"""Sync exact VibeTV Mobile v2.5.1 assets into desktop/ with zero redrawing:
1. Convert all app/src/mobile/res/drawable/ic_*.xml vector drawables -> desktop/src/assets/icons/ic_*.svg
2. Copy all channels from app/src/main/assets/channels.json -> desktop/public/channels.json
3. Copy all app/src/mobile/assets/logos/*.png -> desktop/public/logos/
4. Render Concept A Broadcast V multi-size icon.ico (16/24/32/48/64/128/256), icon.png (512), and tray.png (64)
"""
import json
import os
import shutil
import xml.etree.ElementTree as ET
from xml.sax.saxutils import quoteattr
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PC_EXCLUDED_CHANNEL_IDS = {4611}  # Epic Bharat (PC-only exclusion)
SRC_DRAW = os.path.join(ROOT, "app", "src", "mobile", "res", "drawable")
SRC_LOGOS = os.path.join(ROOT, "app", "src", "mobile", "assets", "logos")
SRC_CHANNELS = os.path.join(ROOT, "app", "src", "main", "assets", "channels.json")

DESK = os.path.join(ROOT, "desktop")
OUT_ICONS = os.path.join(DESK, "src", "assets", "icons")
OUT_LOGOS = os.path.join(DESK, "public", "logos")
OUT_PUBLIC = os.path.join(DESK, "public")
OUT_TAURI_ICONS = os.path.join(DESK, "src-tauri", "icons")

for d in (OUT_ICONS, OUT_LOGOS, OUT_PUBLIC, OUT_TAURI_ICONS):
    os.makedirs(d, exist_ok=True)

ANDROID_NS = "{http://schemas.android.com/apk/res/android}"


def android_color_to_css(val: str) -> str:
    if not val:
        return "none"
    v = val.strip()
    if v.startswith("#") and len(v) == 9:
        a = int(v[1:3], 16)
        r, g, b = v[3:5], v[5:7], v[7:9]
        if a == 0:
            return "none"
        if a == 255:
            return f"#{r}{g}{b}"
        return f"rgba({int(r,16)},{int(g,16)},{int(b,16)},{a/255:.3f})"
    return v


def convert_vector_to_svg(xml_path: str, svg_path: str):
    tree = ET.parse(xml_path)
    root = tree.getroot()
    vw = root.attrib.get(f"{ANDROID_NS}viewportWidth", "24")
    vh = root.attrib.get(f"{ANDROID_NS}viewportHeight", "24")
    svg_paths = []
    for elem in root.iter():
        if elem.tag.endswith("path"):
            d = elem.attrib.get(f"{ANDROID_NS}pathData", "")
            fill = android_color_to_css(elem.attrib.get(f"{ANDROID_NS}fillColor", "#00000000"))
            stroke = android_color_to_css(elem.attrib.get(f"{ANDROID_NS}strokeColor", ""))
            sw = elem.attrib.get(f"{ANDROID_NS}strokeWidth", "")
            cap = elem.attrib.get(f"{ANDROID_NS}strokeLineCap", "")
            join = elem.attrib.get(f"{ANDROID_NS}strokeLineJoin", "")
            attrs = [f"d={quoteattr(d)}", f"fill={quoteattr(fill)}"]
            if stroke and stroke != "none":
                attrs.append(f"stroke={quoteattr(stroke)}")
            if sw:
                attrs.append(f"stroke-width={quoteattr(sw)}")
            if cap:
                attrs.append(f"stroke-linecap={quoteattr(cap)}")
            if join:
                attrs.append(f"stroke-linejoin={quoteattr(join)}")
            svg_paths.append(f'  <path {" ".join(attrs)} />')
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox={quoteattr(f"0 0 {vw} {vh}")} width={quoteattr(vw)} height={quoteattr(vh)}>\n'
        + "\n".join(svg_paths)
        + "\n</svg>\n"
    )
    with open(svg_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(svg)


def draw_capsule(draw, p1, p2, width, color):
    draw.line([p1, p2], fill=color, width=int(round(width)), joint="curve")
    r = width / 2.0
    for px, py in (p1, p2):
        draw.ellipse([px - r, py - r, px + r, py + r], fill=color)


def render_brand_icon(size_px: int, squircle: bool = True, transparent_bg: bool = False) -> Image.Image:
    S = max(512, size_px * 4)
    sc = S / 108.0
    if transparent_bg:
        comp = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    else:
        bg = Image.new("RGBA", (S, S), (7, 7, 9, 255))
        bd = ImageDraw.Draw(bg)
        cx, cy = S * 0.5, S * (46.0 / 108.0)
        rad = S * (62.0 / 108.0)
        steps = 48
        for i in range(steps, 0, -1):
            t = i / steps
            r = rad * t
            if t <= 0.6:
                u = t / 0.6
                col = (int(30 + (14 - 30) * u), int(30 + (14 - 30) * u), int(36 + (18 - 36) * u), 255)
            else:
                u = (t - 0.6) / 0.4
                col = (int(14 + (7 - 14) * u), int(14 + (7 - 14) * u), int(18 + (9 - 18) * u), 255)
            bd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col)
        comp = bg

    fg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fg)
    if not transparent_bg:
        hr = 31.0 * sc
        fd.ellipse([54 * sc - hr, 54 * sc - hr, 54 * sc + hr, 54 * sc + hr],
                   outline=(255, 255, 255, 16), width=max(1, int(round(1.2 * sc))))
    sw = 9.8 * sc if not transparent_bg else 13.0 * sc
    if transparent_bg:
        draw_capsule(fd, (24 * sc, 28 * sc), (54 * sc, 78 * sc), sw, (255, 255, 255, 255))
        draw_capsule(fd, (54 * sc, 78 * sc), (84 * sc, 28 * sc), sw, (255, 255, 255, 255))
        dr = 9.5 * sc
        fd.ellipse([54 * sc - dr, 32 * sc - dr, 54 * sc + dr, 32 * sc + dr], fill=(255, 55, 95, 255))
    else:
        draw_capsule(fd, (35.5 * sc, 40.0 * sc), (54.0 * sc, 69.0 * sc), sw, (247, 247, 250, 255))
        draw_capsule(fd, (54.0 * sc, 69.0 * sc), (72.5 * sc, 40.0 * sc), sw, (247, 247, 250, 255))
        dr = 6.1 * sc
        fd.ellipse([54.0 * sc - dr, 40.5 * sc - dr, 54.0 * sc + dr, 40.5 * sc + dr], fill=(255, 55, 95, 255))

    out = Image.alpha_composite(comp, fg)
    if squircle and not transparent_bg:
        mask = Image.new("L", (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle([1, 1, S - 2, S - 2], radius=int(S * 0.225), fill=255)
        out.putalpha(mask)
    return out.resize((size_px, size_px), Image.Resampling.LANCZOS)


def main():
    # 1. Convert all 34 vector icons (skip launcher XMLs)
    count = 0
    for fn in sorted(os.listdir(SRC_DRAW)):
        if fn.startswith("ic_") and fn.endswith(".xml") and not fn.startswith("ic_launcher"):
            convert_vector_to_svg(
                os.path.join(SRC_DRAW, fn),
                os.path.join(OUT_ICONS, fn[:-4] + ".svg"),
            )
            count += 1
    print(f"Converted {count} vector icons -> {OUT_ICONS}")

    # 2. Copy channels.json & 21 bundled PNG logos
    with open(SRC_CHANNELS, "r", encoding="utf-8") as f:
        raw_channels = json.load(f)
    desktop_channels = [
        ch for ch in raw_channels
        if isinstance(ch, dict)
        and ch.get("id") not in PC_EXCLUDED_CHANNEL_IDS
        and str(ch.get("streamUrl", "")).startswith(("http://", "https://"))
    ]
    with open(os.path.join(OUT_PUBLIC, "channels.json"), "w", encoding="utf-8") as f:
        json.dump(desktop_channels, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"Synced {len(desktop_channels)} channels (excluded {len(raw_channels) - len(desktop_channels)}).")
    lcount = 0
    for fn in sorted(os.listdir(SRC_LOGOS)):
        if fn.endswith(".png"):
            shutil.copy2(os.path.join(SRC_LOGOS, fn), os.path.join(OUT_LOGOS, fn))
            lcount += 1
    print(f"Copied channels.json + {lcount} channel logos -> {OUT_PUBLIC}")

    # 3. Render Concept A Broadcast V icons for Tauri + Windows taskbar/tray
    master = render_brand_icon(512, squircle=True)
    master.save(os.path.join(OUT_TAURI_ICONS, "icon.png"))
    master.resize((128, 128), Image.Resampling.LANCZOS).save(os.path.join(OUT_TAURI_ICONS, "128x128.png"))
    master.resize((256, 256), Image.Resampling.LANCZOS).save(os.path.join(OUT_TAURI_ICONS, "128x128@2x.png"))
    master.resize((32, 32), Image.Resampling.LANCZOS).save(os.path.join(OUT_TAURI_ICONS, "32x32.png"))
    master.save(
        os.path.join(OUT_TAURI_ICONS, "icon.ico"),
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    master.resize((128, 128), Image.Resampling.LANCZOS).save(os.path.join(OUT_PUBLIC, "vibetv-icon.png"))
    # Crisp transparent tray icon (reads great on both dark & light Windows taskbars)
    tray = render_brand_icon(64, transparent_bg=True)
    tray.save(os.path.join(OUT_TAURI_ICONS, "tray.png"))
    print("Generated icon.ico, icon.png, 32x32/128x128/128x128@2x, tray.png")


if __name__ == "__main__":
    main()
