"""Original pixel sprites of Sammy (orange fox, gold mane) and Mello (blue puppy)."""
import math
import random
from PIL import ImageDraw
from px import hexc, layer, outline, shade, over, flip, thick_line

LINE = hexc('#2a1208')

SAMMY = dict(
    fur=hexc('#f0842a'), fur_lo=hexc('#c25a18'), fur_hi=hexc('#ffb164'),
    cream=hexc('#fff0dc'), cream_lo=hexc('#e6c8a8'),
    mane=hexc('#e9c257'), mane_lo=hexc('#b58632'), mane_hi=hexc('#ffeaa0'), root=hexc('#7a4a1e'),
    top=hexc('#6f4b20'), top_lo=hexc('#4f3314'), top_hi=hexc('#8d6732'),
    shorts=hexc('#eadbc0'), shorts_lo=hexc('#c6b08c'), lace=hexc('#fff8ea'),
    sock_a=hexc('#d8942c'), sock_b=hexc('#fff6e6'),
    paw=hexc('#5c4b45'), paw_lo=hexc('#3c302c'), toe=hexc('#8a7468'),
    nose=hexc('#2b2020'), iris=hexc('#e0921e'), pupil=hexc('#2b160a'),
    glass=hexc('#16100e'), lens=hexc('#ffffff'), gold=hexc('#ffd23f'), gold_lo=hexc('#bd8416'),
    blush=hexc('#ffa58a'), line=LINE, tongue=hexc('#ff7f8e'),
)

MELLO = dict(SAMMY,
    fur=hexc('#2f66d8'), fur_lo=hexc('#1c3f9c'), fur_hi=hexc('#5f96f2'),
    cream=hexc('#fdf6f2'), cream_lo=hexc('#d3d8ea'),
    mane=hexc('#8fd2f8'), mane_lo=hexc('#5aa3dc'), mane_hi=hexc('#cdeeff'), root=hexc('#2f66d8'),
    top=hexc('#16235e'), top_lo=hexc('#0d1640'), top_hi=hexc('#2a3d8c'),
    shorts=hexc('#16235e'), shorts_lo=hexc('#0d1640'), lace=hexc('#8fd2f8'),
    sock_a=hexc('#2f66d8'), sock_b=hexc('#fdf6f2'),
    paw=hexc('#fdf6f2'), paw_lo=hexc('#d3d8ea'), toe=hexc('#1c1c30'),
    nose=hexc('#1c1c30'), iris=hexc('#ff4f7a'), pupil=hexc('#201030'),
    glass=hexc('#2f5be0'), gold=hexc('#8fd2f8'), gold_lo=hexc('#5aa3dc'),
    blush=hexc('#ff9ab0'), line=hexc('#0e1238'),
)


def ramp(P):
    return {
        P['fur']: (P['fur_lo'], P['fur_hi']),
        P['cream']: (P['cream_lo'], None),
        P['mane']: (P['mane_lo'], P['mane_hi']),
        P['top']: (P['top_lo'], P['top_hi']),
        P['shorts']: (P['shorts_lo'], None),
        P['paw']: (P['paw_lo'], None),
    }


def spikes(d, cx, cy, r0, a0, a1, n, length, col, seed, sway=0.0, width=.42):
    """Radial hair spikes around a centre, angles in degrees."""
    rnd = random.Random(seed)
    for i in range(n):
        a = math.radians(a0 + (a1 - a0) * i / max(1, n - 1))
        ln = length * (0.72 + rnd.random() * .5)
        w = width
        tip_a = a + sway * (.6 + rnd.random() * .6)
        p0 = (cx + math.cos(a - w) * r0, cy + math.sin(a - w) * r0)
        p1 = (cx + math.cos(a + w) * r0, cy + math.sin(a + w) * r0)
        tip = (cx + math.cos(tip_a) * (r0 + ln), cy + math.sin(tip_a) * (r0 + ln))
        d.polygon([p0, tip, p1], fill=col)


