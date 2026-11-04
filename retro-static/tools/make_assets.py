"""Regenerates every image in site/img.   python tools/make_assets.py [path-to-source-screenshots]"""
import math
import os
import random
import sys
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(__file__))
from px import *
from sprites import *
from big import sammy_full, draw_head

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'site', 'img')
FONTS = os.path.join(ROOT, 'site', 'fonts')
os.makedirs(OUT, exist_ok=True)


def p(name):
    return os.path.join(OUT, name)


def font(name, size):
    return ImageFont.truetype(os.path.join(FONTS, name), size)


PS2P = 'PressStart2P-Regular.ttf'
SILK = 'Silkscreen-Regular.ttf'
SILKB = 'Silkscreen-Bold.ttf'
VT = 'VT323-Regular.ttf'


def text_mask(txt, fnt):
    """Crisp 1-bit text as an 'L' image, tightly cropped."""
    l, t, r, b = fnt.getbbox(txt)
    m = Image.new('L', (r + 2, b + 2), 0)
    d = ImageDraw.Draw(m)
    d.fontmode = '1'
    d.text((0, 0), txt, font=fnt, fill=255)
    return m.crop(m.getbbox())


def stamp(img, mask, xy, color):
    img.paste(Image.new('RGBA', mask.size, color), xy, mask)


def text_center(img, txt, fnt, y, color, shadow=None, x=None):
    m = text_mask(txt, fnt)
    px_ = (img.width - m.width) // 2 if x is None else x
    if shadow:
        stamp(img, m, (px_ + 1, y + 1), shadow)
    stamp(img, m, (px_, y), color)
    return m.width


# ------------------------------------------------------------------ characters

