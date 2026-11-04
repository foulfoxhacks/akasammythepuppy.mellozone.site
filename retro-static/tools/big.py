"""The big front-facing Sammy (and palette-swapped Mello) used on the pages."""
import math
from PIL import ImageDraw
from px import hexc, layer, outline, shade, over, thick_line
from sprites import SAMMY, MELLO, ramp, spikes, draw_tail


def draw_head(P, cx, hy, eye='open', mouth='smile', sway=0.0, glint=-1, chain=True, ear_tw=0, W=96, H=116):
    back = layer(W, H)
    d = ImageDraw.Draw(back)
    # long locks falling to the shoulders, then the lion-ish fan around the head
    spikes(d, cx - 3, hy + 4, 13, 108, 132, 3, 21, P['mane_lo'], 21, sway * 1.4, .36)
    spikes(d, cx + 3, hy + 4, 13, 48, 72, 3, 21, P['mane_lo'], 22, sway * 1.4, .36)
    spikes(d, cx, hy, 15, 150, 390, 11, 14, P['mane_lo'], 7, sway, .36)
    spikes(d, cx, hy, 14, 140, 400, 10, 11, P['mane'], 8, sway, .34)
    spikes(d, cx - 2, hy + 4, 12, 116, 134, 2, 16, P['mane'], 23, sway * 1.4, .3)
    spikes(d, cx + 2, hy + 4, 12, 46, 64, 2, 16, P['mane'], 24, sway * 1.4, .3)
    back = outline(back, P['line'])

    head = layer(W, H)
    d = ImageDraw.Draw(head)
    # ears
    for s in (-1, 1):
        tw = ear_tw if s == 1 else 0
        d.polygon([(cx + s * 17, hy - 4), (cx + s * (24 + tw), hy - 33 + abs(tw)), (cx + s * 5, hy - 13)], fill=P['fur'])
        d.polygon([(cx + s * 15, hy - 8), (cx + s * (21 + tw), hy - 27 + abs(tw)), (cx + s * 9, hy - 13)], fill=P['cream'])
        d.polygon([(cx + s * 19, hy - 21), (cx + s * (24 + tw), hy - 33 + abs(tw)), (cx + s * 16, hy - 24)], fill=P['fur_lo'])
    # skull + cheeks
    d.ellipse((cx - 18, hy - 16, cx + 18, hy + 14), fill=P['fur'])
    for s in (-1, 1):
        d.polygon([(cx + s * 15, hy + 1), (cx + s * 25, hy + 8), (cx + s * 18, hy + 9),
                   (cx + s * 22, hy + 14), (cx + s * 14, hy + 14), (cx + s * 15, hy + 17), (cx + s * 7, hy + 14)],
                  fill=P['cream'])
    d.ellipse((cx - 17, hy + 1, cx + 17, hy + 16), fill=P['cream'])
    for s in (-1, 1):
        d.ellipse((cx + s * 9 - 7, hy - 7, cx + s * 9 + 7, hy + 7), fill=P['cream'])
    d.polygon([(cx - 6, hy - 9), (cx + 6, hy - 9), (cx + 3, hy + 6), (cx - 3, hy + 6)], fill=P['fur'])
    head = shade(head, ramp(P), 2, 2)
    d = ImageDraw.Draw(head)
    # muzzle + nose
    d.ellipse((cx - 7, hy + 6, cx + 7, hy + 15), fill=P['cream'])
    d.rectangle((cx - 3, hy + 5, cx + 3, hy + 7), fill=P['nose'])
    d.rectangle((cx - 2, hy + 8, cx + 2, hy + 8), fill=P['nose'])
    d.point((cx - 1, hy + 5), fill=hexc('#7a6a6a'))
    d.point((cx - 2, hy + 6), fill=hexc('#5a4a4a'))
    # mouth
    L = P['line']
    d.line((cx, hy + 9, cx, hy + 10), fill=L)
    if mouth == 'smile':
        d.line((cx - 4, hy + 10, cx - 1, hy + 11), fill=L)
        d.line((cx + 1, hy + 11, cx + 4, hy + 10), fill=L)
    elif mouth == 'open':
        d.rectangle((cx - 3, hy + 11, cx + 3, hy + 13), fill=L)
        d.rectangle((cx - 2, hy + 12, cx + 2, hy + 13), fill=P['tongue'])
        d.line((cx - 5, hy + 10, cx - 3, hy + 11), fill=L)
        d.line((cx + 3, hy + 11, cx + 5, hy + 10), fill=L)
    elif mouth == 'blep':
        d.line((cx - 4, hy + 10, cx - 1, hy + 11), fill=L)
        d.line((cx + 1, hy + 11, cx + 4, hy + 10), fill=L)
        d.rectangle((cx + 1, hy + 12, cx + 3, hy + 13), fill=P['tongue'])
    for s in (-1, 1):
        d.line((cx + s * 14, hy + 9, cx + s * 11, hy + 9), fill=P['blush'])
        d.line((cx + s * 15, hy + 10, cx + s * 12, hy + 10), fill=P['blush'])
    # eyes
    for s in (-1, 1):
        ex = cx + s * 9
        ey = hy
        if eye == 'open':
            d.ellipse((ex - 4, ey - 5, ex + 4, ey + 5), fill=P['iris'])
            d.ellipse((ex - 3, ey - 2, ex + 3, ey + 5), fill=P['pupil'])
            d.rectangle((ex - 3, ey - 4, ex - 1, ey - 2), fill=P['lens'])
            d.point((ex + 2, ey + 3), fill=P['lens'])
            d.point((ex + 1, ey + 3), fill=P['iris'])
        elif eye == 'blink':
            d.line((ex - 4, ey + 2, ex + 4, ey + 2), fill=L)
            d.point((ex - 5, ey + 1), fill=L)
            d.point((ex + 5, ey + 1), fill=L)
        elif eye == 'happy':
            d.line((ex - 4, ey + 2, ex, ey - 2), fill=L, width=2)
            d.line((ex, ey - 2, ex + 4, ey + 2), fill=L, width=2)
        elif eye == 'heart':
            hc = hexc('#ff4f8a')
            d.rectangle((ex - 4, ey - 3, ex - 1, ey), fill=hc)
            d.rectangle((ex + 1, ey - 3, ex + 4, ey), fill=hc)
            d.rectangle((ex - 3, ey, ex + 3, ey + 2), fill=hc)
            d.rectangle((ex - 1, ey + 3, ex + 1, ey + 3), fill=hc)
            d.point((ex, ey + 4), fill=hc)
    # glasses
    G = P['glass']
    for s in (-1, 1):
        ex = cx + s * 9
        d.rounded_rectangle((ex - 7, hy - 7, ex + 7, hy + 6), 2, outline=G)
        d.line((ex - 5, hy - 6, ex + 5, hy - 6), fill=G)
        if eye in ('open', 'heart'):
            d.point((ex + 5, hy - 4), fill=P['lens'])
            d.point((ex + 4, hy - 3), fill=P['lens'])
            d.point((ex + 5, hy - 3), fill=P['lens'])
    d.line((cx - 2, hy - 3, cx + 2, hy - 3), fill=G)
    d.line((cx - 20, hy - 4, cx - 17, hy - 4), fill=G)
    d.line((cx + 17, hy - 4, cx + 20, hy - 4), fill=G)
    # nose chain: temple -> sagging across the cheek -> nose
    if chain:
        x0, y0, x1, y1 = cx + 20, hy - 3, cx + 3, hy + 7
        for i in range(19):
            t = i / 18
            x = x0 + (x1 - x0) * t
            y = y0 + (y1 - y0) * t + math.sin(t * math.pi) * 8
            c = P['gold'] if i % 2 == 0 else P['gold_lo']
            if i == glint:
                c = hexc('#ffffff')
            d.point((round(x), round(y)), fill=c)
    head = outline(head, P['line'])

    # bangs + quiff
    bang = layer(W, H)
    d = ImageDraw.Draw(bang)
    sw = round(sway * 8)
    d.ellipse((cx - 13, hy - 20, cx + 13, hy - 9), fill=P['mane'])
    for tx, ty, lean in [(-12, -7, -3), (-7, -7, -2), (-1, -8, -1), (5, -8, 2), (11, -9, 3)]:
        d.polygon([(cx + tx - 4, hy - 13), (cx + tx + 4, hy - 13), (cx + tx + lean + sw, hy + ty)], fill=P['mane'])
    for tx, ty, lean in [(-7, -28, -5), (0, -32, -1), (7, -28, 5)]:
        d.polygon([(cx + tx - 5, hy - 15), (cx + tx + 5, hy - 15), (cx + tx + lean + sw, hy + ty)], fill=P['mane'])
    bang = shade(bang, ramp(P), 2, 2)
    d = ImageDraw.Draw(bang)
    for x, y0, y1 in [(-8, -18, -12), (-2, -20, -13), (4, -19, -13), (9, -17, -12)]:
        d.line((cx + x, hy + y0, cx + x + 1, hy + y1), fill=P['root'])
    bang = outline(bang, P['line'])
    over(head, bang)
    return back, head


