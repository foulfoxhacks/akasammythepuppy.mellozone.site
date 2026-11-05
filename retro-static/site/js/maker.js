/* The 88x31 button and blinkie maker. Everything happens in this tab: nothing is sent anywhere.

   A design is a flat object of short keys, the same keys as the data-k attributes in maker.html and
   the share link. build() turns a design into a scene, and frameOf() turns a scene and a frame number
   into raw RGBA pixels. The preview, the thumbnails and both exports all use those same two functions,
   so what you see is what you save.

   Pixels are plotted by hand, so nothing is anti-aliased. Text is the one thing the browser draws, and
   it is thresholded down to 1-bit right away.

   Flash budget: nothing may flash more than 3 times a second. Blink tops out at 2.5 a second, sparkles
   and glitter at about 1.8, and moving patterns repeat every 8 pixels at 1 pixel per 6/100s, about 2.1. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;
  var big = $('big'), one = $('one');
  if (!big || !one || !window.DenGif) return;

  var CREDIT_URL = 'https://retro.akasammythepuppy.me/maker';
  var MAX_TEXT = 32, MAX_FRAMES = 160, MAX_ICON_BYTES = 8 * 1024 * 1024;

  /* ---- what's on the menu ---- */
  var FORMATS = { b: { w: 88, h: 31, word: 'button' }, k: { w: 150, h: 20, word: 'blinkie' } };
  // px is each font's native size: at that size one font pixel lands on one canvas pixel
  var FONTS = {
    p: { label: 'Press Start 2P', family: 'Press Start 2P', px: 8 },
    s: { label: 'Silkscreen', family: 'Silkscreen', px: 8 },
    b: { label: 'Silkscreen Bold', family: 'Silkscreen', px: 8, bold: true },
    v: { label: 'VT323', family: 'VT323', px: 16 }
  };
  var SIZES = { 1: { label: 'Small' }, 2: { label: 'Big' }, 3: { label: 'Huge' } };
  // pad is the extra room an edge needs: left, top, right, bottom
  var EDGES = {
    n: { label: 'None', pad: [0, 0, 0, 0], at: [] },
    s: { label: 'Drop shadow', pad: [0, 0, 1, 1], at: [[1, 1]] },
    d: { label: 'Deep shadow', pad: [0, 0, 2, 2], at: [[2, 2], [1, 1]] },
    o: { label: 'Outline', pad: [1, 1, 1, 1], at: [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] }
  };
  // uses: which color pickers mean anything. loop: frames in one trip of Moving background
  var BACKGROUNDS = {
    solid: { label: 'Solid color', uses: 1, loop: 1 },
    down: { label: 'Gradient down', uses: 2, loop: 32 },
    across: { label: 'Gradient across', uses: 2, loop: 32 },
    check: { label: 'Checkerboard', uses: 2, loop: 8 },
    stripes: { label: 'Slanted stripes', uses: 2, loop: 8 },
    bars: { label: 'Bars', uses: 2, loop: 8 },
    dots: { label: 'Polka dots', uses: 2, loop: 8 },
    grid: { label: 'Neon grid', uses: 2, loop: 8 },
    stars: { label: 'Starfield', uses: 2, loop: 0 }, // 0: one trip is the width of the image
    rainbow: { label: 'Rainbow', uses: 0, loop: 32 },
    clear: { label: 'See-through', uses: 0, loop: 1 }
  };
  var BORDERS = {
    none: { label: 'None', t: 0 },
    line: { label: 'Thin line', t: 1 },
    double: { label: 'Double line', t: 3 },
    out: { label: 'Raised bevel', t: 2 },
    in: { label: 'Sunken bevel', t: 2 },
    glitter: { label: 'Dotted glitter', t: 2 }
  };
  var ANIMS = {
    none: { label: 'None' },
    blink: { label: 'Blink' },
    scroll: { label: 'Scrolling text' },
    cycle: { label: 'Color cycle' },
    sparkle: { label: 'Sparkle' },
    bg: { label: 'Moving background' }
  };

  var PRESETS = [
    { name: 'Starry', a: 'MY COOL', b: 'WEBSITE', n: 'p', e: 's', c: 'ffe14d', d: 'ffffff', o: '2a0a5e', g: 'stars', p: '0a0630', q: 'cfd8ff', r: 'out', s: 'b9a7ff', m: 'sparkle' },
    { name: 'Sunset', a: 'FOXXO', b: 'FAN CLUB', n: 'p', e: 'd', c: 'ffffff', d: 'ffe14d', o: '4a1a8a', g: 'down', p: '4a1a8a', q: 'ff8a2a', r: 'glitter', s: 'ffd23f', m: 'sparkle' },
    { name: 'Hard Hat', a: 'UNDER', b: 'CONSTRUCTION', n: 's', e: 'o', z: '1', c: 'ffe14d', d: 'ffffff', o: '000000', g: 'stripes', p: '000000', q: 'd8a800', r: 'line', s: 'ffd23f', m: 'bg' },
    { name: 'Terminal', a: 'C:\\> HELLO', b: 'WORLD_', n: 'v', e: 'n', c: '33ff66', d: '33ff66', o: '000000', g: 'solid', p: '001400', q: '003300', r: 'in', s: '4a6a4a', m: 'blink' },
    { name: 'Cotton Candy', a: 'CUTENESS', b: 'OVERLOAD', n: 'b', e: 'o', c: 'ffffff', d: 'ffffff', o: 'd8308a', g: 'check', p: 'ffb8e0', q: 'a8e0ff', r: 'glitter', s: 'ff5fb0', m: 'cycle' },
    { name: 'Rainbow', a: 'BE KIND', b: 'ONLINE', n: 'p', e: 'o', c: 'ffffff', d: 'ffffff', o: '000000', g: 'rainbow', p: 'ff0000', q: '0000ff', r: 'out', s: 'c0c0c0', m: 'bg' },
    { name: 'Hot Dog', a: 'ANY BROWSER', b: 'WELCOME', n: 'b', e: 's', c: 'ffff00', d: 'ffffff', o: '000000', g: 'solid', p: 'd80000', q: 'ffff00', r: 'out', s: 'ffff00', m: 'blink' },
    { name: 'Vapor', a: 'SURF THE', b: 'WEB', n: 'b', y: '2', e: 's', c: 'ffffff', d: '5ff0ff', o: '5a0a8a', g: 'grid', p: '1a0640', q: 'ff3fd0', r: 'line', s: '5ff0ff', m: 'bg' },
    { name: 'Spooky', a: 'STAY', b: 'SPOOKY', n: 'v', e: 'n', c: 'd8a8ff', d: 'ff8a2a', o: '000000', g: 'dots', p: '120820', q: '3a1a5a', r: 'double', s: '8a4ad8', m: 'cycle' },
    { name: 'Coffee', a: 'POWERED BY', b: 'COFFEE', n: 's', y: '2', e: 's', c: 'ffe8c0', d: 'ffffff', o: '2a1408', g: 'across', p: '5a3018', q: 'a8703a', r: 'in', s: 'c89860', m: 'sparkle' },
    { name: 'Ocean', a: 'THIS LINE GOES ALL THE WAY ROUND', b: '', n: 'p', e: 's', c: 'ffffff', d: 'ffffff', o: '003a6a', g: 'bars', p: '0a5a9a', q: '0a6aaa', r: 'out', s: '5ab0e0', m: 'scroll' },
    { name: 'Plain', a: 'HELLO', b: '', n: 'p', z: '2', e: 'n', c: '000000', d: '000000', o: 'ffffff', g: 'solid', p: 'c0c0c0', q: 'ffffff', r: 'out', s: 'c0c0c0', m: 'none' }
  ];
  var RANDOM_WORDS = [
    ['HELLO', 'WORLD'], ['STAY', 'WEIRD'], ['COOL', 'ZONE'], ['BARK', 'BARK'], ['YOU ARE', 'HERE'], ['SNACK', 'TIME'],
    ['NO', 'SLEEP'], ['WEB', 'NEIGHBOR'], ['CLICK', 'ME!'], ['TINY', 'BUTTON'], ['MADE', 'BY HAND'], ['LOOK', 'AT THIS']
  ];

  var START = {
    f: 'b', a: '', b: '', z: '1', y: '1', n: 'p', e: 'n', c: 'ffffff', d: 'ffffff', o: '000000',
    g: 'solid', p: '000000', q: 'ffffff', r: 'none', s: 'c0c0c0', m: 'none', v: '2', l: 'l', w: '7'
  };
  // the keys a preset doesn't set fall back to START
  function fromPreset(p) {
    var x = {};
    Object.keys(START).forEach(function (k) { x[k] = p[k] === undefined ? START[k] : p[k]; });
    return x;
  }
  var FRESH = fromPreset(PRESETS[0]);

  /* ---- validation: every value from the form or the share link comes through here ---- */
  function cleanText(v) {
    var out = [];
    Array.from(String(v).replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, '')).forEach(function (ch) {
      var c = ch.codePointAt(0);
      if ((c < 0xd800 || c > 0xdfff) && out.length < MAX_TEXT) out.push(ch); // lone surrogates break URLs
    });
    return out.join('');
  }
  var oneOf = function (table) {
    return function (v) { return Object.prototype.hasOwnProperty.call(table, v) ? v : null; };
  };
  var color = function (v) { return /^#?[0-9a-f]{6}$/i.test(v) ? v.replace('#', '').toLowerCase() : null; };
  var FIELDS = {
    f: oneOf(FORMATS), a: cleanText, b: cleanText, z: oneOf(SIZES), y: oneOf(SIZES), n: oneOf(FONTS), e: oneOf(EDGES),
    c: color, d: color, o: color, g: oneOf(BACKGROUNDS), p: color, q: color, r: oneOf(BORDERS), s: color,
    m: oneOf(ANIMS), v: oneOf({ 1: 1, 2: 1, 3: 1 }), l: oneOf({ l: 1, r: 1 }),
    w: function (v) { return /^[0-9]{1,4}$/.test(v) ? String(+v) : null; }
  };
  var KEYS = Object.keys(FIELDS);

  function readHash() {
    var raw = location.hash.slice(1), found = {}, any = false;
    if (!raw || raw.length > 1500) return null;
    raw.split('&').forEach(function (pair) {
      var at = pair.indexOf('='), k = pair.slice(0, at), v;
      if (at < 1 || !Object.prototype.hasOwnProperty.call(FIELDS, k)) return;
      try { v = decodeURIComponent(pair.slice(at + 1)); } catch (e) { return; }
      v = FIELDS[k](v);
      if (v !== null) { found[k] = v; any = true; }
    });
    if (!any) return null;
    var x = {};
    KEYS.forEach(function (k) { x[k] = found[k] === undefined ? START[k] : found[k]; });
    return x;
  }
  function hashOf(x) {
    return KEYS.map(function (k) { return k + '=' + encodeURIComponent(x[k]); }).join('&');
  }

  /* ---- color ---- */
  function rgb(hex) { var n = parseInt(hex, 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function toHex(c) {
    return c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('');
  }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function fromHsl(h, s, l) {
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    function part(t) {
      t = t - Math.floor(t);
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    return [part(h + 1 / 3) * 255, part(h) * 255, part(h - 1 / 3) * 255];
  }
  function toHsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
    var hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, dif = hi - lo, h = 0, s = 0;
    if (dif) {
      s = dif / (1 - Math.abs(2 * l - 1));
      if (hi === r) h = ((g - b) / dif + 6) % 6;
      else if (hi === g) h = (b - r) / dif + 2;
      else h = (r - g) / dif + 4;
    }
    return [h / 6, s, l];
  }
  function glow(c) { return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }
  var WHITE = [255, 255, 255], BLACK = [0, 0, 0];

  /* ---- small random numbers that come out the same every time for a given seed ---- */
  function seeded(seed) {
    var a = (seed * 2654435761) >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function mod(a, n) { return ((a % n) + n) % n; }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  /* ---- text: draw it once at native size, keep only solid pixels, then scale by whole numbers ---- */
  var scratch = document.createElement('canvas');
  var sctx = scratch.getContext('2d', { willReadFrequently: true });
  var inks = new Map();

  function fontOf(f) { return (f.bold ? 'bold ' : '') + f.px + 'px "' + f.family + '", monospace'; }

  function inkFor(text, fontKey, scale) {
    if (!text.trim()) return null;
    var key = fontKey + scale + text;
    if (inks.has(key)) return inks.get(key);
    var f = FONTS[fontKey], font = fontOf(f);
    sctx.font = font;
    var w = Math.ceil(sctx.measureText(text).width) + 8, h = f.px * 3;
    scratch.width = w; scratch.height = h; // resizing also resets the context
    sctx.font = font;
    sctx.fillStyle = '#000';
    sctx.textBaseline = 'alphabetic';
    sctx.fillText(text, 4, f.px * 2);
    var data = sctx.getImageData(0, 0, w, h).data;
    var left = w, right = -1, top = h, bottom = -1, x, y;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] < 128) continue;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
    var ink = null;
    if (right >= 0) {
      var iw = right - left + 1, ih = bottom - top + 1;
      ink = { w: iw * scale, h: ih * scale, px: new Uint8Array(iw * ih * scale * scale) };
      for (y = 0; y < ink.h; y++) {
        for (x = 0; x < ink.w; x++) {
          var sx = left + Math.floor(x / scale), sy = top + Math.floor(y / scale);
          if (data[(sy * w + sx) * 4 + 3] >= 128) ink.px[y * ink.w + x] = 1;
        }
      }
    }
    if (inks.size > 200) inks.clear();
    inks.set(key, ink);
    return ink;
  }

  /* ---- the optional icon: lives in memory, never in the link ---- */
  var iconImage = null, iconCache = {};

  function iconFor(maxW, maxH) {
    if (!iconImage) return null;
    var key = maxW + 'x' + maxH;
    if (iconCache[key]) return iconCache[key];
    var sw = iconImage.naturalWidth, sh = iconImage.naturalHeight;
    var k = Math.min(1, maxW / sw, maxH / sh);
    var w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = k < 1; // small pixel art stays sharp, big pictures shrink smoothly
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(iconImage, 0, 0, w, h);
    iconCache[key] = { w: w, h: h, px: ctx.getImageData(0, 0, w, h).data };
    return iconCache[key];
  }

  /* ---- scene: everything about a design that doesn't change from frame to frame ---- */
  function timing(x, s) {
    var speed = +x.v - 1, any = s.lines.length > 0;
    if (x.m === 'blink' && any) return { n: 2, delay: [50, 30, 20][speed] };
    if (x.m === 'cycle' && any) return { n: 24, delay: [12, 8, 6][speed] };
    if (x.m === 'sparkle') return { n: 8, delay: [14, 10, 7][speed] };
    if (x.m === 'bg') return { n: BACKGROUNDS[x.g].loop || s.W, delay: [12, 8, 6][speed] };
    if (x.m === 'scroll' && any) {
      var step = speed === 2 ? 2 : 1;
      return { n: Math.min(MAX_FRAMES, Math.ceil(s.period / step)), delay: [10, 6, 6][speed] };
    }
    return { n: 1, delay: 100 };
  }

  function build(x, bare) {
    var fmt = FORMATS[x.f], W = fmt.w, H = fmt.h, t = BORDERS[x.r].t;
    var inner = { x0: t, y0: t, x1: W - t, y1: H - t };
    var area = { x0: inner.x0 + 1, y0: inner.y0, x1: inner.x1 - 1, y1: inner.y1 };
    var icon = bare ? null : iconFor(Math.floor(W * 0.4), inner.y1 - inner.y0 - 2);
    var iconX = 0, iconY = 0;
    if (icon) {
      iconY = inner.y0 + Math.floor((inner.y1 - inner.y0 - icon.h) / 2);
      if (x.l === 'l') { iconX = inner.x0 + 1; area.x0 += icon.w + 2; } else { iconX = inner.x1 - 1 - icon.w; area.x1 -= icon.w + 2; }
    }

    var pad = EDGES[x.e].pad, lines = [];
    [[x.a, x.z, x.c, 1], [x.b, x.y, x.d, 2]].forEach(function (l) {
      var ink = inkFor(l[0], x.n, +l[1]);
      if (ink) lines.push({ ink: ink, color: rgb(l[2]), number: l[3], w: ink.w + pad[0] + pad[2], h: ink.h + pad[1] + pad[3] });
    });
    var aw = area.x1 - area.x0, ah = area.y1 - area.y0, gap = 2, total = 0, widest = 0;
    lines.forEach(function (l) { total += l.h; widest = Math.max(widest, l.w); });
    if (lines.length === 2) {
      if (total + gap > ah) gap = 1;
      total += gap;
    }
    var y = area.y0 + Math.floor((ah - total) / 2);
    lines.forEach(function (l) {
      l.x = l.w > aw && x.m === 'scroll' ? area.x0 : area.x0 + Math.floor((aw - l.w) / 2);
      l.y = y;
      y += l.h + gap;
    });

    var s = {
      x: x, W: W, H: H, inner: inner, area: area, lines: lines, pad: pad, period: aw + widest,
      icon: icon, iconX: iconX, iconY: iconY, tall: total - ah, wide: []
    };
    lines.forEach(function (l) { if (l.w > aw) s.wide.push({ number: l.number, by: l.w - aw }); });
    var plan = timing(x, s);
    s.n = plan.n;
    s.delay = plan.delay;
    s.c1 = rgb(x.p);
    s.c2 = rgb(x.q);
    s.edge = rgb(x.o);
    s.line = rgb(x.s);
    s.stars = x.g === 'stars' ? starsFor(+x.w, W, H) : null;
    s.sparks = x.m === 'sparkle' ? sparksFor(+x.w, inner, glow(s.c1)) : null;
    return s;
  }

  function starsFor(seed, W, H) {
    var r = seeded(seed + W), list = [];
    for (var i = Math.round(W * H / 45); i > 0; i--) {
      list.push({ x: Math.floor(r() * W), y: Math.floor(r() * H), near: r() < 0.3 });
    }
    return list;
  }
  function sparksFor(seed, inner, backdrop) {
    var r = seeded(seed + 101), list = [];
    var w = inner.x1 - inner.x0, h = inner.y1 - inner.y0;
    var tint = backdrop > 0.7 ? [216, 48, 138] : WHITE;
    for (var i = 0, n = Math.max(5, Math.round(w * h / 400)); i < n; i++) {
      list.push({ x: inner.x0 + 1 + Math.floor(r() * (w - 2)), y: inner.y0 + 1 + Math.floor(r() * (h - 2)), phase: (i * 3) % 8, color: i % 3 === 2 ? [255, 225, 77] : tint });
    }
    return list;
  }

  /* ---- plotting ---- */
  function put(buf, W, x, y, c) {
    var i = (y * W + x) * 4;
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
  }
  // 4x4 ordered dither: a few flat colors that read as a smooth blend, like the old days
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function dither(v, x, y) {
    var steps = 6, s = v * steps, lo = Math.floor(s);
    return (lo + ((s - lo) * 16 > BAYER[(y & 3) * 4 + (x & 3)] + 0.5 ? 1 : 0)) / steps;
  }
  function wave(u) { return 1 - Math.abs(2 * (u - Math.floor(u)) - 1); }

  function paintBackground(buf, s, i) {
    var x = s.x, W = s.W, H = s.H, a = s.c1, b = s.c2, g = x.g;
    var t = x.m === 'bg' ? i : 0, px, py, on;
    if (g === 'clear') return;
    if (g === 'stars') {
      for (py = 0; py < H; py++) for (px = 0; px < W; px++) put(buf, W, px, py, a);
      var dim = mix(a, b, 0.5);
      s.stars.forEach(function (st) { put(buf, W, mod(st.x - t * (st.near ? 2 : 1), W), st.y, st.near ? b : dim); });
      return;
    }
    for (py = 0; py < H; py++) {
      for (px = 0; px < W; px++) {
        var c = a;
        if (g === 'down') c = mix(a, b, dither(wave(py / (2 * (H - 1)) + t / 32), px, py));
        else if (g === 'across') c = mix(a, b, dither(wave(px / (2 * (W - 1)) + t / 32), px, py));
        else if (g === 'rainbow') c = fromHsl(Math.floor(((px + py) / W + t / 32) * 32) / 32, 1, 0.5);
        else {
          if (g === 'check') on = (((px + t) >> 2) ^ (py >> 2)) & 1;
          else if (g === 'stripes') on = ((px + py + 8 - t) >> 2) & 1;
          else if (g === 'bars') on = ((py + t) >> 2) & 1;
          else if (g === 'dots') on = ((px + t + (py & 8 ? 4 : 0)) & 7) < 2 && (py & 7) < 2;
          else if (g === 'grid') on = (px & 7) === 0 || ((py + 8 - t) & 7) === 0;
          else on = 0;
          if (on) c = b;
        }
        put(buf, W, px, py, c);
      }
    }
  }

  function ring(k, W, H, plot) {
    var x, y;
    for (x = k; x < W - k; x++) { plot(x, k, true); plot(x, H - 1 - k, false); }
    for (y = k + 1; y < H - 1 - k; y++) { plot(k, y, true); plot(W - 1 - k, y, false); }
  }

  function paintBorder(buf, s, i) {
    var kind = s.x.r, W = s.W, H = s.H, c = s.line;
    if (kind === 'none') return;
    var solid = function (x, y) { put(buf, W, x, y, c); };
    if (kind === 'line') { ring(0, W, H, solid); return; }
    if (kind === 'double') { ring(0, W, H, solid); ring(2, W, H, solid); return; }
    if (kind === 'glitter') {
      var shift = s.x.m === 'sparkle' ? i >> 1 : 0;
      var dots = [WHITE, c, null, mix(c, WHITE, 0.5)];
      var plot = function (x, y) {
        var dot = dots[((x >> 1) + (y >> 1) + shift) & 3];
        if (dot) put(buf, W, x, y, dot);
      };
      ring(0, W, H, plot);
      ring(1, W, H, plot);
      return;
    }
    var raised = kind === 'out';
    [[0, 0.6, 0.6], [1, 0.25, 0.3]].forEach(function (r) {
      var light = mix(c, WHITE, r[1]), dark = mix(c, BLACK, r[2]);
      ring(r[0], W, H, function (x, y, lit) { put(buf, W, x, y, lit === raised ? light : dark); });
    });
  }

  function stamp(buf, W, ink, x, y, c, clip) {
    for (var r = 0; r < ink.h; r++) {
      var Y = y + r;
      if (Y < clip.y0 || Y >= clip.y1) continue;
      for (var q = 0; q < ink.w; q++) {
        var X = x + q;
        if (ink.px[r * ink.w + q] && X >= clip.x0 && X < clip.x1) put(buf, W, X, Y, c);
      }
    }
  }

  function paintText(buf, s, i) {
    var x = s.x;
    if (x.m === 'blink' && i % 2 === 1) return;
    var at = EDGES[x.e].at;
    var travelled = x.m === 'scroll' ? Math.round(i * s.period / s.n) : 0;
    s.lines.forEach(function (l) {
      var left = l.x;
      if (x.m === 'scroll') {
        var gone = s.area.x0 - l.w; // fully off the left side
        left = gone + mod(l.x - travelled - gone, s.period);
      }
      left += s.pad[0];
      var top = l.y + s.pad[1], fill = l.color;
      if (x.m === 'cycle') {
        var hsl = toHsl(fill);
        fill = fromHsl(hsl[0] + i / s.n, Math.max(hsl[1], 0.85), Math.min(Math.max(hsl[2], 0.5), 0.7));
      }
      at.forEach(function (o) { stamp(buf, s.W, l.ink, left + o[0], top + o[1], s.edge, s.area); });
      stamp(buf, s.W, l.ink, left, top, fill, s.area);
    });
  }

  function paintSparks(buf, s, i) {
    var inner = s.inner;
    function dot(x, y, c) {
      if (x >= inner.x0 && x < inner.x1 && y >= inner.y0 && y < inner.y1) put(buf, s.W, x, y, c);
    }
    s.sparks.forEach(function (sp) {
      var size = [0, 1, 2, 3, 2, 1, 0, 0][(i + sp.phase) % 8]; // each one twinkles once per loop
      if (!size) return;
      dot(sp.x, sp.y, sp.color);
      for (var r = 1; r < size; r++) {
        dot(sp.x - r, sp.y, sp.color); dot(sp.x + r, sp.y, sp.color);
        dot(sp.x, sp.y - r, sp.color); dot(sp.x, sp.y + r, sp.color);
      }
    });
  }

  function paintIcon(buf, s) {
    var ic = s.icon;
    for (var y = 0; y < ic.h; y++) {
      for (var x = 0; x < ic.w; x++) {
        var i = (y * ic.w + x) * 4;
        if (ic.px[i + 3] >= 128) put(buf, s.W, s.iconX + x, s.iconY + y, [ic.px[i], ic.px[i + 1], ic.px[i + 2]]);
      }
    }
  }

  function frameOf(s, i) {
    var buf = new Uint8ClampedArray(s.W * s.H * 4);
    paintBackground(buf, s, i);
    paintText(buf, s, i);
    if (s.sparks) paintSparks(buf, s, i);
    if (s.icon) paintIcon(buf, s);
    paintBorder(buf, s, i);
    return buf;
  }
  function blit(canvas, s, pixels) {
    if (canvas.width !== s.W) canvas.width = s.W;
    if (canvas.height !== s.H) canvas.height = s.H;
    canvas.getContext('2d').putImageData(new ImageData(pixels, s.W, s.H), 0, 0);
  }

  /* ---- state ---- */
  var d = readHash() || Object.assign({}, FRESH);
  var scene = null, ready = false;
  var frame = 0, peek = 0, timer = 0, calm = root.classList.contains('calm');
  var past = [], lastKey = '', lastAt = 0;
  var hashTimer = 0, lastHash = location.hash.slice(1);
  var fields = Array.prototype.slice.call(document.querySelectorAll('#maker [data-k]'));
  var altOwn = false, srcOwn = false, lastExt = 'gif';

  function remember(key) {
    var now = Date.now();
    if (key && key === lastKey && now - lastAt < 800) { lastAt = now; return; } // one undo per burst of typing
    lastKey = key || '';
    lastAt = now;
    past.push(JSON.stringify(d));
    if (past.length > 60) past.shift();
    $('undo').disabled = false;
  }
  function undo() {
    if (!past.length) return;
    var fmt = d.f;
    d = JSON.parse(past.pop());
    lastKey = '';
    if (!past.length) { $('random').focus(); $('undo').disabled = true; }
    changed(fmt !== d.f);
  }

  var stock = {};
  PRESETS.forEach(function (p) { stock[p.a + '|' + p.b] = 1; stock[blinkieWords(p) + '|'] = 1; });
  RANDOM_WORDS.forEach(function (w) { stock[w[0] + '|' + w[1]] = 1; stock[w[0] + ' ' + w[1] + '|'] = 1; });
  stock['|'] = 1;
  function blinkieWords(p) { return (p.a + ' ' + p.b).trim(); }
  function ownWords() { return !stock[d.a + '|' + d.b]; }

  // Keeps a design inside its frame. With roomy set it may also swap the font or start scrolling.
  function shrink(x, roomy) {
    for (var guard = 0; guard < 8; guard++) {
      var s = build(x);
      var tooWide = s.wide.length > 0 && x.m !== 'scroll';
      if (s.tall <= 0 && !tooWide) return;
      if (+x.z > 1 || +x.y > 1) {
        if (+x.z >= +x.y) x.z = String(+x.z - 1); else x.y = String(+x.y - 1);
      } else if (!roomy) return;
      else if (x.n !== 's') x.n = 's';
      else if (s.tall <= 0) { x.m = 'scroll'; return; }
      else return;
    }
  }

  function choosePreset(p) {
    remember();
    var keep = ownWords(), a = d.a, b = d.b, fmt = d.f;
    var x = fromPreset(p);
    x.f = fmt;
    x.v = d.v;
    x.w = d.w;
    if (keep) { x.a = a; x.b = b; } else if (fmt === 'k') { x.a = blinkieWords(p); x.b = ''; }
    shrink(x, true);
    d = x;
    changed();
  }

  function randomize() {
    remember();
    var h = Math.random(), mood = pick(['dark', 'dark', 'light', 'loud']), x = Object.assign({}, d);
    var hexOf = function (hh, s, l) { return toHex(fromHsl(hh, s, l)); };
    if (mood === 'dark') {
      x.p = hexOf(h, 0.7, 0.12); x.q = hexOf(h + 0.1, 0.8, 0.32);
      x.c = hexOf(h + 0.5, 0.9, 0.75); x.d = 'ffffff'; x.o = '000000'; x.s = hexOf(h, 0.7, 0.7);
    } else if (mood === 'light') {
      x.p = hexOf(h, 0.85, 0.86); x.q = hexOf(h + 0.08, 0.9, 0.74);
      x.c = hexOf(h + 0.45, 0.8, 0.22); x.d = hexOf(h + 0.55, 0.8, 0.25); x.o = 'ffffff'; x.s = hexOf(h, 0.6, 0.45);
    } else {
      x.p = hexOf(h, 1, 0.42); x.q = hexOf(h + 0.5, 1, 0.42);
      x.c = 'ffffff'; x.d = 'ffff66'; x.o = '000000'; x.s = 'ffffff';
    }
    x.n = pick(Object.keys(FONTS));
    x.g = pick(['solid', 'down', 'across', 'check', 'stripes', 'bars', 'dots', 'grid', 'stars', 'stars', 'rainbow']);
    x.r = pick(['line', 'double', 'out', 'out', 'in', 'glitter', 'glitter']);
    x.m = pick(['none', 'blink', 'scroll', 'cycle', 'sparkle', 'sparkle', 'bg']);
    x.e = mood === 'loud' ? pick(['s', 'd', 'o']) : pick(['n', 's', 'd', 'o']);
    x.v = pick(['1', '2', '3']);
    x.w = String(Math.floor(Math.random() * 10000));
    if (x.m === 'bg' && BACKGROUNDS[x.g].loop === 1) x.g = 'stripes';
    if (!ownWords()) {
      var w = pick(RANDOM_WORDS);
      x.a = x.f === 'k' ? w[0] + ' ' + w[1] : w[0];
      x.b = x.f === 'k' ? '' : w[1];
    }
    // start big and let shrink() find the largest size that fits
    x.z = x.y = pick(['1', '2']);
    shrink(x, true);
    d = x;
    changed();
  }

  /* ---- preview ---- */
  function show(i) {
    var px = frameOf(scene, i);
    blit(big, scene, px);
    blit(one, scene, px);
  }
  function tick() {
    show(frame);
    if (scene.n < 2 || calm || document.hidden) return;
    // a timer and not requestAnimationFrame, so frames keep their exact GIF timing
    timer = setTimeout(function () { frame = (frame + 1) % scene.n; tick(); }, scene.delay * 10);
  }
  function restart() {
    clearTimeout(timer);
    var moving = scene.n > 1;
    $('still').hidden = !(calm && moving);
    if (calm) {
      if (peek >= scene.n) peek = 0;
      $('scrub').max = scene.n;
      $('scrub').value = peek + 1;
      $('scrub-n').textContent = peek + 1;
      show(peek);
    } else {
      frame = 0;
      tick();
    }
  }

  function say(el, text) { if (el.textContent !== text) el.textContent = text; }

  function report() {
    var fit = $('fit'), s = scene, text, bad = true;
    if (!ready) return;
    if (!s.lines.length) { text = "No words yet. A button with no words is still a button!"; bad = false; }
    else if (s.tall > 0) text = "That's " + s.tall + (s.tall === 1 ? ' pixel' : ' pixels') + ' too tall. Try a smaller size, or just one line.';
    else if (s.wide.length && d.m !== 'scroll') {
      var w = s.wide[0];
      text = 'Line ' + w.number + ' is ' + w.by + (w.by === 1 ? ' pixel' : ' pixels') + ' too wide. Try a smaller size, Silkscreen, or Scrolling text.';
    } else if (d.m === 'bg' && s.n === 1) text = "This background has nothing to move. Pick a pattern and I'll get it going!";
    else {
      bad = false;
      text = s.n > 1 ? 'It fits! ' + s.n + ' frames, looping forever.' : 'It fits!';
    }
    fit.classList.toggle('bad', bad);
    say(fit, text);
  }

  function syncForm() {
    fields.forEach(function (el) {
      var v = d[el.dataset.k];
      if (el.type === 'radio') el.checked = el.value === v;
      else {
        if (el.type === 'color') v = '#' + v;
        if (el.value !== v) el.value = v;
      }
    });
    var uses = BACKGROUNDS[d.g].uses;
    var hide = function (name, off) {
      Array.prototype.forEach.call(document.querySelectorAll('[data-for="' + name + '"]'), function (el) { el.hidden = off; });
    };
    hide('edge', d.e === 'n');
    hide('bg-a', uses < 1);
    hide('bg-b', uses < 2);
    hide('border', d.r === 'none');
    hide('speed', d.m === 'none');
    $('reroll').hidden = d.g !== 'stars' && d.m !== 'sparkle';
    $('reroll').textContent = d.g === 'stars' ? 'New stars' : 'New sparkles';
  }

  function describe() {
    var words = [d.a, d.b].filter(function (t) { return t.trim(); }).join(' / ');
    var fmt = FORMATS[d.f];
    big.setAttribute('aria-label', 'Preview of your ' + fmt.w + 'x' + fmt.h + ' ' + fmt.word +
      (words ? ' reading ' + words : ' with no words') + ', ' + BACKGROUNDS[d.g].label + ' background, ' +
      BORDERS[d.r].label + ' border, animation: ' + ANIMS[d.m].label);
  }

  /* ---- share link ---- */
  function shareLink() {
    return location.origin + location.pathname.replace(/\.html$/, '') + '#' + hashOf(d);
  }
  function saveHash() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(function () {
      lastHash = hashOf(d);
      try { history.replaceState(null, '', '#' + lastHash); } catch (e) { /* the copy link still works */ }
    }, 250);
  }

  /* ---- paste-ready HTML ---- */
  function escapeHtml(v) {
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fileName(ext) {
    var fmt = FORMATS[d.f];
    var slug = (d.a + ' ' + d.b).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '');
    return (slug || 'my-' + fmt.word) + '-' + fmt.w + 'x' + fmt.h + '.' + ext;
  }
  // Only ever hands back an http or https address, so the snippet can't carry a script link.
  function webAddress(raw) {
    var v = raw.trim();
    if (!v) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
    try {
      var u = new URL(v);
      if ((u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.indexOf('.') > 0) return u.href;
    } catch (e) { /* fall through */ }
    return null;
  }
  function snippet() {
    var fmt = FORMATS[d.f], warn = '';
    var words = (d.a + ' ' + d.b).replace(/\s+/g, ' ').trim();
    if (!altOwn) $('snip-alt').value = words ? words + ' ' + fmt.word : 'A tiny web ' + fmt.word;
    if (!srcOwn) $('snip-src').value = fileName(lastExt);

    var src = $('snip-src').value.trim();
    if (!src || (/^[a-z][a-z0-9+.-]*:/i.test(src) && !/^https?:/i.test(src))) {
      if (src) warn = "That image name looks odd, so I used the file you saved instead. ";
      src = fileName(lastExt);
    }
    var href = webAddress($('snip-url').value);
    if (href === null) {
      warn += "That doesn't look like a web address, so I left the link out.";
      href = '';
    }
    var html = '<img src="' + escapeHtml(src) + '" width="' + fmt.w + '" height="' + fmt.h + '" alt="' + escapeHtml($('snip-alt').value.trim()) + '">';
    if (href) html = '<a href="' + escapeHtml(href) + '">' + html + '</a>';
    if ($('credit').checked) html += '\n<br><small><a href="' + CREDIT_URL + '">Made at The Foxxo Den</a></small>';
    $('snippet').value = html;
    say($('snip-say'), warn);
  }

  /* ---- starter preset thumbnails ---- */
  var presetCanvases = [];
  function drawPresets() {
    PRESETS.forEach(function (p, i) {
      var x = fromPreset(p);
      x.f = d.f;
      if (d.f === 'k') { x.a = blinkieWords(p); x.b = ''; }
      shrink(x, true);
      var s = build(x, true);
      blit(presetCanvases[i], s, frameOf(s, 0));
    });
  }

  /* ---- one change, everything follows ---- */
  function refresh() {
    scene = build(d);
    $('stage').dataset.fmt = d.f;
    syncForm();
    report();
    describe();
    snippet();
    $('link').value = shareLink();
    restart();
  }
  function changed(formatMoved) {
    refresh();
    if (formatMoved) drawPresets();
    saveHash();
  }

  function onField(e) {
    var k = e.target.dataset && e.target.dataset.k;
    if (!k) return;
    var v = FIELDS[k](e.target.value);
    if (v === null || v === d[k]) return;
    remember(k);
    d[k] = v;
    if (k === 'f') shrink(d, false);
    changed(k === 'f');
  }

  /* ---- taking it home ---- */
  function download(blob, name) {
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }
  function base64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function stillUrl(s, i) {
    var c = document.createElement('canvas');
    blit(c, s, frameOf(s, i));
    return c.toDataURL('image/png');
  }
  function sizeOf(n) { return n < 1024 ? n + ' bytes' : (n / 1024).toFixed(1) + ' KB'; }

  // CSP note: this has to be a data: URL. img-src allows data: but not blob:.
  var doneShot = null;
  function showDone() {
    if (!doneShot) return;
    var fig = $('done'), img = fig.querySelector('img');
    if (!img) {
      img = document.createElement('img');
      fig.insertBefore(img, fig.firstChild);
    }
    var frozen = calm && doneShot.moving !== doneShot.still;
    img.width = doneShot.w;
    img.height = doneShot.h;
    img.alt = doneShot.alt;
    img.src = frozen ? doneShot.still : doneShot.moving;
    say($('done-say'), frozen ? "WIGGLE is off, so this shows one frame. The file you saved still moves." : "Here's the file you just saved, at real size.");
    fig.hidden = false;
  }
  function saved(ext, name, size, moving, still) {
    lastExt = ext;
    snippet();
    doneShot = { moving: moving, still: still, w: scene.W, h: scene.H, alt: 'Your saved ' + FORMATS[d.f].word + ': ' + $('snip-alt').value };
    showDone();
    say($('saved'), 'Saved ' + name + ' (' + sizeOf(size) + '). Check your downloads!');
  }

  function saveGif() {
    try {
      var s = scene, frames = [];
      for (var i = 0; i < s.n; i++) frames.push(frameOf(s, i));
      var bytes = window.DenGif.encode({ width: s.W, height: s.H, frames: frames, delay: s.delay, loop: 0 });
      var name = fileName('gif');
      download(new Blob([bytes], { type: 'image/gif' }), name);
      saved('gif', name, bytes.length, 'data:image/gif;base64,' + base64(bytes), stillUrl(s, 0));
    } catch (e) {
      say($('saved'), "Oh no, that GIF wouldn't come out. Try once more, or save a PNG.");
    }
  }
  function savePng() {
    var s = scene, at = calm ? peek : 0, c = document.createElement('canvas');
    blit(c, s, frameOf(s, at));
    c.toBlob(function (blob) {
      if (!blob) { say($('saved'), "Oh no, that PNG wouldn't come out. Try once more."); return; }
      var name = fileName('png'), url = c.toDataURL('image/png');
      download(blob, name);
      saved('png', name, blob.size, url, url);
    }, 'image/png');
  }

  function copy(text, field, done) {
    function fallback() {
      field.focus();
      field.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { /* the message below covers it */ }
      done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else fallback();
  }
  function fade(el, text, back) {
    say(el, text);
    clearTimeout(el.denFade);
    el.denFade = setTimeout(function () { say(el, back); }, 3000);
  }

  /* ---- the icon file ---- */
  function iconLoaded(img) {
    iconImage = img;
    iconCache = {};
    $('icon-tools').hidden = false;
    say($('icon-say'), "Got it! Your picture stays in this browser. It is never uploaded, and it isn't part of share links.");
    refresh();
  }
  function removeIcon() {
    iconImage = null;
    iconCache = {};
    $('icon').value = '';
    $('icon-tools').hidden = true;
    say($('icon-say'), "Icon's gone. Your picture stays in this browser. It is never uploaded, and it isn't part of share links.");
    $('icon').focus();
    refresh();
  }
  function iconPicked() {
    var file = $('icon').files[0], tell = $('icon-say');
    if (!file) return;
    var oops = function (text) { $('icon').value = ''; say(tell, text); };
    if (!/^image\/(png|gif|jpeg|webp|bmp)$/.test(file.type)) { oops("I can only use PNG, GIF, JPEG, WebP or BMP pictures."); return; }
    if (file.size > MAX_ICON_BYTES) { oops("That picture is too big for me. Something under 8 MB, please."); return; }
    // a data: URL, read locally, because the CSP doesn't allow blob: images
    var reader = new FileReader();
    reader.onerror = function () { oops("I couldn't read that file. Try another one?"); };
    reader.onload = function () {
      var img = new Image();
      img.onerror = function () { oops("That file didn't open as a picture. Try another one?"); };
      img.onload = function () {
        if (img.naturalWidth && img.naturalHeight) iconLoaded(img);
        else oops("That file didn't open as a picture. Try another one?");
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  /* ---- wiring ---- */
  function fill(el, table) {
    Object.keys(table).forEach(function (k) {
      var o = document.createElement('option');
      o.value = k;
      o.textContent = table[k].label;
      el.appendChild(o);
    });
  }
  fill($('font'), FONTS);
  fill($('edge'), EDGES);
  fill($('bg'), BACKGROUNDS);
  fill($('border'), BORDERS);
  fill($('anim'), ANIMS);
  fill(document.querySelector('[data-k=z]'), SIZES);
  fill(document.querySelector('[data-k=y]'), SIZES);

  PRESETS.forEach(function (p) {
    var b = document.createElement('button'), c = document.createElement('canvas'), label = document.createElement('span');
    b.type = 'button';
    c.setAttribute('aria-hidden', 'true');
    label.textContent = p.name;
    b.appendChild(c);
    b.appendChild(label);
    b.addEventListener('click', function () { choosePreset(p); });
    $('presets').appendChild(b);
    presetCanvases.push(c);
  });

  $('maker').addEventListener('input', onField);
  $('maker').addEventListener('change', onField);
  $('random').addEventListener('click', randomize);
  $('undo').addEventListener('click', undo);
  $('fresh').addEventListener('click', function () {
    var fmt = d.f;
    remember();
    d = Object.assign({}, FRESH);
    changed(fmt !== d.f);
  });
  $('reroll').addEventListener('click', function () {
    remember();
    d.w = String(Math.floor(Math.random() * 10000));
    changed();
  });
  $('scrub').addEventListener('input', function () {
    peek = Math.min(scene.n, Math.max(1, +this.value)) - 1;
    $('scrub-n').textContent = peek + 1;
    show(peek);
  });
  $('icon').addEventListener('change', iconPicked);
  $('icon-off').addEventListener('click', removeIcon);
  $('save-gif').addEventListener('click', saveGif);
  $('save-png').addEventListener('click', savePng);

  var linkBack = $('link-say').textContent;
  $('copy-link').addEventListener('click', function () {
    copy($('link').value, $('link'), function (ok) {
      fade($('link-say'), ok ? 'Link copied! Go share it.' : "I can't reach your clipboard, but the link is selected, so press Ctrl+C.", linkBack);
    });
  });
  $('copy-snip').addEventListener('click', function () {
    copy($('snippet').value, $('snippet'), function (ok) {
      fade($('snip-copied'), ok ? 'Copied!' : "I can't reach your clipboard, but the code is selected, so press Ctrl+C.", '');
    });
  });
  $('snip-alt').addEventListener('input', function () { altOwn = this.value.trim() !== ''; snippet(); });
  $('snip-src').addEventListener('input', function () { srcOwn = this.value.trim() !== ''; snippet(); });
  $('snip-url').addEventListener('input', snippet);
  $('credit').addEventListener('change', snippet);

  addEventListener('hashchange', function () {
    if (location.hash.slice(1) === lastHash) return;
    var x = readHash();
    if (!x) return;
    var fmt = d.f;
    remember();
    d = x;
    lastHash = location.hash.slice(1);
    refresh();
    if (fmt !== d.f) drawPresets();
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && !calm) { clearTimeout(timer); tick(); }
  });
  // the WIGGLE switch: page.js flips html.calm, in this page or from the shell
  new MutationObserver(function () {
    var now = root.classList.contains('calm');
    if (now === calm) return;
    calm = now;
    peek = 0;
    restart();
    showDone();
  }).observe(root, { attributes: true, attributeFilter: ['class'] });

  function warmedUp() {
    if (ready) return;
    ready = true;
    inks.clear(); // anything drawn so far used a stand-in font
    drawPresets();
    refresh();
  }
  refresh();
  if (document.fonts && document.fonts.load) {
    Promise.all(Object.keys(FONTS).map(function (k) { return document.fonts.load(fontOf(FONTS[k]), 'Aa'); })).then(warmedUp, warmedUp);
    setTimeout(warmedUp, 4000);
  } else warmedUp();
})();