def make_characters():
    N = 12
    fr = []
    for i in range(N):
        t = i / N
        eye = 'blink' if i in (8,) else 'open'
        fr.append(sammy_full(phase=t, eye=eye, bob=(1 if (i // 3) % 2 else 0), glint=i * 2 if i < 10 else -1,
                             sway=math.sin(t * math.tau) * .12, ear_tw=(1 if i in (4, 5) else 0)))
    save_gif(fr, p('sammy-idle.gif'), 130)
    fr[0].save(p('sammy-still.png'))

    fr = []
    for i in range(8):
        t = i / 8
        fr.append(sammy_full(phase=t, eye='happy', mouth='open', wave=-90 + math.sin(t * math.tau) * 30,
                             bob=i % 2, sway=math.sin(t * math.tau) * .12))
    save_gif(fr, p('sammy-wave.gif'), 120)

    fr = []
    for i in range(8):
        t = i / 8
        f = sammy_full(phase=t * 2, eye='heart', mouth='blep', bob=i % 2, sway=math.sin(t * math.tau) * .12)
        d = ImageDraw.Draw(f)
        for hx, ph in ((8, 0), (74, .4), (82, .7)):
            y = 40 - ((t + ph) % 1) * 36
            x = hx + math.sin((t + ph) * math.tau) * 3
            hc = hexc('#ff4f8a')
            d.rectangle((x - 3, y - 2, x - 1, y), fill=hc)
            d.rectangle((x + 1, y - 2, x + 3, y), fill=hc)
            d.rectangle((x - 2, y, x + 2, y + 1), fill=hc)
            d.point((x, y + 2), fill=hc)
        fr.append(f)
    save_gif(fr, p('sammy-love.gif'), 120)

    fr = []
    for i in range(12):
        t = i / 12
        fr.append(sammy_full(phase=t, eye='blink' if i == 5 else 'open', bob=(1 if (i // 3) % 2 else 0),
                             sway=math.sin(t * math.tau) * .12, P=MELLO))
    save_gif(fr, p('mello-idle.gif'), 130)

    # buddy icon: head + shoulders
    fr = []
    for i in range(12):
        t = i / 12
        f = sammy_full(phase=t, eye='blink' if i == 7 else ('happy' if i in (2, 3) else 'open'),
                       mouth='open' if i in (2, 3) else 'smile', sway=math.sin(t * math.tau) * .1, glint=i * 2)
        bg = Image.new('RGBA', f.size, hexc('#3a1d78'))
        d = ImageDraw.Draw(bg)
        for y in range(0, f.height, 2):
            c = hexc('#e8743a') if y > 62 else (hexc('#6a2d9a') if y > 40 else hexc('#3a1d78'))
            d.line((0, y, f.width, y), fill=c)
        bg.alpha_composite(f)
        fr.append(bg.crop((6, 3, 74, 71)))
    save_gif(fr, p('sammy-bust.gif'), 140)

    # sprite sheets, 40x32 per cell
    cells = ['r0', 'r1', 'r2', 'r3', 'sit', 'blink', 'happy', 'flick', 'z0', 'z1']
    for pal, name in ((SAMMY, 'sheet-sammy.png'), (MELLO, 'sheet-mello.png')):
        sh = layer(40 * len(cells), 32)
        for i, c in enumerate(cells):
            if c[0] == 'r':
                im = mini_run(int(c[1]) / 4, pal)
                sh.alpha_composite(im, (i * 40, 0))
            elif c == 'sit':
                sh.alpha_composite(mini_front('open', 0, 'smile', pal), (i * 40 + 4, 0))
            elif c == 'blink':
                sh.alpha_composite(mini_front('blink', .25, 'smile', pal), (i * 40 + 4, 0))
            elif c == 'happy':
                sh.alpha_composite(mini_front('happy', .5, 'open', pal), (i * 40 + 4, 0))
            elif c == 'flick':
                sh.alpha_composite(mini_front('open', .75, 'smile', pal), (i * 40 + 4, 0))
            else:
                sh.alpha_composite(mini_sleep(0 if c == 'z0' else .25, pal), (i * 40 + 4, 0))
        sh.save(p(name))
        if pal is SAMMY:
            # four-shade LCD version for the pocket pet
            lcd = sh.copy()
            px_ = lcd.load()
            shades = [hexc('#1f3a1a'), hexc('#3a5f2a'), hexc('#6a8f40'), hexc('#a9c46c')]
            for y in range(lcd.height):
                for x in range(lcd.width):
                    r, g, b, a = px_[x, y]
                    if a:
                        lum = (r * 3 + g * 6 + b) / 10
                        px_[x, y] = shades[min(3, int(lum / 64))]
            lcd.save(p('sheet-lcd.png'))

    fr = [mini_run(i / 4) for i in range(4)]
    save_gif(fr, p('run-sammy.gif'), 90)
    fr = [mini_run(i / 4, MELLO) for i in range(4)]
    save_gif(fr, p('run-mello.gif'), 90)
    fr = [mini_sleep(i / 4) for i in range(4)]
    for i, f in enumerate(fr):
        d = ImageDraw.Draw(f)
        d.fontmode = '1'
        if i >= 1:
            d.text((20, 8), 'z', font=font(SILK, 8), fill=hexc('#ffffff'))
        if i >= 2:
            d.text((25, 2), 'Z', font=font(SILK, 8), fill=hexc('#ffffff'))
    save_gif(fr, p('sammy-nap.gif'), 420)


# ------------------------------------------------------------------ logo

def make_logo():
    txt = 'THE FOXXO DEN'
    CELL = 40
    f = font(PS2P, CELL)
    m = text_mask(txt, f)
    W, H = m.width + 24, m.height + 36
    x0, y0 = 11, 26
    base = layer(W, H)
    # gold body with a vertical ramp
    ramp_cols = ['#fff6c2', '#ffe680', '#ffd23f', '#ffb52e', '#ff8f1f', '#ef6a14', '#c94a10']
    body = layer(W, H)
    px_ = body.load()
    mp = m.load()
    for y in range(m.height):
        c = hexc(ramp_cols[min(len(ramp_cols) - 1, y * len(ramp_cols) // m.height)])
        for x in range(m.width):
            if mp[x, y]:
                px_[x + x0, y + y0] = c
    # fox ears on both O's
    d = ImageDraw.Draw(body)
    for ci in (5, 8):
        cxp = x0 + ci * CELL
        for s, ex in ((-1, 7), (1, 28)):
            d.polygon([(cxp + ex - 7, y0 + 3), (cxp + ex + s * 5, y0 - 15), (cxp + ex + 7, y0 + 3)], fill=hexc('#ff8f1f'))
            d.polygon([(cxp + ex - 3, y0 + 2), (cxp + ex + s * 4, y0 - 9), (cxp + ex + 4, y0 + 2)], fill=hexc('#fff0dc'))
    o1 = outline(body, hexc('#7a2a08'), True)
    o2 = outline(o1, hexc('#2a0a3a'), True)
    # hard drop shadow
    sh = layer(W, H)
    alpha = o2.getchannel('A')
    sh.paste(Image.new('RGBA', o2.size, hexc('#5a1f9a')), (3, 3), alpha)
    over(base, sh)
    over(base, o2)
    N = 22
    frames = []
    letters = body.getchannel('A')
    for i in range(N):
        f_ = base.copy()
        fp = f_.load()
        lp = letters.load()
        pos = -80 + i * (W + 160) / (N - 6)
        for y in range(H):
            for x in range(W):
                if lp[x, y]:
                    k = x + y * .6 - pos
                    if 0 <= k < 7 or 12 <= k < 15:
                        fp[x, y] = hexc('#ffffff')
        # twinkles
        rnd = random.Random(i // 2 + 5)
        dd = ImageDraw.Draw(f_)
        for _ in range(3):
            sx, sy = rnd.randrange(8, W - 8), rnd.randrange(14, H - 8)
            c = hexc('#ffffff')
            dd.line((sx - 3, sy, sx + 3, sy), fill=c)
            dd.line((sx, sy - 3, sx, sy + 3), fill=c)
        frames.append(f_)
    save_gif(frames, p('logo.gif'), 80)
    frames[-1].save(p('logo-still.png'))


# ------------------------------------------------------------------ backgrounds

def paw_shape(d, x, y, s, c):
    d.ellipse((x - 2 * s, y - s, x + 2 * s, y + 2 * s), fill=c)
    for dx, dy in ((-3, -2), (-1, -4), (1, -4), (3, -2)):
        d.ellipse((x + dx * s - s * .8, y + dy * s - s * .8, x + dx * s + s * .8, y + dy * s + s * .8), fill=c)


def make_stars():
    S, N = 256, 6
    rnd = random.Random(1998)
    bg = hexc('#08031c')
    still = Image.new('RGBA', (S, S), bg)
    px_ = still.load()
    for _ in range(170):
        px_[rnd.randrange(S), rnd.randrange(S)] = rnd.choice(
            [hexc('#40306a'), hexc('#5a4a8a'), hexc('#7a6aa0'), hexc('#3a2a7a'), hexc('#6a3a7a')])
    # a faint paw constellation
    d = ImageDraw.Draw(still)
    for (x, y) in ((60, 70), (190, 180)):
        for dx, dy in ((0, 0), (-9, -8), (-3, -12), (4, -12), (10, -8), (-4, 5), (4, 5)):
            d.point((x + dx, y + dy), fill=hexc('#ffd27a'))
    d.line((56, 75, 64, 75), fill=hexc('#3a2a6a'))
    tw = [(rnd.randrange(4, S - 4), rnd.randrange(4, S - 4), rnd.randrange(N),
           rnd.choice([hexc('#ffffff'), hexc('#ffd9a0'), hexc('#c8a0ff'), hexc('#7fd0ff'), hexc('#ffb0d8')]),
           rnd.random() < .3) for _ in range(46)]
    fr = []
    for i in range(N):
        f = still.copy()
        q = f.load()
        for x, y, ph, c, big in tw:
            k = (i + ph) % N
            if k < 3:
                q[x, y] = c
                if big and k == 1:
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        q[x + dx, y + dy] = c
                    for dx, dy in ((2, 0), (-2, 0), (0, 2), (0, -2)):
                        q[x + dx, y + dy] = hexc('#6a5aa0')
        fr.append(f)
    save_gif(fr, p('stars.gif'), 180)
    fr[0].save(p('stars-still.png'))

    # faint paw wallpaper for the inner pages
    T = 96
    tile = Image.new('RGBA', (T, T), hexc('#0e0628'))
    d = ImageDraw.Draw(tile)
    c1, c2 = hexc('#170a3c'), hexc('#1a0c42')
    paw_shape(d, 24, 28, 2, c1)
    paw_shape(d, 72, 74, 2, c2)
    for x, y in ((70, 20), (22, 70), (46, 48), (88, 44), (6, 42)):
        d.point((x, y), fill=hexc('#3a2a6a'))
    tile.save(p('bg-paws.png'))

    # glitter text fills
    for name, cols in (('glitter-gold.gif', ['#fff6c2', '#ffd23f', '#ffb52e', '#ef8a14', '#ffffff', '#ffe680']),
                       ('glitter-pink.gif', ['#ffd6f0', '#ff7ad0', '#c86aff', '#ffffff', '#ff9ae0', '#9a5aff']),
                       ('glitter-blue.gif', ['#d0f4ff', '#7fd0ff', '#5a8cff', '#ffffff', '#a0e8ff', '#3a6ae0'])):
        rnd = random.Random(name)
        fr = []
        grid = [[rnd.randrange(len(cols)) for _ in range(32)] for _ in range(32)]
        for i in range(4):
            f = Image.new('RGBA', (32, 32))
            q = f.load()
            for y in range(32):
                for x in range(32):
                    k = (grid[y][x] + i * (1 + (x * 7 + y * 3) % 3)) % len(cols)
                    q[x, y] = hexc(cols[k])
            fr.append(f)
        save_gif(fr, p(name), 150)


def make_sunset():
    W, H = 272, 112
    N = 12
    hz = 66
    sky = dither_gradient(W, hz, [(0, hexc('#241a6e')), (.3, hexc('#5a2f9e')), (.55, hexc('#c8488a')),
                                  (.78, hexc('#ff8a4a')), (1, hexc('#ffd86a'))])
    d = ImageDraw.Draw(sky)
    sx, sy = 96, hz
    d.ellipse((sx - 24, sy - 24, sx + 24, sy + 24), fill=hexc('#ffc95a'))
    d.ellipse((sx - 18, sy - 18, sx + 18, sy + 18), fill=hexc('#fff1a8'))
    for cxs, cys, w in ((40, 20, 42), (190, 14, 56), (230, 36, 40), (150, 34, 34), (20, 44, 30)):
        for i in range(5):
            x = cxs + i * w / 5 - w / 2
            r = 4 + (i % 3) * 2
            d.ellipse((x - r * 1.6, cys - r * .6, x + r * 1.6, cys + r * .7), fill=hexc('#ffb48a'))
        d.line((cxs - w / 2 - 4, cys + 3, cxs + w / 2 + 4, cys + 3), fill=hexc('#ff9a7a'), width=2)
    frames = []
    rnd = random.Random(11)
    streaks = [(rnd.randrange(W), rnd.randrange(hz + 2, H - 22), rnd.randrange(4, 18), rnd.randrange(N)) for _ in range(90)]
    for i in range(N):
        t = i / N
        f = Image.new('RGBA', (W, H))
        f.paste(sky, (0, 0))
        water = dither_gradient(W, H - hz, [(0, hexc('#ffb45a')), (.35, hexc('#d8604a')), (.7, hexc('#6a2f8a')), (1, hexc('#241a5e'))])
        f.paste(water, (0, hz))
        d = ImageDraw.Draw(f)
        # sun glitter column
        for y in range(hz, H - 20):
            k = (y - hz) / (H - hz)
            wv = 18 + k * 34 + math.sin(y * .9 + t * math.tau * 2) * 5
            for x0 in range(int(sx - wv), int(sx + wv), 7):
                if (x0 + y * 3 + i * 5) % 11 < 4:
                    d.line((x0, y, x0 + 3 + (y % 3), y), fill=hexc('#fff1a8') if (x0 + y) % 3 else hexc('#ffc95a'))
        for x, y, w, ph in streaks:
            if (i + ph) % 4 < 2:
                xx = (x + i * 2) % W
                d.line((xx, y, xx + w, y), fill=hexc('#ffcf8a') if y < 80 else hexc('#b86a9a'))
        # lighthouse
        lx, ly = 226, hz - 2
        d.polygon([(lx - 22, ly + 6), (lx - 14, ly), (lx + 14, ly), (lx + 24, ly + 6)], fill=hexc('#2a1838'))
        for yy in range(ly - 30, ly):
            hw = 3 + (yy - (ly - 30)) // 12
            d.line((lx - hw, yy, lx + hw, yy), fill=hexc('#fff0e0') if ((yy - ly) // 6) % 2 else hexc('#d83a3a'))
        d.rectangle((lx - 5, ly - 36, lx + 5, ly - 34), fill=hexc('#2a1838'))
        d.rectangle((lx - 3, ly - 41, lx + 3, ly - 36), fill=hexc('#fff1a8') if i % 6 < 3 else hexc('#ffc95a'))
        d.polygon([(lx - 4, ly - 41), (lx, ly - 46), (lx + 4, ly - 41)], fill=hexc('#2a1838'))
        # sweeping beam (dithered)
        ang = t * math.tau
        reach = 70 * math.cos(ang)
        if abs(reach) > 8:
            bx = lx + reach
            for yy in range(-8, 9):
                for u in range(0, 100, 2):
                    k = u / 100
                    x = lx + (bx - lx) * k
                    y = ly - 38 + yy * k
                    if 0 <= x < W and (int(x) + int(y)) % 2 == 0:
                        d.point((x, y), fill=hexc('#fff6c2'))
        # gulls
        for gx, gy, ph in ((60, 12, 0), (84, 18, 3), (150, 8, 6)):
            x = (gx + i * 3) % W
            flap = 1 if (i + ph) % 4 < 2 else -1
            d.line((x - 3, gy - flap, x, gy), fill=hexc('#2a1838'))
            d.line((x, gy, x + 3, gy - flap), fill=hexc('#2a1838'))
        # dock
        d.rectangle((0, H - 20, W, H - 13), fill=hexc('#6a3a1e'))
        d.line((0, H - 20, W, H - 20), fill=hexc('#b8743a'))
        d.line((0, H - 13, W, H - 13), fill=hexc('#2a1208'))
        for x in range(10, W, 40):
            d.line((x, H - 19, x, H - 14), fill=hexc('#4a2612'))
            d.rectangle((x + 14, H - 12, x + 19, H), fill=hexc('#3a1e10'))
        # the two of them on the dock
        s = mini_front('blink' if i == 7 else 'open', t, 'smile', SAMMY)
        m = mini_front('blink' if i == 3 else 'open', t + .3, 'smile', MELLO)
        f.alpha_composite(m, (112, H - 45))
        f.alpha_composite(s, (138, H - 45))
        # floating heart
        hy = H - 50 - (t * 18)
        hx = 137 + math.sin(t * math.tau) * 3
        hc = hexc('#ff4f8a')
        d = ImageDraw.Draw(f)
        d.rectangle((hx - 2, hy - 1, hx - 1, hy), fill=hc)
        d.rectangle((hx + 1, hy - 1, hx + 2, hy), fill=hc)
        d.rectangle((hx - 1, hy, hx + 1, hy + 1), fill=hc)
        d.point((hx, hy + 2), fill=hc)
        frames.append(f)
    save_gif(frames, p('sunset.gif'), 150)


def make_flowers():
    W, H = 272, 96
    N = 8
    sky = dither_gradient(W, 60, [(0, hexc('#4a2a9a')), (.5, hexc('#8a4ac8')), (1, hexc('#e08ad8'))])
    rocks = [(40, 16, 18, 6), (84, 30, 9, 2), (140, 12, 12, 4), (196, 26, 22, 7), (236, 12, 10, 2), (112, 40, 8, 3)]
    rnd = random.Random(4)
    fl = []
    for row in range(5):
        y = 56 + row * 8
        for x in range(-4, W + 6, 7 + row):
            fl.append((x + rnd.randrange(5), y + rnd.randrange(3), rnd.choice(['#a06aff', '#c88aff', '#ff8ad0', '#8a6aff', '#e0a0ff']), row))
    fr = []
    for i in range(N):
        t = i / N
        f = Image.new('RGBA', (W, H))
        f.paste(sky, (0, 0))
        d = ImageDraw.Draw(f)
        d.rectangle((0, 58, W, H), fill=hexc('#2a1a4a'))
        # floating rocks bob
        for x, y, w, ph in rocks:
            yy = y + math.sin(t * math.tau + ph) * 2
            pts = [(x - w, yy), (x - w / 3, yy - w / 2), (x + w / 2, yy - w / 3), (x + w, yy + 1), (x + w / 3, yy + w / 2), (x - w / 2, yy + w / 3)]
            d.polygon(pts, fill=hexc('#4a3a7a'))
            d.line(pts[:3], fill=hexc('#7a6ab0'))
        # power pole
        d.line((232, 34, 232, 60), fill=hexc('#2a1a4a'), width=2)
        d.line((224, 38, 240, 38), fill=hexc('#2a1a4a'))
        d.line((240, 38, W, 30), fill=hexc('#2a1a4a'))
        # flowers
        for x, y, c, row in fl:
            sway = round(math.sin(t * math.tau + x * .1) * (1 + row * .3))
            d.line((x, y + 3, x + sway, y), fill=hexc('#2f6a3a'))
            r = 1 + row // 2
            d.ellipse((x + sway - r, y - r, x + sway + r, y + r), fill=hexc(c))
            d.point((x + sway, y), fill=hexc('#ffd23f'))
        # petals
        for k in range(6):
            px_ = (k * 47 + i * 5) % W
            py = (k * 13 + i * 3) % 58
            d.point((px_, py), fill=hexc('#ffc8f0'))
        f.alpha_composite(mini_front('open' if i != 5 else 'blink', t, 'smile', SAMMY), (116, 62))
        f.alpha_composite(mini_front('happy', t + .5, 'open', MELLO), (140, 62))
        fr.append(f)
    save_gif(fr, p('flowers.gif'), 170)


# ------------------------------------------------------------------ flying / falling

def make_ufo():
    W, H = 72, 52
    fr = []
    for i in range(8):
        f = layer(W, H)
        d = ImageDraw.Draw(f)
        cx = 36
        bob = round(math.sin(i / 8 * math.tau) * 1)
        # dome
        d.ellipse((cx - 14, 6 + bob, cx + 14, 30 + bob), fill=hexc('#bfe8ff'))
        # fox pilot
        head = mini_front('blink' if i == 5 else 'open', i / 8, 'smile', SAMMY).crop((0, 0, 32, 22))
        f.alpha_composite(head, (cx - 15, 7 + bob))
        d = ImageDraw.Draw(f)
        d.arc((cx - 12, 8 + bob, cx + 4, 26 + bob), 190, 260, fill=hexc('#ffffff'))
        # saucer
        d.ellipse((cx - 32, 22 + bob, cx + 32, 38 + bob), fill=hexc('#ff8f1f'))
        d.ellipse((cx - 32, 20 + bob, cx + 32, 34 + bob), fill=hexc('#ffd23f'))
        d.ellipse((cx - 26, 22 + bob, cx + 26, 30 + bob), fill=hexc('#fff0dc'))
        # chasing lights
        for k in range(8):
            a = k / 8
            x = cx - 28 + a * 56 + 3
            y = 33 + bob - abs(a - .5) * 6 + 2
            c = hexc('#ff4f8a') if (k + i) % 4 == 0 else (hexc('#7fd0ff') if (k + i) % 4 == 2 else hexc('#7a2a08'))
            d.rectangle((x - 1, y - 1, x + 1, y + 1), fill=c)
        f = outline(f, hexc('#2a0a3a'))
        fr.append(f)
    save_gif(fr, p('ufox.gif'), 110)


def spin(base, n=6):
    out = []
    w, h = base.size
    for i in range(n):
        k = abs(math.cos(i / n * math.pi))
        nw = max(2, round(w * k))
        s = base.resize((nw, h), Image.NEAREST)
        f = layer(w, h)
        f.alpha_composite(s, ((w - nw) // 2, 0))
        out.append(f)
    return out


def make_fallers():
    # autumn leaf
    def leaf(col, lo):
        f = layer(16, 16)
        d = ImageDraw.Draw(f)
        d.polygon([(8, 1), (10, 5), (14, 4), (12, 8), (15, 10), (10, 11), (9, 14), (7, 14), (6, 11), (1, 10), (4, 8), (2, 4), (6, 5)], fill=hexc(col))
        d.line((8, 3, 8, 15), fill=hexc(lo))
        d.line((8, 8, 12, 6), fill=hexc(lo))
        d.line((8, 8, 4, 6), fill=hexc(lo))
        return outline(f, hexc('#2a1208'))
    save_gif(spin(leaf('#ff8f1f', '#c25a18')), p('fall-leaf1.gif'), 150)
    save_gif(spin(leaf('#ffd23f', '#bd8416')), p('fall-leaf2.gif'), 170)
    save_gif(spin(leaf('#e8483a', '#9a2a1e')), p('fall-leaf3.gif'), 190)
    # snow
    f = layer(13, 13)
    d = ImageDraw.Draw(f)
    for a in range(0, 180, 60):
        r = math.radians(a)
        d.line((6 - math.cos(r) * 6, 6 - math.sin(r) * 6, 6 + math.cos(r) * 6, 6 + math.sin(r) * 6), fill=hexc('#e0f4ff'))
    d.point((6, 6), fill=hexc('#ffffff'))
    save_gif(spin(f, 4), p('fall-snow.gif'), 200)
    # flower
    f = layer(15, 15)
    d = ImageDraw.Draw(f)
    for a in range(0, 360, 72):
        r = math.radians(a - 90)
        x, y = 7 + math.cos(r) * 4, 7 + math.sin(r) * 4
        d.ellipse((x - 3, y - 3, x + 3, y + 3), fill=hexc('#a06aff'))
    d.ellipse((5, 5, 9, 9), fill=hexc('#ffd23f'))
    save_gif(spin(outline(f, hexc('#2a0a3a')), 6), p('fall-flower.gif'), 170)
    # gold star
    f = layer(15, 15)
    d = ImageDraw.Draw(f)
    pts = []
    for k in range(10):
        a = -math.pi / 2 + k * math.pi / 5
        r = 7 if k % 2 == 0 else 3
        pts.append((7 + math.cos(a) * r, 7 + math.sin(a) * r))
    d.polygon(pts, fill=hexc('#ffd23f'))
    star = outline(f, hexc('#7a2a08'))
    save_gif(spin(star, 6), p('fall-star.gif'), 130)
    save_gif(spin(scale(star, 2), 8), p('spinstar.gif'), 90)
    # paw print
    f = layer(16, 16)
    d = ImageDraw.Draw(f)
    paw_shape(d, 8, 10, 1.6, hexc('#ff8f1f'))
    paw = outline(f, hexc('#2a0a3a'))
    save_gif(spin(paw, 6), p('fall-paw.gif'), 150)
    paw.save(p('paw16.png'))
    # bullets
    fr = []
    for i in range(6):
        f = layer(14, 14)
        d = ImageDraw.Draw(f)
        paw_shape(d, 7, 8 - abs(3 - i) // 2, 1.4, hexc('#ffd23f'))
        fr.append(outline(f, hexc('#7a2a08')))
    save_gif(fr, p('bullet.gif'), 140)
    # sparkle for the cursor trail
    for name, c in (('spark-a.png', '#ffd23f'), ('spark-b.png', '#ffffff'), ('spark-c.png', '#ff8ad0')):
        f = layer(9, 9)
        d = ImageDraw.Draw(f)
        d.line((4, 0, 4, 8), fill=hexc(c))
        d.line((0, 4, 8, 4), fill=hexc(c))
        d.rectangle((3, 3, 5, 5), fill=hexc(c))
        f.save(p(name))
    # heart
    f = layer(13, 12)
    d = ImageDraw.Draw(f)
    hc = hexc('#ff4f8a')
    d.ellipse((1, 1, 6, 6), fill=hc)
    d.ellipse((6, 1, 11, 6), fill=hc)
    d.polygon([(1, 4), (11, 4), (6, 10)], fill=hc)
    d.point((3, 2), fill=hexc('#ffc0d8'))
    outline(f, hexc('#5a0a3a')).save(p('heart.png'))


def make_cursors():
    # arrow with a paw at its heel, hotspot 1,1
    f = layer(32, 32)
    d = ImageDraw.Draw(f)
    d.polygon([(1, 1), (1, 20), (6, 15), (10, 23), (13, 22), (9, 14), (16, 14)], fill=hexc('#ffd23f'))
    d.polygon([(2, 3), (2, 12), (7, 8)], fill=hexc('#fff6c2'))
    paw_shape(d, 20, 24, 1.3, hexc('#ff8f1f'))
    outline(f, hexc('#2a0a3a')).save(p('cursor.png'))
    # paw pointer for links, hotspot 11,1
    f = layer(32, 32)
    d = ImageDraw.Draw(f)
    thick_line(d, [(12, 3), (12, 14)], 5, hexc('#ff8f1f'))
    d.ellipse((5, 11, 23, 28), fill=hexc('#ff8f1f'))
    d.ellipse((8, 17, 19, 26), fill=hexc('#fff0dc'))
    d.ellipse((17, 10, 22, 16), fill=hexc('#ffb164'))
    d.ellipse((3, 13, 8, 19), fill=hexc('#ffb164'))
    outline(f, hexc('#2a0a3a')).save(p('cursor-link.png'))


# ------------------------------------------------------------------ 88x31 + blinkies

def bevel(f, hi='#ffffff', lo='#404040'):
    d = ImageDraw.Draw(f)
    w, h = f.size
    d.line((0, 0, w - 1, 0), fill=hexc(hi))
    d.line((0, 0, 0, h - 1), fill=hexc(hi))
    d.line((0, h - 1, w - 1, h - 1), fill=hexc(lo))
    d.line((w - 1, 0, w - 1, h - 1), fill=hexc(lo))
    return f


def make_buttons():
    W, H = 88, 31
    f8 = font(PS2P, 8)
    sk = font(SILK, 8)
    skb = font(SILKB, 8)
    head = mini_front().crop((1, 0, 31, 22))
    mhead = mini_front(P=MELLO).crop((1, 0, 31, 22))

    # the site's own button
    rnd = random.Random(2)
    st = [(rnd.randrange(W), rnd.randrange(H)) for _ in range(30)]
    fr = []
    words = ['FOXXO', 'DEN!']
    for i in range(16):
        f = Image.new('RGBA', (W, H), hexc('#1a0a4a'))
        d = ImageDraw.Draw(f)
        for k, (x, y) in enumerate(st):
            d.point(((x - i * (1 + k % 2)) % W, y), fill=hexc('#ffffff') if k % 3 else hexc('#7fd0ff'))
        f.alpha_composite(head, (1, 6))
        c = ['#ffd23f', '#ffe680', '#ffffff', '#ffe680'][i % 4]
        text_center(f, 'FOXXO', skb, 7, hexc(c), hexc('#7a2a08'), 34)
        text_center(f, 'DEN', skb, 17, hexc('#ff8f1f'), hexc('#2a0a3a'), 44)
        bevel(f, '#ffd23f', '#7a2a08')
        fr.append(f)
    save_gif(fr, p('btn-foxxoden.gif'), 110)

    # mello zone
    fr = []
    for i in range(12):
        f = Image.new('RGBA', (W, H))
        d = ImageDraw.Draw(f)
        for y in range(H):
            k = (y + i) % 12
            d.line((0, y, W, y), fill=hexc('#2f66d8') if k < 6 else hexc('#3a2a9a'))
        f.alpha_composite(mhead, (58, 6))
        text_center(f, 'MELLO', skb, 6, hexc('#ffffff'), hexc('#0e1238'), 5)
        text_center(f, 'ZONE', skb, 17, hexc('#8fd2f8') if i % 6 < 3 else hexc('#ffffff'), hexc('#0e1238'), 8)
        bevel(f, '#8fd2f8', '#0e1238')
        fr.append(f)
    save_gif(fr, p('btn-mellozone.gif'), 130)

    def scroller(name, txt, bg, fg, hi, lo, shadow='#000000'):
        m = text_mask(txt, f8)
        n = 24
        fr = []
        span = m.width + W
        for i in range(n):
            f = Image.new('RGBA', (W, H), hexc(bg))
            x = W - int(i / n * span)
            stamp(f, m, (x + 1, 12), hexc(shadow))
            stamp(f, m, (x, 11), hexc(fg))
            bevel(f, hi, lo)
            fr.append(f)
        save_gif(fr, p(name), 90)

    scroller('btn-keepitmello.gif', '#KEEPITMELLO', '#e8641a', '#fff6c2', '#ffd23f', '#7a2a08')

    def two(name, a, b, bg, ca, cb, hi, lo, blink=True, extra=None, dur=380):
        fr = []
        for i in range(4):
            f = Image.new('RGBA', (W, H), hexc(bg))
            if extra:
                extra(f, i)
            text_center(f, a, skb, 6, hexc(ca), hexc('#000000'))
            text_center(f, b, skb, 17, hexc(cb) if (not blink or i % 2 == 0) else hexc(ca), hexc('#000000'))
            bevel(f, hi, lo)
            fr.append(f)
        save_gif(fr, p(name), dur)

    def live(f, i):
        d = ImageDraw.Draw(f)
        if i % 2 == 0:
            d.ellipse((5, 11, 13, 19), fill=hexc('#ff2a4a'))
    two('btn-live.gif', 'WATCH ME', 'LIVE!', '#2a1058', '#ffffff', '#ff5a7a', '#c88aff', '#14082c', True, live)

    def checks(f, i):
        d = ImageDraw.Draw(f)
        for y in range(0, H, 4):
            for x in range(0, W, 4):
                if ((x + y) // 4 + i) % 2 == 0:
                    d.rectangle((x, y, x + 3, y + 3), fill=hexc('#14243a'))
    two('btn-vrchat.gif', 'VRCHAT', 'RESIDENT', '#0a1420', '#7fd0ff', '#ffffff', '#7fd0ff', '#000000', False, checks)
    two('btn-anybrowser.gif', 'BEST VIEWED', 'WITH EYES', '#c0c0c0', '#000080', '#800000', '#ffffff', '#404040', False)
    two('btn-y2k.gif', 'Y2K', 'COMPLIANT', '#00402a', '#7fffb0', '#ffff60', '#7fffb0', '#001a10', True)
    two('btn-56k.gif', '56K', 'WARNING', '#000000', '#ffd23f', '#ff5a3a', '#ffd23f', '#7a2a08', True)
    two('btn-nocookies.gif', 'NO COOKIES', 'ONLY TREATS', '#fff0dc', '#7a2a08', '#c25a18', '#ffffff', '#c6b08c', False)
    two('btn-goodpup.gif', 'CERTIFIED', 'GOOD PUP', '#7a2a9a', '#ffd6f0', '#ffd23f', '#ff8ad0', '#2a0a3a', True)
    two('btn-html.gif', 'PLAIN OLD', '<HTML>', '#101010', '#7fff7f', '#ffffff', '#7fff7f', '#003000', True)

    # socks button: striped!
    fr = []
    for i in range(8):
        f = Image.new('RGBA', (W, H))
        d = ImageDraw.Draw(f)
        for x in range(-H, W + H):
            k = (x + i) % 8
            d.line((x, 0, x + H, H), fill=hexc('#d8942c') if k < 4 else hexc('#fff6e6'))
        d.rectangle((6, 7, W - 7, H - 8), fill=hexc('#1a0a4a'))
        text_center(f, 'STRIPED SOCKS', sk, 11, hexc('#ffd23f'))
        bevel(f, '#ffffff', '#7a2a08')
        fr.append(f)
    save_gif(fr, p('btn-socks.gif'), 100)

    # blinkies, 150x20
    def blinkie(name, txt, a, b, border, c1='#ffffff', c2='#ffd23f'):
        BW, BH = 150, 20
        fr = []
        for i in range(4):
            f = Image.new('RGBA', (BW, BH), hexc(a if i % 2 == 0 else b))
            d = ImageDraw.Draw(f)
            for x in range(0, BW, 3):
                for y in (0, BH - 1):
                    d.point((x + i % 3, y), fill=hexc(border))
            for y in range(0, BH, 3):
                for x in (0, BW - 1):
                    d.point((x, y + i % 3), fill=hexc(border))
            d.rectangle((1, 1, BW - 2, BH - 2), outline=hexc('#000000'))
            text_center(f, txt, sk, 6, hexc(c1 if i % 2 == 0 else c2), hexc('#000000'))
            fr.append(f)
        save_gif(fr, p(name), 420)

    blinkie('blink-exist.gif', 'YOU DESERVE TO EXIST', '#7a2a9a', '#9a3aba', '#ffd23f')
    blinkie('blink-mello.gif', '#KEEPITMELLO', '#2f66d8', '#3a7ae8', '#ffffff')
    blinkie('blink-foxxo.gif', 'FOXXO ON THE LOOSE', '#e8641a', '#ff8f1f', '#fff6c2')
    blinkie('blink-awoo.gif', 'AWOOOOOOOOOO!!', '#c2285a', '#e0487a', '#ffd6f0')
    blinkie('blink-gold.gif', 'GOLD CHAIN GANG', '#7a5a10', '#9a7a18', '#ffd23f', '#fff6c2', '#ffd23f')
    blinkie('blink-socks.gif', 'SOCKS ARE A LIFESTYLE', '#2a1058', '#3a1a78', '#d8942c')


# ------------------------------------------------------------------ dividers + small GIFs

def make_decor():
    # scrolling gold chain, seamless
    W, H, N = 240, 12, 8
    fr = []
    for i in range(N):
        f = layer(W, H)
        d = ImageDraw.Draw(f)
        for k in range(-1, W // 16 + 2):
            x = k * 16 + i * 2
            d.ellipse((x, 2, x + 11, 9), outline=hexc('#ffd23f'))
            d.line((x + 2, 3, x + 8, 3), fill=hexc('#fff6c2'))
            d.line((x + 2, 8, x + 8, 8), fill=hexc('#bd8416'))
            d.rectangle((x + 10, 5, x + 17, 6), fill=hexc('#ffb52e'))
            d.line((x + 10, 6, x + 17, 6), fill=hexc('#bd8416'))
        fr.append(outline(f, hexc('#5a2a08')))
    save_gif(fr, p('chain.gif'), 120)

    # paw print trail
    W, H, N = 240, 20, 8
    fr = []
    for i in range(N):
        f = layer(W, H)
        d = ImageDraw.Draw(f)
        for k in range(8):
            on = (k - i) % N
            c = hexc('#ffd23f') if on == 0 else (hexc('#ff8f1f') if on in (1, 2) else hexc('#5a3a7a'))
            paw_shape(d, 14 + k * 30, 12 if k % 2 else 8, 1.2, c)
        fr.append(f)
    save_gif(fr, p('pawtrail.gif'), 170)

    # NEW! starburst
    f8 = font(PS2P, 8)
    fr = []
    for i in range(4):
        f = layer(40, 24)
        d = ImageDraw.Draw(f)
        pts = []
        n = 14
        for k in range(n * 2):
            a = k * math.pi / n + i * .1
            r = (19 if k % 2 == 0 else 13, 11 if k % 2 == 0 else 7)
            pts.append((20 + math.cos(a) * r[0], 12 + math.sin(a) * r[1]))
        d.polygon(pts, fill=hexc('#ff2a4a') if i % 2 == 0 else hexc('#ffd23f'))
        m = text_mask('NEW', f8)
        stamp(f, m, ((40 - m.width) // 2, 8), hexc('#ffffff') if i % 2 == 0 else hexc('#c2285a'))
        fr.append(outline(f, hexc('#2a0a3a')))
    save_gif(fr, p('new.gif'), 340)

    # envelope with a flapping lid
    fr = []
    for i in range(6):
        f = layer(32, 26)
        d = ImageDraw.Draw(f)
        d.rectangle((2, 8, 29, 24), fill=hexc('#fff0dc'))
        d.line((2, 24, 14, 15), fill=hexc('#c6b08c'))
        d.line((29, 24, 17, 15), fill=hexc('#c6b08c'))
        lift = [0, 2, 5, 7, 5, 2][i]
        d.polygon([(2, 8), (29, 8), (15, 18 - lift * 2)], fill=hexc('#ffd23f'))
        hy = 12 - lift * 1.6
        if lift > 2:
            d.rectangle((13, hy, 14, hy + 1), fill=hexc('#ff4f8a'))
            d.rectangle((16, hy, 17, hy + 1), fill=hexc('#ff4f8a'))
            d.rectangle((14, hy + 1, 16, hy + 2), fill=hexc('#ff4f8a'))
            d.point((15, hy + 3), fill=hexc('#ff4f8a'))
        fr.append(outline(f, hexc('#2a1208')))
    save_gif(fr, p('mail.gif'), 150)

    # under construction
    W, H = 200, 40
    sk = font(SILKB, 8)
    fr = []
    for i in range(8):
        f = Image.new('RGBA', (W, H), hexc('#1a1a1a'))
        d = ImageDraw.Draw(f)
        for y0 in (0, H - 7):
            for x in range(-8, W + 8):
                k = (x + i * 2) % 16
                d.line((x, y0, x + 6, y0 + 6), fill=hexc('#ffd23f') if k < 8 else hexc('#1a1a1a'))
        d.rectangle((0, 7, W, H - 8), fill=hexc('#2a1208'))
        text_center(f, 'PARDON THE FLUFF', sk, 10, hexc('#ffd23f'), hexc('#000000'))
        text_center(f, 'DEN UNDER CONSTRUCTION', font(SILK, 8), 21, hexc('#ffffff') if i % 4 < 2 else hexc('#ff8f1f'), hexc('#000000'))
        fr.append(f)
    save_gif(fr, p('construction.gif'), 130)

    # browser throbber: a comet orbiting a paw
    fr = []
    for i in range(10):
        f = Image.new('RGBA', (32, 32), hexc('#14082c'))
        d = ImageDraw.Draw(f)
        paw_shape(d, 16, 18, 1.8, hexc('#ff8f1f'))
        for k in range(4):
            a = (i - k * .5) / 10 * math.tau
            x, y = 16 + math.cos(a) * 12, 16 + math.sin(a) * 12
            c = ['#ffffff', '#ffd23f', '#ff8f1f', '#7a2a08'][k]
            d.rectangle((x - 1, y - 1, x + 1, y + 1), fill=hexc(c))
        fr.append(f)
    save_gif(fr, p('throbber.gif'), 80)
    f = Image.new('RGBA', (32, 32), hexc('#14082c'))
    d = ImageDraw.Draw(f)
    paw_shape(d, 16, 18, 1.8, hexc('#ff8f1f'))
    f.save(p('throbber-still.png'))

    # flame strip for the footer
    W, H, N = 128, 20, 8
    rnd = random.Random(9)
    fr = []
    cols = ['#7a2a08', '#c94a10', '#ff8f1f', '#ffd23f', '#fff6c2']
    for i in range(N):
        f = layer(W, H)
        d = ImageDraw.Draw(f)
        for x in range(W):
            h = 8 + math.sin(x * .35 + i / N * math.tau) * 4 + math.sin(x * .13 - i / N * math.tau * 2) * 4 + ((x * 7) % 5)
            for y in range(int(h)):
                k = min(4, int((1 - y / max(1, h)) * 5))
                if rnd.random() < .05 + y / h * .3 and k < 4:
                    k = max(0, k - 1)
                d.point((x, H - 1 - y), fill=hexc(cols[k]))
        fr.append(f)
    save_gif(fr, p('flames.gif'), 110)

    # favicon
    f = layer(32, 32)
    f.alpha_composite(mini_front().crop((0, 0, 32, 23)), (0, 5))
    f.save(p('favicon.png'))
    fr = []
    for e in ('open', 'open', 'blink', 'open', 'happy'):
        g = layer(32, 32)
        g.alpha_composite(mini_front(e).crop((0, 0, 32, 23)), (0, 5))
        fr.append(g)
    save_gif(fr, p('favicon.gif'), 400)


def make_social_card():
    """1200x630 link preview: the logo over the sunset dock, on the starfield."""
    W, H = 1200, 630
    card = Image.new('RGBA', (W, H), hexc('#08031c'))
    stars = Image.open(p('stars-still.png')).convert('RGBA')
    for y in range(0, H, stars.height):
        for x in range(0, W, stars.width):
            card.alpha_composite(stars, (x, y))
    logo = scale(Image.open(p('logo-still.png')).convert('RGBA'), 2)
    card.alpha_composite(logo, ((W - logo.width) // 2, 8))
    sunset = Image.open(p('sunset.gif'))
    sunset.seek(3)
    scene = scale(sunset.convert('RGBA'), 4)
    d = ImageDraw.Draw(card)
    left, top = (W - scene.width) // 2, H - scene.height - 14
    d.rectangle((left - 6, top - 6, left + scene.width + 5, top + scene.height + 5), fill=hexc('#ffd23f'))
    card.alpha_composite(scene, (left, top))
    card.convert('RGB').save(p('social-card.png'), optimize=True)


def make_gallery(src):
    if not src or not os.path.isdir(src):
        print('skip gallery (no source folder)')
        return
    items = [('scene-about.png', 'snap-flowers.png', (0, 40, 900, 1100)),
             ('scene-hero-portrait-600.png', 'snap-sunset.png', (0, 260, 600, 1040)),
             ('scene-live.png', 'snap-deck.png', (0, 90, 720, 1040)),
             ('scene-community.png', 'snap-beach.png', (0, 320, 900, 1240)),
             ('scene-projects.png', 'snap-party.png', None)]
    for name, out, box in items:
        im = Image.open(os.path.join(src, name)).convert('RGB')
        if box:
            im = im.crop(box)
        w = 256
        h = round(im.height * w / im.width)
        im = im.resize((w, h), Image.LANCZOS)
        pal = im.quantize(32, method=Image.MEDIANCUT)
        im.quantize(palette=pal, dither=Image.FLOYDSTEINBERG).save(p(out), optimize=True)


if __name__ == '__main__':
    make_characters()
    make_logo()
    make_stars()
    make_sunset()
    make_flowers()
    make_ufo()
    make_fallers()
    make_cursors()
    make_buttons()
    make_decor()
    make_social_card()
    make_gallery(sys.argv[1] if len(sys.argv) > 1 else None)
    total = sum(os.path.getsize(p(f)) for f in os.listdir(OUT))
    print(len(os.listdir(OUT)), 'files', total // 1024, 'KB')