def draw_tail(P, x0, y0, phase, W, H, big=1.0):
    t = layer(W, H)
    d = ImageDraw.Draw(t)
    wag = math.sin(phase * math.tau)
    pts = []
    for i in range(10):
        u = i / 9
        x = x0 + u * 20 * big + wag * u * u * 8
        y = y0 - u * u * 24 * big + math.sin(u * 3) * 2
        r = (3.5 + math.sin(u * math.pi) * 5.5) * big
        pts.append((x, y, r))
    for i, (x, y, r) in enumerate(pts):
        col = P['fur'] if i < 6 else P['cream']
        d.ellipse((x - r, y - r, x + r, y + r), fill=col)
    # fluffy tip
    x, y, r = pts[-1]
    d.polygon([(x - r, y), (x + wag * 2, y - r - 5), (x + r, y)], fill=P['cream'])
    t = shade(t, ramp(P), 2, 2)
    return outline(t, P['line'])


# ---------------------------------------------------------------- small 32x32 sprites

def mini_head(P, d, cx, cy, side=False, eye='open', mouth='smile'):
    L = P['line']
    if side:
        # head facing right
        d.polygon([(cx - 6, cy - 3), (cx - 7, cy - 11), (cx - 1, cy - 5)], fill=P['fur'])
        d.polygon([(cx - 1, cy - 4), (cx + 1, cy - 11), (cx + 4, cy - 4)], fill=P['fur'])
        d.point((cx + 1, cy - 8), fill=P['cream'])
        d.line((cx + 1, cy - 7, cx + 1, cy - 6), fill=P['cream'])
        d.ellipse((cx - 7, cy - 6, cx + 5, cy + 5), fill=P['fur'])
        d.polygon([(cx + 2, cy - 1), (cx + 11, cy + 2), (cx + 10, cy + 4), (cx + 1, cy + 5), (cx - 3, cy + 3)], fill=P['cream'])
        d.polygon([(cx + 2, cy - 3), (cx + 10, cy + 1), (cx + 2, cy + 1)], fill=P['fur'])
        d.rectangle((cx + 10, cy, cx + 11, cy + 2), fill=P['nose'])
        d.point((cx + 8, cy + 4), fill=L)
        d.point((cx + 7, cy + 4), fill=L)
        # eye + glasses
        d.rectangle((cx + 1, cy - 3, cx + 6, cy + 1), outline=P['glass'])
        if eye == 'open':
            d.rectangle((cx + 3, cy - 2, cx + 4, cy), fill=P['pupil'])
            d.point((cx + 3, cy - 2), fill=P['lens'])
        else:
            d.line((cx + 2, cy, cx + 5, cy), fill=L)
        d.line((cx - 5, cy - 2, cx + 1, cy - 2), fill=P['glass'])
    else:
        for s in (-1, 1):
            d.polygon([(cx + s * 7, cy - 3), (cx + s * 9, cy - 12), (cx + s * 2, cy - 6)], fill=P['fur'])
            d.polygon([(cx + s * 6, cy - 4), (cx + s * 8, cy - 9), (cx + s * 4, cy - 6)], fill=P['cream'])
        d.ellipse((cx - 8, cy - 7, cx + 8, cy + 6), fill=P['fur'])
        for s in (-1, 1):
            d.polygon([(cx + s * 7, cy), (cx + s * 11, cy + 3), (cx + s * 8, cy + 4), (cx + s * 5, cy + 7)], fill=P['cream'])
        d.ellipse((cx - 7, cy - 1, cx + 7, cy + 7), fill=P['cream'])
        d.polygon([(cx - 6, cy - 2), (cx + 6, cy - 2), (cx + 2, cy + 3), (cx - 2, cy + 3)], fill=P['fur'])
        d.rectangle((cx - 1, cy + 2, cx + 1, cy + 3), fill=P['nose'])
        if mouth == 'open':
            d.rectangle((cx - 1, cy + 5, cx + 1, cy + 6), fill=hexc('#ff7f8e'))
        else:
            d.point((cx - 2, cy + 5), fill=L)
            d.point((cx + 2, cy + 5), fill=L)
            d.line((cx - 1, cy + 6, cx + 1, cy + 6), fill=L)
        for s in (-1, 1):
            ex = cx + s * 4
            d.rectangle((ex - 3, cy - 3, ex + 3, cy + 2), outline=P['glass'])
            if eye == 'open':
                d.rectangle((ex - 1, cy - 2, ex, cy + 1), fill=P['pupil'])
                d.point((ex - 1, cy - 2), fill=P['lens'])
            elif eye == 'happy':
                d.line((ex - 2, cy, ex, cy - 2), fill=L)
                d.line((ex, cy - 2, ex + 2, cy), fill=L)
            else:
                d.line((ex - 2, cy, ex + 2, cy), fill=L)
        d.line((cx - 1, cy - 2, cx + 1, cy - 2), fill=P['glass'])


