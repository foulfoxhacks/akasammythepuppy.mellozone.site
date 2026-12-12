"""Builds Gumroad cover / thumbnail / gallery images as PNG + layered PSD.
python compose_promo.py <renders_dir> <out_dir>"""
import math, os, struct, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

R, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.join(OUT, "PSD"), exist_ok=True)
F = "C:/Windows/Fonts/"
def font(name, size): return ImageFont.truetype(F + name, size)
SERIF_B, SERIF, SCRIPT, SANS, SANS_B = "georgiab.ttf", "georgia.ttf", "Gabriola.ttf", "segoeui.ttf", "segoeuib.ttf"
GOLD_TOP, GOLD_BOT = (255, 226, 140), (214, 146, 48)
LAV = (214, 196, 255)
VERSION = "v1.0.1"

# ------------------------------------------------------------------ PSD writer (raw, layered)
def write_psd(path, size, layers):
    W, H = size
    def pascal(name):
        b = name.encode("latin-1", "replace")[:255]
        s = bytes([len(b)]) + b
        return s + b"\0" * ((4 - len(s) % 4) % 4)
    def luni(name):
        u = name.encode("utf-16-be")
        d = struct.pack(">I", len(name)) + u
        if len(d) % 2: d += b"\0"
        return b"8BIMluni" + struct.pack(">I", len(d)) + d
    recs, data = b"", b""
    for name, img in layers:
        img = img.convert("RGBA")
        bbox = img.getchannel("A").getbbox() or (0, 0, 1, 1)
        crop = img.crop(bbox)
        l, t, r, b = bbox
        chans = [(-1, crop.getchannel("A")), (0, crop.getchannel("R")), (1, crop.getchannel("G")), (2, crop.getchannel("B"))]
        rec = struct.pack(">iiii", t, l, b, r) + struct.pack(">H", 4)
        for cid, ch in chans:
            raw = ch.tobytes()
            rec += struct.pack(">hI", cid, len(raw) + 2)
            data += struct.pack(">H", 0) + raw
        extra = struct.pack(">I", 0) + struct.pack(">I", 0) + pascal(name) + luni(name)
        rec += b"8BIMnorm" + bytes([255, 0, 8, 0]) + struct.pack(">I", len(extra)) + extra
        recs += rec
    info = struct.pack(">h", -len(layers)) + recs + data   # negative: first alpha = merged transparency
    if len(info) % 2: info += b"\0"
    layer_info = struct.pack(">I", len(info)) + info
    lmi = layer_info + struct.pack(">I", 0)
    flat = Image.new("RGBA", size, (0, 0, 0, 0))
    for _, img in layers: flat = Image.alpha_composite(flat, img.convert("RGBA"))
    with open(path, "wb") as f:
        f.write(b"8BPS" + struct.pack(">H", 1) + b"\0" * 6 + struct.pack(">HIIHH", 4, H, W, 8, 3))
        f.write(struct.pack(">I", 0) + struct.pack(">I", 0))
        f.write(struct.pack(">I", len(lmi)) + lmi)
        f.write(struct.pack(">H", 0))
        for c in "RGBA": f.write(flat.getchannel(c).tobytes())
    return flat

# ------------------------------------------------------------------ helpers
def blank(size): return Image.new("RGBA", size, (0, 0, 0, 0))

def background(size, c1=(52, 30, 86), c2=(10, 6, 20), center=(0.62, 0.45)):
    W, H = size
    cx, cy = W * center[0], H * center[1]
    maxd = math.hypot(max(cx, W - cx), max(cy, H - cy))
    grad = Image.radial_gradient("L").resize((512, 512))
    img = Image.new("RGBA", size, c2 + (255,))
    g = Image.radial_gradient("L").resize((int(maxd * 2), int(maxd * 2)))
    mask = ImageChops.invert(g)
    layer = Image.new("RGBA", g.size, c1 + (255,))
    img.paste(layer, (int(cx - maxd), int(cy - maxd)), mask)
    # subtle noise-free vignette
    return img

