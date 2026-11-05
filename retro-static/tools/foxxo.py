"""Adopt-a-Foxxo: a generic pixel fox that visitors recolor on /adopt.   python tools/foxxo.py

Not Sammy: no glasses, chains, socks or mane. The sheet uses the same cell layout as sheet-sammy.png,
40x32: run 0-3, sit, blink, happy, flick, nap 0-1.

site/js/pet-embed.js recolors by exact color, so every color in FOX must stay distinct, and a change
here must be copied to the SOURCE table at the top of that file.
"""
import math
import os
import sys
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
from px import hexc, layer, outline, shade, thick_line, save_gif

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'site', 'img')

FOX = dict(
    fur=hexc('#d9622b'), fur_lo=hexc('#a8441c'), fur_hi=hexc('#ee8a4e'),
    belly=hexc('#fff0dc'), belly_lo=hexc('#e6c8a8'),
    mark=hexc('#fff8ee'), mark_lo=hexc('#ead8c4'),
    paws=hexc('#4a3040'), paws_lo=hexc('#33202c'),
    eyes=hexc('#3a2410'), line=hexc('#2a1208'),
    gear=hexc('#ff5a8a'), gear_lo=hexc('#c43a68'), gear_hi=hexc('#ff9ab8'),
)
# Colors that never change with the design.
WHITE = hexc('#ffffff')
TONGUE = hexc('#ff7f8e')
BLUSH = hexc('#ff9f8e')
GOLD = hexc('#ffd23f')

P = FOX
RAMP = {
    P['fur']: (P['fur_lo'], P['fur_hi']),
    P['belly']: (P['belly_lo'], None),
    P['mark']: (P['mark_lo'], None),
    P['paws']: (P['paws_lo'], None),
}

CELLS = ['r0', 'r1', 'r2', 'r3', 'sit', 'blink', 'happy', 'flick', 'z0', 'z1']
GEARS = ['bow', 'flower', 'hat', 'crown', 'scarf']


def finish(img):
    return outline(shade(img, RAMP, 1, 1), P['line'])


def tail(d, points, tip_from):
    """A fluffy tail along `points`, each (x, y, radius), with the last ones in the marking color."""
    for i, (x, y, r) in enumerate(points):
        d.ellipse((x - r, y - r, x + r, y + r), fill=P['mark'] if i >= tip_from else P['fur'])


def curve(x0, y0, x1, y1, bend, n=8, r0=1.5, r1=3.4):
    out = []
    for i in range(n):
        u = i / (n - 1)
        x = x0 + (x1 - x0) * u + math.sin(u * math.pi) * bend
        y = y0 + (y1 - y0) * u
        r = r0 + (r1 - r0) * math.sin(min(1, u * 1.25) * math.pi / 2)
        if u > .85:
            r *= .8
        out.append((x, y, r))
    return out


# ---------------------------------------------------------------- sitting, facing the viewer

HX, HY = 19, 14  # head center