def mini_mane(P, d, cx, cy, side=False, sway=0):
    if side:
        for tx, ty in [(-10, -7), (-13, -3), (-13, 2), (-10, 6), (-6, 8), (-4, -11)]:
            d.polygon([(cx - 3, cy - 5), (cx - 3, cy + 5), (cx + tx + sway, cy + ty)], fill=P['mane'])
        d.ellipse((cx - 7, cy - 8, cx + 3, cy - 2), fill=P['mane'])
        for tx, ty in [(-3, -11), (1, -12), (5, -6)]:
            d.polygon([(cx - 3, cy - 6), (cx + 4, cy - 6), (cx + tx + sway, cy + ty)], fill=P['mane'])
    else:
        for a in range(150, 400, 26):
            r = math.radians(a)
            d.polygon([(cx + math.cos(r - .5) * 8, cy + math.sin(r - .5) * 7),
                       (cx + math.cos(r + .5) * 8, cy + math.sin(r + .5) * 7),
                       (cx + math.cos(r) * 13 + sway, cy + math.sin(r) * 12)], fill=P['mane'])


def mini_bangs(P, d, cx, cy, sway=0):
    d.ellipse((cx - 6, cy - 10, cx + 6, cy - 6), fill=P['mane'])
    for tx, ty in [(-5, -4), (-1, -5), (3, -4), (6, -5)]:
        d.polygon([(cx + tx - 3, cy - 8), (cx + tx + 3, cy - 8), (cx + tx + sway, cy + ty)], fill=P['mane'])
    for tx, ty in [(-4, -13), (1, -14), (5, -12)]:
        d.polygon([(cx + tx - 3, cy - 8), (cx + tx + 3, cy - 8), (cx + tx + sway, cy + ty)], fill=P['mane'])


def mini_tail(P, d, x0, y0, phase, dirn=1, up=1.0):
    wag = math.sin(phase * math.tau)
    for i in range(7):
        u = i / 6
        x = x0 + dirn * u * 10 + wag * u * 3
        y = y0 - u * u * 11 * up
        r = 1.6 + math.sin(u * math.pi) * 2.6
        d.ellipse((x - r, y - r, x + r, y + r), fill=P['fur'] if i < 4 else P['cream'])


