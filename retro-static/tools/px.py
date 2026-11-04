"""Tiny pixel-art toolkit: layers, outlines, auto-shading, exact-palette GIF writer."""
from PIL import Image, ImageDraw
import math


def hexc(s, a=255):
    s = s.lstrip('#')
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)


def layer(w, h):
    return Image.new('RGBA', (w, h), (0, 0, 0, 0))


def outline(img, color, diag=False):
    """Paint `color` on every empty pixel touching a filled pixel."""
    w, h = img.size
    src = img.load()
    out = img.copy()
    dst = out.load()
    nb = [(1, 0), (-1, 0), (0, 1), (0, -1)]
    if diag:
        nb += [(1, 1), (-1, 1), (1, -1), (-1, -1)]
    for y in range(h):
        for x in range(w):
            if src[x, y][3]:
                continue
            for dx, dy in nb:
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3]:
                    dst[x, y] = color
                    break
    return out


def shade(img, ramp, dx=2, dy=2):
    """Auto-shade: ramp maps colour -> (shadow, highlight). Pixels near the lower
    right silhouette edge go to shadow, near the upper left to highlight."""
    w, h = img.size
    src = img.load()
    out = img.copy()
    dst = out.load()

    def empty(x, y):
        return not (0 <= x < w and 0 <= y < h) or src[x, y][3] == 0

    for y in range(h):
        for x in range(w):
            c = src[x, y]
            if c[3] == 0 or c not in ramp:
                continue
            lo, hi = ramp[c]
            if lo and empty(x + dx, y + dy):
                dst[x, y] = lo
            elif hi and empty(x - 1, y - 1):
                dst[x, y] = hi
    return out


def over(base, top, xy=(0, 0)):
    base.alpha_composite(top, xy)
    return base


def flip(img):
    return img.transpose(Image.FLIP_LEFT_RIGHT)


def scale(img, n):
    return img.resize((img.width * n, img.height * n), Image.NEAREST)


def thick_line(d, pts, width, fill):
    d.line(pts, fill=fill, width=width)
    r = width / 2
    for x, y in pts:
        d.ellipse((x - r, y - r, x + r, y + r), fill=fill)


def save_gif(frames, path, dur=100):
    """Write an animated GIF with one exact shared palette (index 0 = transparent)."""
    frames = [f.convert('RGBA') for f in frames]
    if isinstance(dur, (int, float)):
        dur = [int(dur)] * len(frames)
    hard = []
    for f in frames:
        a = f.getchannel('A').point(lambda v: 255 if v >= 128 else 0)
        g = f.copy()
        g.putalpha(a)
        hard.append(g)
    counts = {}
    for f in hard:
        for n, c in f.getcolors(1 << 24):
            if c[3]:
                k = c[:3]
                counts[k] = counts.get(k, 0) + n
    if len(counts) > 255:
        w, h = hard[0].size
        sheet = Image.new('RGB', (w, h * len(hard)))
        for i, f in enumerate(hard):
            bg = Image.new('RGBA', f.size, (0, 0, 0, 255))
            bg.alpha_composite(f)
            sheet.paste(bg.convert('RGB'), (0, i * h))
        q = sheet.quantize(colors=255, method=Image.MEDIANCUT, dither=Image.NONE)
        pal = q.getpalette()[:255 * 3]
        table = [tuple(pal[i:i + 3]) for i in range(0, len(pal), 3)]
    else:
        table = sorted(counts, key=lambda c: -counts[c])
    idx = {c: i + 1 for i, c in enumerate(table)}
    cache = {}

    def nearest(c):
        if c in idx:
            return idx[c]
        if c not in cache:
            cache[c] = 1 + min(range(len(table)), key=lambda i: sum((a - b) ** 2 for a, b in zip(table[i], c)))
        return cache[c]

    flat = [0, 0, 0]
    for c in table:
        flat += list(c)
    flat += [0] * (768 - len(flat))
    out = []
    for f in hard:
        data = [0 if p[3] == 0 else nearest(p[:3]) for p in f.getdata()]
        p = Image.new('P', f.size)
        p.putpalette(flat)
        p.putdata(data)
        out.append(p)
    out[0].save(path, save_all=True, append_images=out[1:], duration=dur, loop=0,
                transparency=0, disposal=2, optimize=False)


def bayer4():
    return [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def dither_gradient(w, h, stops):
    """Vertical banded gradient with ordered dithering. stops=[(pos,color),...]"""
    img = Image.new('RGBA', (w, h))
    px = img.load()
    B = bayer4()
    for y in range(h):
        t = y / max(1, h - 1)
        for i in range(len(stops) - 1):
            if stops[i][0] <= t <= stops[i + 1][0]:
                a, b = stops[i], stops[i + 1]
                u = (t - a[0]) / max(1e-6, b[0] - a[0])
                break
        for x in range(w):
            px[x, y] = b[1] if u > (B[y % 4][x % 4] + .5) / 16 else a[1]
    return img