def face(d, eye, mouth, ear=0):
    cx, cy = HX, HY
    for s in (-1, 1):
        lift = ear if s == 1 else 0
        d.polygon([(cx + s * 9, cy - 1), (cx + s * 9, cy - 11 + lift), (cx + s * 2, cy - 6)], fill=P['fur'])
        d.polygon([(cx + s * 8, cy - 3), (cx + s * 8, cy - 8 + lift), (cx + s * 4, cy - 6)], fill=P['mark'])
    d.ellipse((cx - 9, cy - 7, cx + 9, cy + 7), fill=P['fur'])
    for s in (-1, 1):
        d.polygon([(cx + s * 8, cy), (cx + s * 12, cy + 4), (cx + s * 8, cy + 5), (cx + s * 6, cy + 7)], fill=P['fur'])
        d.polygon([(cx + s * 8, cy + 1), (cx + s * 10, cy + 4), (cx + s * 7, cy + 5), (cx + s * 2, cy + 7)], fill=P['belly'])
    d.ellipse((cx - 6, cy + 1, cx + 6, cy + 7), fill=P['belly'])
    d.polygon([(cx - 5, cy - 2), (cx + 5, cy - 2), (cx + 1, cy + 3), (cx - 1, cy + 3)], fill=P['fur'])
    d.rectangle((cx - 1, cy + 2, cx + 1, cy + 3), fill=P['line'])
    if mouth == 'open':
        d.rectangle((cx - 1, cy + 5, cx + 1, cy + 6), fill=TONGUE)
        d.point((cx - 2, cy + 5), fill=P['line'])
        d.point((cx + 2, cy + 5), fill=P['line'])
    else:
        d.point((cx - 2, cy + 5), fill=P['line'])
        d.point((cx + 2, cy + 5), fill=P['line'])
        d.line((cx - 1, cy + 6, cx + 1, cy + 6), fill=P['line'])
    for s in (-1, 1):
        ex = cx + s * 5
        if eye == 'open':
            d.rectangle((ex - 1, cy - 2, ex + 1, cy + 1), fill=P['eyes'])
            d.point((ex - 1, cy - 2), fill=WHITE)
        elif eye == 'happy':
            d.line((ex - 2, cy, ex, cy - 2), fill=P['line'])
            d.line((ex, cy - 2, ex + 2, cy), fill=P['line'])
        else:
            d.line((ex - 2, cy, ex + 2, cy), fill=P['line'])
        d.point((ex + s * 2, cy + 3), fill=BLUSH)
        d.point((ex + s * 1, cy + 3), fill=BLUSH)


def sit(eye='open', mouth='smile', wag=0.0, ear=0):
    img = layer(40, 32)
    d = ImageDraw.Draw(img)
    cx = HX
    tail(d, curve(cx + 5, 28, cx + 12 + wag, 15, 3 + wag), 5)
    # body
    d.ellipse((cx - 7, 19, cx + 7, 31), fill=P['fur'])
    # chest fluff
    d.polygon([(cx - 4, 20), (cx + 4, 20), (cx + 3, 26), (cx, 29), (cx - 3, 26)], fill=P['belly'])
    # front legs
    for s in (-1, 1):
        d.rectangle((cx + s * 4 - 1, 25, cx + s * 4 + 1, 29), fill=P['paws'])
        d.ellipse((cx + s * 4 - 3, 28, cx + s * 4 + 2, 31), fill=P['paws'])
    face(d, eye, mouth, ear)
    return finish(img)


# ---------------------------------------------------------------- running, facing right

def run(phase):
    img = layer(40, 32)
    d = ImageDraw.Draw(img)
    a = math.sin(phase * math.tau)
    b = math.cos(phase * math.tau)
    bob = round(-abs(b) * 1.5)
    tail(d, curve(11, 18 + bob, 1, 11 + bob - a * 2, -2, r1=3.2), 5)

    def leg(hip, swing, col, paw):
        k = swing * .95
        kx, ky = hip[0] + math.sin(k) * 4, hip[1] + math.cos(k) * 4
        fx, fy = kx + math.sin(k * 1.2) * 4, ky + math.cos(k * 1.2) * 4
        thick_line(d, [hip, (kx, ky)], 3, col)
        thick_line(d, [(kx, ky), (fx, fy)], 2, paw)

    # far legs
    leg((13, 21 + bob), -a, P['fur_lo'], P['paws_lo'])
    leg((23, 21 + bob), a, P['fur_lo'], P['paws_lo'])
    # body
    d.ellipse((9, 14 + bob, 27, 24 + bob), fill=P['fur'])
    d.ellipse((17, 19 + bob, 26, 25 + bob), fill=P['belly'])
    # near legs
    leg((12, 21 + bob), a, P['fur'], P['paws'])
    leg((24, 21 + bob), -a, P['fur'], P['paws'])
    # head
    hx, hy = 28, 12 + bob
    d.polygon([(hx - 6, hy - 2), (hx - 7, hy - 10), (hx - 1, hy - 5)], fill=P['fur'])
    d.polygon([(hx - 1, hy - 4), (hx + 1, hy - 10), (hx + 4, hy - 3)], fill=P['fur'])
    d.polygon([(hx, hy - 5), (hx + 1, hy - 8), (hx + 3, hy - 4)], fill=P['mark'])
    d.ellipse((hx - 7, hy - 6, hx + 5, hy + 6), fill=P['fur'])
    d.polygon([(hx, hy), (hx + 10, hy + 2), (hx + 9, hy + 4), (hx + 2, hy + 6), (hx - 5, hy + 5)], fill=P['belly'])
    d.polygon([(hx + 1, hy - 3), (hx + 10, hy + 1), (hx + 1, hy + 1)], fill=P['fur'])
    d.rectangle((hx + 9, hy, hx + 10, hy + 2), fill=P['line'])
    d.rectangle((hx + 2, hy - 2, hx + 4, hy), fill=P['eyes'])
    d.point((hx + 2, hy - 2), fill=WHITE)
    d.point((hx + 6, hy + 4), fill=P['line'])
    d.point((hx + 7, hy + 4), fill=P['line'])
    return finish(img)