def sammy_full(phase=0.0, eye='open', mouth='smile', wave=None, bob=0, glint=-1, sway=0.0, P=SAMMY, ear_tw=0):
    """Front-facing chibi on a 96 x 116 canvas. `wave` = None or the raised arm angle in degrees."""
    W, H = 96, 116
    img = layer(W, H)
    cx = 40
    hy = 38 + bob
    back, head = draw_head(P, cx, hy, eye, mouth, sway, glint, chain=(P is SAMMY), ear_tw=ear_tw, W=W, H=H)
    over(img, back)
    over(img, draw_tail(P, cx + 9, 82 + bob, phase, W, H))

    legs = layer(W, H)
    d = ImageDraw.Draw(legs)
    y0, feet_y = 80, 106
    for s in (-1, 1):
        for y in range(y0, feet_y):
            k = (y - y0) / (feet_y - y0)
            xo = s * (6.5 - k * 1.5)
            hw = 6.0 - k * 2.6
            band = (y - y0) // 3
            d.line((cx + xo - hw, y, cx + xo + hw, y), fill=P['sock_a'] if band % 2 == 0 else P['sock_b'])
    legs = outline(legs, P['line'])
    d = ImageDraw.Draw(legs)
    for s in (-1, 1):
        fx = cx + s * 6
        d.ellipse((fx - 7, feet_y - 3, fx + 6, feet_y + 5), fill=P['paw'], outline=P['line'])
        for t in (-3, 0, 3):
            d.point((fx + t, feet_y + 3), fill=P['toe'])
            d.point((fx + t, feet_y + 2), fill=P['toe'])
    over(img, legs)

    body = layer(W, H)
    d = ImageDraw.Draw(body)
    # midriff with fishnet
    d.polygon([(cx - 8, 64 + bob), (cx + 8, 64 + bob), (cx + 8, 73 + bob), (cx - 8, 73 + bob)], fill=P['fur'])
    for y in range(65 + bob, 74 + bob):
        for x in range(cx - 8, cx + 9):
            if (x + y) % 4 == 0 or (x - y) % 4 == 0:
                d.point((x, y), fill=P['lace'])
    # high-waisted shorts, wide hips
    d.polygon([(cx - 9, 72 + bob), (cx + 9, 72 + bob), (cx + 13, 84), (cx + 1, 85), (cx, 82), (cx - 1, 85), (cx - 13, 84)],
              fill=P['shorts'])
    # ribbed sleeveless turtleneck
    d.polygon([(cx - 10, 54 + bob), (cx + 10, 54 + bob), (cx + 10, 65 + bob), (cx - 10, 65 + bob)], fill=P['top'])
    body = shade(body, ramp(P), 2, 1)
    d = ImageDraw.Draw(body)
    for x in range(cx - 9, cx + 10, 3):
        d.line((x, 57 + bob, x, 64 + bob), fill=P['top_lo'])
    for i in range(3):
        y = 74 + i * 3 + bob // 2
        d.line((cx - 3, y, cx + 3, y + 2), fill=P['lace'])
        d.line((cx + 3, y, cx - 3, y + 2), fill=P['lace'])
    d.line((cx - 9, 73 + bob, cx + 9, 73 + bob), fill=P['lace'])
    body = outline(body, P['line'])
    over(img, body)

    # turtleneck collar
    col = layer(W, H)
    d = ImageDraw.Draw(col)
    d.rectangle((cx - 7, 50 + bob, cx + 7, 56 + bob), fill=P['top_hi'])
    for x in range(cx - 6, cx + 7, 2):
        d.line((x, 50 + bob, x, 56 + bob), fill=P['top'])
    col = outline(col, P['line'])
    over(img, col)

    # gold chains
    if P is SAMMY:
        chains = layer(W, H)
        d = ImageDraw.Draw(chains)
        for rx, ry, yy in [(7, 4, 56), (9, 6, 55), (9, 9, 55)]:
            for i in range(40):
                a = math.pi * i / 39
                x = cx + math.cos(a) * rx
                y = yy + bob + math.sin(a) * ry
                c = P['gold'] if (i // 2) % 2 == 0 else P['gold_lo']
                if glint >= 0 and abs(i - (glint * 3 % 40)) < 2:
                    c = hexc('#ffffff')
                d.point((round(x), round(y)), fill=c)
        over(img, chains)

    # arms
    arm = layer(W, H)
    d = ImageDraw.Draw(arm)
    thick_line(d, [(cx - 12, 58 + bob), (cx - 16, 68 + bob), (cx - 15, 76 + bob)], 5, P['fur'])
    d.line((cx - 18, 75 + bob, cx - 13, 75 + bob), fill=P['gold'])
    d.ellipse((cx - 19, 77 + bob, cx - 12, 84 + bob), fill=P['paw'])
    sh = (cx + 12, 58 + bob)
    if wave is None:
        thick_line(d, [sh, (cx + 16, 68 + bob), (cx + 15, 76 + bob)], 5, P['fur'])
        d.line((cx + 13, 75 + bob, cx + 18, 75 + bob), fill=P['gold'])
        d.ellipse((cx + 12, 77 + bob, cx + 19, 84 + bob), fill=P['paw'])
    else:
        a = math.radians(wave)
        el = (sh[0] + 9, sh[1] - 1)
        hd = (el[0] + math.cos(a) * 15, el[1] + math.sin(a) * 15)
        thick_line(d, [sh, el, hd], 5, P['fur'])
        d.ellipse((hd[0] - 4, hd[1] - 4, hd[0] + 4, hd[1] + 4), fill=P['paw'])
    arm = shade(arm, ramp(P), 1, 1)
    arm = outline(arm, P['line'])
    over(img, arm)
    over(img, head)
    return img
