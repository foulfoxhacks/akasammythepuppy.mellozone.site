"""Generates the chew toy's textures and squeak sound (all original, procedural).

Usage: python -I gen_textures_audio.py <VRChat-ChewToy folder>
"""
import sys, wave
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

OUT = Path(sys.argv[1])
SIZE = 1024
rng = np.random.default_rng(1337)


def tileable_noise(size, scale, seed):
    """Smooth tileable value noise via FFT-filtered white noise."""
    r = np.random.default_rng(seed).standard_normal((size, size))
    f = np.fft.fftfreq(size)
    fx, fy = np.meshgrid(f, f)
    k = np.exp(-(fx**2 + fy**2) * (scale**2))
    n = np.real(np.fft.ifft2(np.fft.fft2(r) * k))
    return (n - n.min()) / (n.max() - n.min())


def base_color():
    """White minky plush with teal / grey polka dots (tileable)."""
    yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
    img = np.ones((SIZE, SIZE, 3), np.float32) * np.array([0.95, 0.96, 0.97])
    palette = [
        (0.47, 0.80, 0.76), (0.62, 0.87, 0.84),   # teal / light mint
        (0.47, 0.47, 0.47), (0.62, 0.62, 0.62),   # mid / light grey
        (0.30, 0.29, 0.28),                        # dark grey
    ]
    dots = []
    for _ in range(4000):
        if len(dots) >= 34:
            break
        r = rng.uniform(32, 110)
        c = rng.uniform(0, SIZE, 2)
        ok = True
        for (d, dr, _) in dots:  # wrap-around spacing so the texture tiles
            delta = np.abs(c - d)
            delta = np.minimum(delta, SIZE - delta)
            if np.hypot(*delta) < r + dr + 14:
                ok = False
                break
        if ok:
            dots.append((c, r, palette[rng.integers(len(palette))]))
    for (c, r, col) in dots:
        dx = np.abs(xx - c[0]); dx = np.minimum(dx, SIZE - dx)
        dy = np.abs(yy - c[1]); dy = np.minimum(dy, SIZE - dy)
        d = np.hypot(dx, dy)
        a = np.clip((r - d) / 6.0, 0, 1)[..., None]     # soft fuzzy edge
        img = img * (1 - a) + np.array(col) * a
    fuzz = tileable_noise(SIZE, 260, 7)[..., None]
    img *= 0.92 + 0.08 * fuzz
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))


def normal_map():
    """Fine plush-fur normal map, tileable, OpenGL (+Y) convention."""
    h = tileable_noise(SIZE, 380, 11) * 0.7 + tileable_noise(SIZE, 60, 12) * 0.3
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 4.0
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 4.0
    n = np.dstack([-gx, gy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8))


def metallic_smoothness():
    """R = metallic (0, fabric), A = smoothness (low, slight variation)."""
    s = 0.12 + 0.06 * tileable_noise(SIZE, 200, 21)
    rgba = np.zeros((SIZE, SIZE, 4), np.float32)
    rgba[..., 3] = s
    return Image.fromarray((rgba * 255).astype(np.uint8), "RGBA")


def squeak():
    """Two-part rubber squeak ("squee-ak"): pitched glide + reedy harmonics + breath."""
    sr = 44100
    parts = [(0.17, 1450, 2350), (0.13, 2200, 1500)]
    out = []
    for i, (dur, f0, f1) in enumerate(parts):
        n = int(sr * dur)
        t = np.arange(n) / sr
        glide = f0 + (f1 - f0) * (t / dur) ** 0.6
        vib = 1 + 0.025 * np.sin(2 * np.pi * 38 * t)          # rubbery wobble
        phase = 2 * np.pi * np.cumsum(glide * vib) / sr
        tone = (np.sin(phase) + 0.45 * np.sin(2 * phase) + 0.2 * np.sin(3 * phase)
                + 0.08 * np.sin(5 * phase))
        breath = np.random.default_rng(40 + i).standard_normal(n) * 0.06
        env = np.minimum(1, t / 0.012) * np.minimum(1, (dur - t) / 0.03)
        env *= 0.85 + 0.15 * np.sin(np.pi * t / dur)
        out.append((tone + breath) * env)
        out.append(np.zeros(int(sr * 0.012)))
    sig = np.concatenate(out)
    sig = sig / np.max(np.abs(sig)) * 0.8
    pcm = (sig * 32767).astype("<i2")
    path = OUT / "Audio" / "ChewToy_Squeak.wav"
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    return len(sig) / sr