def mini_run(phase, P=SAMMY):
    """Facing right, 40x32."""
    W, H = 40, 32
    img = layer(W, H)
    d = ImageDraw.Draw(img)
    a = math.sin(phase * math.tau)
    b = math.cos(phase * math.tau)
    bob = round(abs(b) * -1.5)
    hx, hy = 23, 11 + bob
    mini_tail(P, d, 13, 21 + bob, phase * 2, -1, .55)
    # far leg + arm
    hip = (17, 23 + bob)
    k = a * .9
    fx, fy = hip[0] - math.sin(k) * 7, hip[1] + math.cos(k) * 7
    d.line((*hip, fx, fy), fill=P['sock_a'], width=4)
    d.ellipse((fx - 2, fy - 1, fx + 3, fy + 2), fill=P['paw'])
    thick_line(d, [(18, 17 + bob), (18 + a * 4, 22 + bob)], 3, P['fur_lo'])
    # torso
    d.polygon([(14, 15 + bob), (21, 15 + bob), (21, 21 + bob), (14, 21 + bob)], fill=P['top'])
    d.polygon([(13, 21 + bob), (21, 21 + bob), (21, 25 + bob), (13, 25 + bob)], fill=P['shorts'])
    # near leg with stripes
    fx, fy = hip[0] + math.sin(k) * 7, hip[1] + math.cos(k) * 7
    for i in range(8):
        u = i / 7
        x = hip[0] + (fx - hip[0]) * u
        y = hip[1] + (fy - hip[1]) * u
        d.ellipse((x - 2, y - 1, x + 2, y + 1), fill=P['sock_a'] if (i // 2) % 2 == 0 else P['sock_b'])
    d.ellipse((fx - 2, fy - 1, fx + 4, fy + 2), fill=P['paw'])
    # near arm
    thick_line(d, [(17, 17 + bob), (17 - a * 5, 22 + bob)], 3, P['fur'])
    # head
    mini_mane(P, d, hx, hy, True, round(-abs(b) * 2))
    mini_head(P, d, hx, hy, True)
    if P is SAMMY:
        d.point((hx - 2, 16 + bob), fill=P['gold'])
        d.point((hx - 3, 17 + bob), fill=P['gold'])
        d.point((hx - 5, 17 + bob), fill=P['gold'])
    return outline(img, P['line'])


def mini_front(eye='open', phase=0.0, mouth='smile', P=SAMMY, bob=0):
    """Sitting chibi, 32x32."""
    W, H = 32, 32
    img = layer(W, H)
    d = ImageDraw.Draw(img)
    cx, cy = 15, 12 + bob
    mini_tail(P, d, 19, 27, phase, 1, .9)
    # body
    d.polygon([(cx - 4, 19), (cx + 4, 19), (cx + 5, 25), (cx - 5, 25)], fill=P['top'])
    d.polygon([(cx - 6, 25), (cx + 6, 25), (cx + 6, 28), (cx - 6, 28)], fill=P['shorts'])
    # legs folded
    for s in (-1, 1):
        for i in range(5):
            d.rectangle((cx + s * 3 - 2 + s * i // 2, 27 + i // 3, cx + s * 3 + 2 + s * i // 2, 28 + i // 3),
                        fill=P['sock_a'] if i % 2 == 0 else P['sock_b'])
        d.ellipse((cx + s * 6 - 2, 28, cx + s * 6 + 2, 31), fill=P['paw'])
    # arms
    d.line((cx - 5, 20, cx - 6, 25), fill=P['fur'], width=2)
    d.line((cx + 5, 20, cx + 6, 25), fill=P['fur'], width=2)
    if P is SAMMY:
        for x in range(cx - 3, cx + 4):
            d.point((x, 21 - abs(x - cx) // 2 + 0), fill=P['gold'])
    mini_mane(P, d, cx, cy, False)
    mini_head(P, d, cx, cy, False, eye, mouth)
    mini_bangs(P, d, cx, cy)
    return outline(img, P['line'])


def mini_sleep(phase=0.0, P=SAMMY):
    """Curled-up nap, 32x32 (bottom aligned)."""
    W, H = 32, 32
    img = layer(W, H)
    d = ImageDraw.Draw(img)
    br = round(math.sin(phase * math.tau))
    # body curl
    d.ellipse((5, 16 - br, 27, 30), fill=P['fur'])
    d.ellipse((4, 22, 20, 30), fill=P['cream'])
    # tail over the front
    for i in range(7):
        u = i / 6
        x = 27 - u * 16
        y = 26 + math.sin(u * 3) * 2
        r = 2 + math.sin(u * math.pi) * 2.2
        d.ellipse((x - r, y - r, x + r, y + r), fill=P['fur'] if i < 4 else P['cream'])
    # sock stripe peek
    for i in range(3):
        d.rectangle((22 + i * 2, 19 - br, 23 + i * 2, 22), fill=P['sock_a'] if i % 2 == 0 else P['sock_b'])
    # head
    cx, cy = 11, 20
    d.ellipse((cx - 10, cy - 6, cx + 4, cy + 3), fill=P['mane'])
    d.polygon([(cx - 5, cy - 4), (cx - 7, cy - 11), (cx - 1, cy - 6)], fill=P['fur'])
    d.polygon([(cx + 1, cy - 4), (cx + 3, cy - 11), (cx + 6, cy - 4)], fill=P['fur'])
    d.ellipse((cx - 7, cy - 6, cx + 7, cy + 6), fill=P['fur'])
    d.ellipse((cx - 6, cy, cx + 6, cy + 7), fill=P['cream'])
    d.rectangle((cx - 1, cy + 2, cx + 1, cy + 3), fill=P['nose'])
    for s in (-1, 1):
        d.line((cx + s * 4 - 2, cy, cx + s * 4 + 2, cy), fill=P['line'])
    d.ellipse((cx - 5, cy - 8, cx + 5, cy - 3), fill=P['mane'])
    return outline(img, P['line'])