def glow(size, center, radius, color=(255, 190, 90), alpha=150):
    W, H = size
    g = blank(size); d = ImageDraw.Draw(g)
    cx, cy = center
    d.ellipse((cx - radius, cy - radius * 0.8, cx + radius, cy + radius * 0.8), fill=color + (alpha,))
    return g.filter(ImageFilter.GaussianBlur(radius * 0.45))

def rainbow_bar(size, y, h, x0=0, x1=None, alpha=255):
    W, H = size; x1 = x1 or W
    cols = [(228, 3, 3), (255, 140, 0), (255, 237, 0), (0, 128, 38), (0, 77, 255), (117, 7, 135)]
    g = blank(size); d = ImageDraw.Draw(g)
    seg = (x1 - x0) / len(cols)
    for i, c in enumerate(cols):
        d.rectangle((x0 + i * seg, y, x0 + (i + 1) * seg, y + h), fill=c + (alpha,))
    return g

def place(size, img_path, box, shadow=True):
    """Fit an RGBA render into box=(x,y,w,h) keeping aspect, cropped to its content."""
    im = Image.open(img_path).convert("RGBA")
    im = im.crop(im.getchannel("A").getbbox())
    x, y, w, h = box
    s = min(w / im.width, h / im.height)
    im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
    layer = blank(size)
    layer.alpha_composite(im, (int(x + (w - im.width) / 2), int(y + (h - im.height) / 2)))
    return layer

