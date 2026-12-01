# Draws the app icon: a hard-edged ">" prompt and a gold five-armed asterisk, on navy.
# Run from the repo root: uv run --no-project --with pillow python app/bin/draw_icon.py
import math
from PIL import Image, ImageDraw

def draw(size, thickness=0.10):
    s = 8  # supersample, then scale down, for clean edges
    n = size * s
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # A full square: the nav paints the app colour behind the icon, so rounded corners would show it.
    d.rectangle([0, 0, n - 1, n - 1], fill=(15, 15, 35, 255))
    # ">" as one polygon: straight cuts and a sharp tip
    x0, x1, top, mid, bot, t = n * 0.16, n * 0.56, n * 0.30, n * 0.575, n * 0.85, n * thickness
    k = t * (x1 - x0) / (mid - top)  # keeps the arms the same thickness at the tip
    d.polygon([(x0, top), (x1, mid), (x0, bot), (x0, bot - t), (x1 - k, mid), (x0, top + t)], fill=(0, 204, 0, 255))
    # asterisk: five arms from the centre, square ends
    cx, cy, arm, w = n * 0.71, n * 0.31, n * 0.20, n * 0.075
    for i in range(5):
        a = i * 2 * math.pi / 5
        dx, dy = math.sin(a), -math.cos(a)
        px, py = -dy * w / 2, dx * w / 2
        ex, ey = cx + dx * arm, cy + dy * arm
        d.polygon([(cx + px, cy + py), (ex + px, ey + py), (ex - px, ey - py), (cx - px, cy - py)], fill=(255, 255, 102, 255))
    d.ellipse([cx - w / 2, cy - w / 2, cx + w / 2, cy + w / 2], fill=(255, 255, 102, 255))
    return img.resize((size, size), Image.LANCZOS)

for name, size in [("appIcon", 36), ("appIcon_2x", 72), ("appIconAlt", 36), ("appIconAlt_2x", 72)]:
    draw(size).save(f"app/static/{name}.png")