# ---------------------------------------------------------------- napping

def nap(breath=0):
    img = layer(40, 32)
    d = ImageDraw.Draw(img)
    # body
    d.ellipse((8, 15 - breath, 34, 31), fill=P['fur'])
    # tail wrapped around the front
    tail(d, [(33 - i * 3.6, 27 + math.sin(i / 7 * 3) * 1.6, 2.2 + math.sin(i / 7 * math.pi) * 1.4) for i in range(8)], 5)
    # head on the paws
    cx, cy = 13, 21
    for s in (-1, 1):
        d.polygon([(cx + s * 7, cy - 2), (cx + s * 8, cy - 10), (cx + s * 2, cy - 6)], fill=P['fur'])
        d.polygon([(cx + s * 6, cy - 4), (cx + s * 7, cy - 8), (cx + s * 3, cy - 6)], fill=P['mark'])
    d.ellipse((cx - 8, cy - 7, cx + 8, cy + 6), fill=P['fur'])
    d.ellipse((cx - 6, cy, cx + 6, cy + 7), fill=P['belly'])
    d.polygon([(cx - 5, cy - 2), (cx + 5, cy - 2), (cx + 1, cy + 3), (cx - 1, cy + 3)], fill=P['fur'])
    d.rectangle((cx - 1, cy + 2, cx + 1, cy + 3), fill=P['line'])
    for s in (-1, 1):
        d.line((cx + s * 4 - 2, cy, cx + s * 4 + 2, cy), fill=P['line'])
        d.point((cx + s * 5, cy + 3), fill=BLUSH)
    return finish(img)


def cell(name):
    if name[0] == 'r':
        return run(int(name[1]) / 4)
    if name == 'sit':
        return sit()
    if name == 'blink':
        return sit(eye='blink', wag=-1)
    if name == 'happy':
        return sit(eye='happy', mouth='open', wag=2)
    if name == 'flick':
        return sit(wag=-3, ear=2)
    return nap(1 if name == 'z1' else 0)


# ---------------------------------------------------------------- things to wear

def anchor(name):
    """Where the top of the head is, plus the view: 'front', 'side' or 'nap'."""
    if name[0] == 'r':
        phase = int(name[1]) / 4
        return 28, 12 + round(-abs(math.cos(phase * math.tau)) * 1.5), 'side'
    if name[0] == 'z':
        return 13, 21, 'nap'
    return HX, HY, 'front'


def bow(d, x, y):
    d.polygon([(x, y), (x - 4, y - 2), (x - 4, y + 3)], fill=P['gear'])
    d.polygon([(x, y), (x + 4, y - 2), (x + 4, y + 3)], fill=P['gear'])
    d.point((x - 3, y), fill=P['gear_hi'])
    d.point((x + 3, y), fill=P['gear_hi'])
    d.rectangle((x - 1, y - 1, x + 1, y + 1), fill=P['gear_lo'])


def flower(d, x, y):
    for dx, dy in ((0, -2), (2, 0), (0, 2), (-2, 0)):
        d.rectangle((x + dx - 1, y + dy - 1, x + dx + 1, y + dy + 1), fill=P['gear'])
    d.point((x - 2, y - 2), fill=P['gear_hi'])
    d.rectangle((x - 1, y - 1, x + 1, y + 1), fill=GOLD)