def shadow_of(layer, offset=(0, 18), blur=22, alpha=170):
    a = layer.getchannel("A").point(lambda v: v * alpha // 255)
    sh = Image.new("RGBA", layer.size, (0, 0, 0, 0)); sh.putalpha(a)
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    out = blank(layer.size); out.alpha_composite(sh, offset)
    return out

def text(size, s, fnt, xy, fill=(255, 255, 255), anchor="la", gradient=None, spacing=0, shadow=True):
    W, H = size
    mask = Image.new("L", size, 0); d = ImageDraw.Draw(mask)
    if spacing:
        # manual letter spacing
        widths = [d.textlength(ch, font=fnt) + spacing for ch in s]
        total = sum(widths) - spacing
        x, y = xy
        if anchor[0] == "m": x -= total / 2
        elif anchor[0] == "r": x -= total
        for ch, wdt in zip(s, widths):
            d.text((x, y), ch, font=fnt, fill=255, anchor="l" + anchor[1]); x += wdt
    else:
        d.text(xy, s, font=fnt, fill=255, anchor=anchor)
    if gradient:
        bb = mask.getbbox() or (0, 0, 1, 1)
        col = Image.new("RGBA", size)
        top, bot = gradient
        gl = Image.linear_gradient("L").resize((1, bb[3] - bb[1] + 1))
        strip = Image.new("RGBA", (1, bb[3] - bb[1] + 1))
        for yy in range(strip.height):
            t = gl.getpixel((0, yy)) / 255
            strip.putpixel((0, yy), tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)) + (255,))
        col.paste(strip.resize((W, strip.height)), (0, bb[1]))
    else:
        col = Image.new("RGBA", size, fill + (255,))
    layer = blank(size); layer.paste(col, (0, 0), mask)
    if shadow:
        sh = Image.new("RGBA", size, (0, 0, 0, 0)); sh.putalpha(mask.point(lambda v: v * 160 // 255))
        sh = sh.filter(ImageFilter.GaussianBlur(4))
        out = blank(size); out.alpha_composite(sh, (0, 3)); out.alpha_composite(layer)
        return out
    return layer

def pill(size, box, fill=(255, 200, 100, 34), outline=(255, 200, 100, 150), r=None):
    g = blank(size); d = ImageDraw.Draw(g)
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, radius=r or (y1 - y0) // 2, fill=fill, outline=outline, width=2)
    return g

def save(name, size, layers):
    flat = write_psd(os.path.join(OUT, "PSD", name + ".psd"), size, layers)
    flat.convert("RGB").save(os.path.join(OUT, name + ".png"), optimize=True)
    print("wrote", name)

def rp(n): return os.path.join(R, n + ".png")

# ------------------------------------------------------------------ 1. Cover 1280x720
S = (1280, 720)
crown = place(S, rp("hero_gold"), (560, 70, 700, 560))
L = [("Background", background(S)),
     ("Gold Glow", glow(S, (910, 360), 330)),
     ("Crown Shadow", shadow_of(crown)),
     ("Crown", crown),
     ("Title", text(S, "LAUREL", font(SERIF_B, 92), (70, 150), gradient=(GOLD_TOP, GOLD_BOT), spacing=8)),
     ("Title 2", text(S, "CROWN", font(SERIF_B, 92), (70, 250), gradient=(GOLD_TOP, GOLD_BOT), spacing=8)),
     ("By Sammy", text(S, "by Sammy", font(SCRIPT, 54), (76, 352), fill=LAV)),
     ("Tagline", text(S, "VRChat avatar accessory", font(SANS, 26), (78, 430), fill=(235, 228, 245))),
     ]
tags = ["VRCFury", "AudioLink", "Color Picker", "Glow", "Size Slider", "Auto-Fit"]
x, y = 76, 480
for t in tags:
    f = font(SANS_B, 19); w = ImageDraw.Draw(blank((1, 1))).textlength(t, font=f) + 30
    if x + w > 600: x, y = 76, y + 46
    L.append(("Tag " + t, pill(S, (x, y, x + w, y + 36))))
    L.append(("Tag Text " + t, text(S, t, f, (x + w / 2, y + 18), fill=(255, 226, 160), anchor="mm", shadow=False)))
    x += w + 10
L += [("Pride Bar", rainbow_bar(S, 712, 8)),
      ("Footer", text(S, "Follow My Developer Projects: FoulFoxHacks   \u2022   " + VERSION, font(SANS, 18), (78, 660), fill=(190, 178, 215)))]
save("Cover_1280x720", S, L)

# ------------------------------------------------------------------ 2. Thumbnail 600x600
S = (600, 600)
crown = place(S, rp("hero_gold"), (40, 70, 520, 360))
save("Thumbnail_600x600", S, [
    ("Background", background(S, center=(0.5, 0.42))),
    ("Gold Glow", glow(S, (300, 250), 220)),
    ("Crown Shadow", shadow_of(crown, blur=16)),
    ("Crown", crown),
    ("Title", text(S, "LAUREL CROWN", font(SERIF_B, 54), (300, 470), gradient=(GOLD_TOP, GOLD_BOT), anchor="mm", spacing=4)),
    ("By Sammy", text(S, "by Sammy", font(SCRIPT, 40), (300, 528), fill=LAV, anchor="mm")),
    ("Pride Bar", rainbow_bar(S, 592, 8)),
])

# ------------------------------------------------------------------ 3. Gallery: colors
S = (1280, 720)
L = [("Background", background(S, center=(0.5, 0.5))),
     ("Heading", text(S, "ANY COLOR YOU WANT", font(SERIF_B, 50), (640, 70), gradient=(GOLD_TOP, GOLD_BOT), anchor="mm", spacing=4)),
     ("Subheading", text(S, "In-game color picker  \u2022  rainbow cycle  \u2022  set your own default", font(SANS, 22), (640, 118), fill=(225, 215, 240), anchor="mm"))]
cells = [("hero_gold", "Gold"), ("var_rose", "Rose"), ("var_violet", "Violet"), ("var_emerald", "Emerald"),
         ("var_sapphire", "Sapphire"), ("var_silver", "Silver"), ("rainbow", "Rainbow"), ("glow_rainbow", "Rainbow + Glow")]
cw, ch = 300, 250
for i, (f, label) in enumerate(cells):
    cx, cy = 40 + (i % 4) * 302, 160 + (i // 4) * 270
    L.append(("Card " + label, pill(S, (cx + 6, cy, cx + cw - 6, cy + ch), fill=(255, 255, 255, 14), outline=(255, 210, 120, 70), r=18)))
    c = place(S, rp(f), (cx + 18, cy + 10, cw - 36, ch - 60))
    L.append((label, c))
    L.append(("Label " + label, text(S, label, font(SANS_B, 22), (cx + cw / 2, cy + ch - 26), fill=(255, 230, 170), anchor="mm")))
L.append(("Pride Bar", rainbow_bar(S, 712, 8)))
save("Gallery_1_Colors", S, L)

# ------------------------------------------------------------------ 4. Gallery: glow & audiolink
L = [("Background", background(S, c1=(40, 22, 70), center=(0.5, 0.55))),
     ("Heading", text(S, "GLOW + AUDIOLINK", font(SERIF_B, 50), (640, 70), gradient=(GOLD_TOP, GOLD_BOT), anchor="mm", spacing=4)),
     ("Subheading", text(S, "Glow slider in your radial menu. In AudioLink worlds the leaves pulse to the music, base to tip.", font(SANS, 21), (640, 118), fill=(225, 215, 240), anchor="mm"))]
g1 = place(S, rp("glow_gold"), (40, 150, 600, 470)); g2 = place(S, rp("glow_rainbow"), (640, 150, 600, 470))
L += [("Glow Halo Left", glow(S, (340, 400), 260, alpha=110)), ("Glow Gold", g1),
      ("Glow Halo Right", glow(S, (940, 400), 260, (200, 140, 255), alpha=110)), ("Glow Rainbow", g2),
      ("Caption Left", text(S, "Gold glow", font(SANS_B, 24), (340, 650), fill=(255, 230, 170), anchor="mm")),
      ("Caption Right", text(S, "Rainbow + AudioLink", font(SANS_B, 24), (940, 650), fill=(255, 230, 170), anchor="mm")),
      ("Pride Bar", rainbow_bar(S, 712, 8))]
save("Gallery_2_Glow_AudioLink", S, L)

# ------------------------------------------------------------------ 5. Gallery: features / easy setup
L = [("Background", background(S, center=(0.75, 0.5))),
     ("Gold Glow", glow(S, (960, 380), 300, alpha=110))]
side = place(S, rp("hero_gold"), (700, 150, 540, 440))
L += [("Crown Shadow", shadow_of(side)), ("Crown", side),
      ("Heading", text(S, "FITS ANY AVATAR", font(SERIF_B, 50), (70, 80), gradient=(GOLD_TOP, GOLD_BOT), spacing=4))]
feats = [("Auto-Fit", "Measures your avatar's head and sizes the crown for you"),
         ("Config Window", "Tools > FoulFoxHacks > Laurel Crown Config"),
         ("Fine Tune", "Position, tilt, size, width, depth, leaf height"),
         ("VRCFury", "Drag & drop install, no manual animator setup"),
         ("Radial Menu", "On/Off, Size, Color, Glow, AudioLink, Rainbow"),
         ("Lightweight", "~4.6k tris, 1 material, 27 bits (or less)")]
for i, (h, d) in enumerate(feats):
    y = 170 + i * 82
    L.append(("Bullet " + h, text(S, "\u2766", font("seguisym.ttf", 30), (72, y), fill=(255, 200, 100))))
    L.append(("Feature " + h, text(S, h, font(SANS_B, 26), (116, y - 2), fill=(255, 232, 175))))
    L.append(("Feature Desc " + h, text(S, d, font(SANS, 19), (116, y + 34), fill=(215, 205, 235), shadow=False)))
L += [("Footer", text(S, "Laurel Crown by Sammy  \u2022  FoulFoxHacks  \u2022  " + VERSION, font(SANS, 18), (70, 676), fill=(190, 178, 215))),
      ("Pride Bar", rainbow_bar(S, 712, 8))]
save("Gallery_3_Features", S, L)