def icons():
    """128px expression-menu icons: toy, chewing, squeak, volume."""
    from PIL import ImageDraw
    d = OUT / "Textures" / "Icons"
    d.mkdir(parents=True, exist_ok=True)
    W, teal, grey = (255, 255, 255, 255), (110, 205, 192, 255), (120, 120, 120, 255)

    def canvas():
        im = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        return im, ImageDraw.Draw(im)

    def bone(dr, cx, cy, s, fill):
        dr.rounded_rectangle([cx - 120 * s, cy - 38 * s, cx + 120 * s, cy + 38 * s], 30 * s, fill=fill)
        for sx in (-1, 1):
            for sy in (-1, 1):
                x, y = cx + sx * 130 * s, cy + sy * 45 * s
                dr.ellipse([x - 62 * s, y - 62 * s, x + 62 * s, y + 62 * s], fill=fill)

    def save(im, name):
        im.resize((128, 128), Image.LANCZOS).save(d / name)

    im, dr = canvas(); bone(dr, 256, 256, 1.0, W)
    for (x, y, c) in [(200, 230, teal), (300, 280, grey), (150, 290, grey), (360, 215, teal)]:
        dr.ellipse([x - 22, y - 22, x + 22, y + 22], fill=c)
    save(im, "Icon_Toy.png")

    im, dr = canvas(); bone(dr, 256, 256, 0.8, W)
    for y0, sgn in ((110, 1), (402, -1)):  # teeth top and bottom
        for i in range(5):
            x = 96 + i * 80
            dr.polygon([(x, y0), (x + 80, y0), (x + 40, y0 + sgn * 70)], fill=teal)
    save(im, "Icon_Chew.png")

    im, dr = canvas()
    dr.polygon([(90, 200), (170, 200), (270, 110), (270, 402), (170, 312), (90, 312)], fill=W)
    for r in (70, 130):
        dr.arc([270 - r + 40, 256 - r, 270 + r + 40, 256 + r], -45, 45, fill=teal, width=26)
    save(im, "Icon_Squeak.png")

    im, dr = canvas()
    dr.ellipse([96, 96, 416, 416], outline=W, width=34)
    dr.pieslice([140, 140, 372, 372], 135, 330, fill=teal)
    dr.line([256, 256, 360, 190], fill=W, width=30)
    save(im, "Icon_Volume.png")

    im, dr = canvas(); bone(dr, 256, 256, 0.9, teal)
    save(im, "Icon_ChewToyMenu.png")

    im, dr = canvas()  # open hand reaching for a small bone
    dr.rounded_rectangle([150, 230, 330, 430], 60, fill=W)              # palm
    for i, (x, top) in enumerate([(150, 120), (195, 90), (240, 95), (285, 125)]):
        dr.rounded_rectangle([x, top, x + 40, 280], 20, fill=W)        # fingers
    dr.rounded_rectangle([300, 270, 400, 320], 25, fill=W)              # thumb
    bone(dr, 360, 420, 0.32, teal)
    save(im, "Icon_Grab.png")


if __name__ == "__main__":
    icons()
    for d in ("Textures", "Audio"):
        (OUT / d).mkdir(parents=True, exist_ok=True)
    base_color().save(OUT / "Textures" / "BaseColor.png")
    normal_map().save(OUT / "Textures" / "Normal.png")
    metallic_smoothness().save(OUT / "Textures" / "MetallicSmoothness.png")
    print("squeak seconds:", round(squeak(), 3))