def hat(d, x, y):
    d.polygon([(x - 4, y), (x + 4, y), (x, y - 7)], fill=P['gear'])
    for i, yy in enumerate((y - 1, y - 4)):
        d.line((x - 3 + i * 2, yy, x + 3 - i * 2, yy), fill=P['gear_hi'])
    d.rectangle((x - 1, y - 8, x + 1, y - 6), fill=GOLD)


def crown(d, x, y):
    d.polygon([(x - 5, y), (x - 5, y - 5), (x - 2, y - 2), (x, y - 6), (x + 2, y - 2), (x + 5, y - 5), (x + 5, y)], fill=P['gear'])
    d.line((x - 4, y - 1, x + 4, y - 1), fill=P['gear_lo'])
    d.point((x, y - 3), fill=WHITE)
    d.point((x - 4, y - 3), fill=P['gear_hi'])
    d.point((x + 4, y - 3), fill=P['gear_hi'])


def scarf(d, name, hx, hy, view):
    if view == 'front':
        d.rectangle((hx - 7, 20, hx + 7, 22), fill=P['gear'])
        d.line((hx - 6, 22, hx + 6, 22), fill=P['gear_lo'])
        d.rectangle((hx + 2, 22, hx + 5, 27), fill=P['gear'])
        d.line((hx + 2, 25, hx + 5, 25), fill=P['gear_hi'])
    elif view == 'side':
        d.polygon([(hx - 7, hy + 3), (hx - 1, hy + 6), (hx - 2, hy + 9), (hx - 8, hy + 7)], fill=P['gear'])
        d.polygon([(hx - 7, hy + 4), (hx - 13, hy + 2 + (hy % 2)), (hx - 13, hy + 5 + (hy % 2)), (hx - 7, hy + 6)], fill=P['gear_lo'])
    else:
        d.polygon([(hx + 7, hy - 3), (hx + 10, hy - 2), (hx + 9, hy + 6), (hx + 6, hy + 6)], fill=P['gear'])
        d.line((hx + 7, hy + 5, hx + 9, hy + 5), fill=P['gear_lo'])


def gear(kind, name):
    img = layer(40, 32)
    d = ImageDraw.Draw(img)
    hx, hy, view = anchor(name)
    if kind == 'scarf':
        scarf(d, name, hx, hy, view)
    elif view == 'front':
        if kind == 'bow':
            bow(d, hx + 8, hy - 7)
        elif kind == 'flower':
            flower(d, hx - 8, hy - 7)
        elif kind == 'hat':
            hat(d, hx, hy - 5)
        else:
            crown(d, hx, hy - 6)
    elif view == 'side':
        if kind == 'bow':
            bow(d, hx - 4, hy - 7)
        elif kind == 'flower':
            flower(d, hx - 5, hy - 6)
        elif kind == 'hat':
            hat(d, hx - 2, hy - 5)
        else:
            crown(d, hx - 2, hy - 5)
    else:
        if kind == 'bow':
            bow(d, hx + 7, hy - 7)
        elif kind == 'flower':
            flower(d, hx - 7, hy - 6)
        elif kind == 'hat':
            hat(d, hx, hy - 5)
        else:
            crown(d, hx, hy - 5)
    return outline(img, P['line'])


def make_foxxo():
    sheet = layer(40 * len(CELLS), 32)
    for i, name in enumerate(CELLS):
        sheet.alpha_composite(cell(name), (i * 40, 0))
    sheet.save(os.path.join(OUT, 'sheet-foxxo.png'))

    wear = layer(40 * len(CELLS), 32 * len(GEARS))
    for row, kind in enumerate(GEARS):
        for i, name in enumerate(CELLS):
            wear.alpha_composite(gear(kind, name), (i * 40, row * 32))
    wear.save(os.path.join(OUT, 'sheet-foxxo-gear.png'))

    # The picture on /adopt before the script starts, and for visitors without JavaScript.
    seq = ['sit', 'sit', 'flick', 'sit', 'blink', 'sit', 'happy', 'happy']
    frames = [cell(name).resize((80, 64), Image.NEAREST) for name in seq]
    save_gif(frames, os.path.join(OUT, 'foxxo-sample.gif'), 180)


if __name__ == '__main__':
    make_foxxo()
