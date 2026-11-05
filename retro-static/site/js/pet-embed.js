/* Adopt-a-Foxxo, the pet itself. /embed/pet runs it as the widget. /adopt loads it first and reuses
   window.DenFoxxo, so there is one parser and one way of painting a pet.

   A design travels in the URL hash, and anyone can craft a hash. parse() is the only way in: it
   returns a clean design or null. Names only ever reach a page through textContent, element
   properties and canvas text. */
(function () {
  'use strict';

  var W = 40, H = 32;
  var CELL = { run: [0, 1, 2, 3], sit: 4, blink: 5, happy: 6, flick: 7, nap: [8, 9] };
  var COLORS = ['fur', 'belly', 'mark', 'paws', 'eyes', 'gear'];
  var WEARS = ['none', 'bow', 'flower', 'hat', 'crown', 'scarf']; // after 'none', the rows of sheet-foxxo-gear.png
  var DEFAULT = { name: 'Foxxo', fur: 'd9622b', belly: 'fff0dc', mark: 'fff8ee', paws: '4a3040', eyes: '3a2410', gear: 'ff5a8a', wear: 'none' };

  // Every color in the two sheets that follows the design: [slot, shade]. Copied from FOX in tools/foxxo.py.
  var SOURCE = {
    d9622b: ['fur', 0], a8441c: ['fur', -1], ee8a4e: ['fur', 1],
    fff0dc: ['belly', 0], e6c8a8: ['belly', -1],
    fff8ee: ['mark', 0], ead8c4: ['mark', -1],
    '4a3040': ['paws', 0], '33202c': ['paws', -1],
    '3a2410': ['eyes', 0],
    '2a1208': ['line', 0],
    ff5a8a: ['gear', 0], c43a68: ['gear', -1], ff9ab8: ['gear', 1]
  };

  /* ---- the design ---- */
  var NAME = /^[\p{L}\p{N} .'_!?*+-]{1,16}$/u;
  var NOT_NAME = /[^\p{L}\p{N} .'_!?*+-]/gu;
  var DESIGN = /^#?1~([0-9a-f]{6}(?:-[0-9a-f]{6}){5})~([a-z]{1,8})~([^~]{1,200})$/;

  function blank() { return Object.assign({}, DEFAULT); }
  function validName(s) { return typeof s === 'string' && NAME.test(s) && s === s.trim(); }
  function validColor(s) { return typeof s === 'string' && /^[0-9a-f]{6}$/.test(s); }

  /* What a typed name becomes: allowed characters only, 16 at most. */
  function tidyName(s) {
    return Array.from(String(s).replace(NOT_NAME, '').replace(/ {2,}/g, ' ').replace(/^ +/, '')).slice(0, 16).join('');
  }

  function parse(hash) {
    if (typeof hash !== 'string' || hash.length > 260) return null;
    var m = DESIGN.exec(hash);
    if (!m || WEARS.indexOf(m[2]) < 0) return null;
    var name;
    try { name = decodeURIComponent(m[3]); } catch (e) { return null; }
    if (!validName(name)) return null;
    var design = { name: name, wear: m[2] };
    m[1].split('-').forEach(function (hex, i) { design[COLORS[i]] = hex; });
    return design;
  }

  function serialize(d) {
    return '1~' + COLORS.map(function (k) { return d[k]; }).join('-') + '~' + d.wear + '~' +
      encodeURIComponent(d.name).replace(/'/g, '%27');
  }

  /* ---- painting ---- */
  function rgb(hex) { return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]; }
  function mix(a, b, t) { return a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }); }
  function shadeOf(slot, shade, d) {
    if (slot === 'line') return mix(rgb(d.fur), [26, 10, 20], .82);
    var base = rgb(d[slot]);
    if (shade < 0) return mix(base, [28, 12, 48], .3);
    if (shade > 0) return mix(base, [255, 255, 255], .28);
    return base;
  }
  function palette(d) {
    var map = {};
    Object.keys(SOURCE).forEach(function (hex) {
      var c = rgb(hex);
      map[(c[0] << 16) | (c[1] << 8) | c[2]] = shadeOf(SOURCE[hex][0], SOURCE[hex][1], d);
    });
    return map;
  }
  /* Some privacy browsers add a little noise to canvas reads, so an exact color can arrive slightly off. */
  function near(map, key) {
    var r = key >> 16, g = (key >> 8) & 255, b = key & 255, found = null;
    Object.keys(map).forEach(function (k) {
      if (Math.abs((k >> 16) - r) < 4 && Math.abs(((k >> 8) & 255) - g) < 4 && Math.abs((k & 255) - b) < 4) found = map[k];
    });
    return found;
  }
  function recolor(data, map) {
    var seen = {};
    for (var i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) { data[i + 3] = 0; continue; }
      data[i + 3] = 255;
      var key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      var to = map[key];
      if (to === undefined) {
        if (seen[key] === undefined) seen[key] = near(map, key);
        to = seen[key];
      }
      if (to) { data[i] = to[0]; data[i + 1] = to[1]; data[i + 2] = to[2]; }
    }
  }

  var scriptUrl = document.currentScript.src;
  function loadImage(path) {
    return new Promise(function (done, fail) {
      var img = new Image();
      img.onload = function () { done(img); };
      img.onerror = fail;
      img.src = new URL(path, scriptUrl).href;
    });
  }
  var ready = Promise.all([loadImage('../img/sheet-foxxo.png'), loadImage('../img/sheet-foxxo-gear.png')])
    .then(function (both) { return { body: both[0], gear: both[1] }; });

  /* The whole sheet in this design's colors, as a canvas. */
  function paint(design, sheets) {
    var out = document.createElement('canvas');
    out.width = sheets.body.width; out.height = H;
    var c = out.getContext('2d', { willReadFrequently: true });
    c.drawImage(sheets.body, 0, 0);
    var row = WEARS.indexOf(design.wear) - 1;
    if (row >= 0) c.drawImage(sheets.gear, 0, row * H, out.width, H, 0, 0, out.width, H);
    try {
      var img = c.getImageData(0, 0, out.width, H);
      recolor(img.data, palette(design));
      c.putImageData(img, 0, 0);
    } catch (e) { /* framed by a sandbox with no same-origin: the canvas is unreadable, so it keeps the sheet's colors */ }
    return out;
  }

  /* Tiny pictures, one character per pixel. */
  var SHAPES = {
    heart: ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'],
    star: ['..#..', '..#..', '#####', '.###.', '.#.#.'],
    z: ['####', '..#.', '.#..', '####'],
    ball: ['.###.', '#####', '#####', '#####', '.###.'],
    bowl: ['#........#', '##########', '.########.', '..######..']
  };
  function blit(c, shape, x, y, color) {
    c.fillStyle = color;
    shape.forEach(function (row, j) {
      for (var i = 0; i < row.length; i++) if (row[i] === '#') c.fillRect(x + i, y + j, 1, 1);
    });
  }

  function scenery(w, h) {
    var s = document.createElement('canvas');
    s.width = w; s.height = h;
    var c = s.getContext('2d');
    var bands = ['#7fc8ff', '#9fd8ff', '#bfe8ff', '#dff4ff'];
    bands.forEach(function (color, i) { c.fillStyle = color; c.fillRect(0, Math.round(i * h / 6), w, h); });
    c.fillStyle = '#ffffff';
    [[12, 8, 18], [w - 34, 14, 22]].forEach(function (cloud) {
      c.fillRect(cloud[0], cloud[1], cloud[2], 3);
      c.fillRect(cloud[0] + 4, cloud[1] - 2, cloud[2] - 9, 2);
    });
    c.fillStyle = '#8fdc7a';
    for (var x = 0; x < w; x++) c.fillRect(x, h - 18 - Math.round(Math.sin(x / 15) * 3), 1, 18);
    c.fillStyle = '#4fb85a';
    c.fillRect(0, h - 9, w, 9);
    c.fillStyle = '#2f9a4a';
    for (var t = 3; t < w; t += 7) c.fillRect(t, h - 10 + (t % 3), 1, 2);
    return s;
  }

  /* A small yard with the pet in it. Nothing here needs requestAnimationFrame: the owner calls
     step() and draw() on a timer, and every action draws at once. */
  function pen(canvas, calm) {
    var c = canvas.getContext('2d');
    var PW = canvas.width, PH = canvas.height;
    var backdrop = scenery(PW, PH);
    var strip = null, tick = 0, x = (PW - W) >> 1, dir = 1, goal = x;
    var mode = 'sit', left = 0, bored = 0, bits = [], toy = null;
    var NAP_AFTER = 260, HOME = (PW - W) >> 1;

    function go(next, ticks) { mode = next; left = ticks; bored = 0; }
    function puff(shape, color, n) {
      if (calm()) return;
      for (var i = 0; i < n; i++) {
        bits.push({ shape: shape, color: color, x: x + 6 + Math.round(Math.random() * 26), y: PH - 30 - Math.round(Math.random() * 8), life: 8 + i * 3 });
      }
    }
    function act(name) {
      toy = null;
      if (name === 'feed') { go('eat', 14); toy = 'bowl'; puff(SHAPES.heart, '#ff5a8a', 2); }
      if (name === 'pet') { go('happy', 10); puff(SHAPES.heart, '#ff5a8a', 4); }
      if (name === 'play') { go('zoom', 26); toy = 'ball'; }
      if (name === 'party') {
        go('happy', 28);
        puff(SHAPES.heart, '#ff5a8a', 6); puff(SHAPES.star, '#ffb52e', 6);
      }
      draw();
    }
    function step() {
      var still = calm();
      if (left > 0 && --left === 0) { mode = 'sit'; toy = null; }
      if (!still) {
        tick++;
        if (mode === 'sit') {
          bored++;
          if (bored > NAP_AFTER) { mode = 'nap'; x = HOME; }
          else if (bored % 70 === 69 && Math.random() < .6) {
            goal = 2 + Math.round(Math.random() * (PW - W - 4));
            dir = goal < x ? -1 : 1;
            mode = 'walk';
          }
        } else if (mode === 'walk') {
          x += dir * 2;
          if ((goal - x) * dir <= 0) { x = goal; mode = 'sit'; }
        } else if (mode === 'zoom') {
          x += dir * 4;
          if (x > PW - W - 1) { x = PW - W - 1; dir = -1; }
          if (x < 1) { x = 1; dir = 1; }
        }
      }
      bits = bits.filter(function (b) { b.y -= 1; return --b.life > 0; });
    }
    function draw() {
      c.imageSmoothingEnabled = false;
      c.drawImage(backdrop, 0, 0);
      if (!strip) return;
      var still = calm();
      var y = PH - H - 3, i = CELL.sit, flip = false;
      var fast = tick % 44;
      if (mode === 'nap') {
        i = CELL.nap[still ? 0 : (tick >> 3) & 1];
      } else if (mode === 'walk' || mode === 'zoom') {
        if (still) i = CELL.happy;
        else { i = CELL.run[tick & 3]; flip = dir < 0; }
      } else if (mode === 'happy' || mode === 'eat') {
        i = CELL.happy;
        if (!still && tick & 2) y -= 2;
      } else if (fast > 40) {
        i = CELL.blink;
      } else if (fast > 12 && fast < 16 || fast > 20 && fast < 24) {
        i = CELL.flick;
      }
      if (flip) {
        c.save();
        c.translate(x + W, y);
        c.scale(-1, 1);
        c.drawImage(strip, i * W, 0, W, H, 0, 0, W, H);
        c.restore();
      } else c.drawImage(strip, i * W, 0, W, H, x, y, W, H);
      if (mode === 'nap') {
        var up = still ? 0 : (tick >> 2) % 4;
        blit(c, SHAPES.z, x + 33, PH - 30 - up * 2, '#3a4ac0');
      }
      if (toy === 'bowl') blit(c, SHAPES.bowl, x + (x + W + 12 > PW ? -12 : W + 2), PH - 9, '#c43a2a');
      if (toy === 'ball') blit(c, SHAPES.ball, x + (dir > 0 ? W + 1 : -6), PH - 9 - (tick & 2 ? 3 : 0), '#ff5a5a');
      bits.forEach(function (b) { blit(c, b.shape, b.x, b.y, b.color); });
    }
    return {
      act: act, step: step, draw: draw,
      show: function (painted) { strip = painted; draw(); }
    };
  }

  var isCalm = function () { return document.documentElement.classList.contains('calm'); };

  window.DenFoxxo = {
    W: W, H: H, CELL: CELL, COLORS: COLORS, WEARS: WEARS, SHAPES: SHAPES,
    blank: blank, parse: parse, serialize: serialize, tidyName: tidyName, validName: validName, validColor: validColor,
    ready: ready, paint: paint, blit: blit, pen: pen, isCalm: isCalm
  };

  /* ---- the widget at /embed/pet ---- */
  var page = document.getElementById('foxxo-widget');
  if (!page) return;

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch (e) { /* storage blocked: the pet forgets when the page closes */ }
    return null;
  }

  /* Same rule as the rest of the site: the WIGGLE switch if there is one, else the system setting. */
  function setCalm(on) { document.documentElement.classList.toggle('calm', on); }
  var pref = store('den.calm');
  setCalm(pref === null ? matchMedia('(prefers-reduced-motion: reduce)').matches : pref === '1');
  addEventListener('storage', function (e) { if (e.key === 'den.calm') setCalm(e.newValue === '1'); });

  var yard = pen(document.getElementById('foxxo-yard'), isCalm);
  var nameEl = document.getElementById('foxxo-name');
  var msgEl = document.getElementById('foxxo-msg');
  var yardBtn = document.getElementById('foxxo-boop');
  var bars = {};
  ['belly', 'fun', 'love'].forEach(function (k) { bars[k] = document.getElementById('foxxo-' + k); });

  var design, key, stats, sheets = null;

  function clamp(v) { return Math.max(0, Math.min(100, v)); }
  function load() {
    var s = { belly: 70, fun: 70, love: 50, last: Date.now() };
    var saved = null;
    try { saved = JSON.parse(store(key)); } catch (e) { /* not ours, or damaged: start fresh */ }
    if (saved && typeof saved === 'object') {
      ['belly', 'fun', 'love', 'last'].forEach(function (k) {
        if (typeof saved[k] === 'number' && isFinite(saved[k])) s[k] = saved[k];
      });
    }
    ['belly', 'fun', 'love'].forEach(function (k) { s[k] = clamp(s[k]); });
    return s;
  }
  function save() { store(key, JSON.stringify(stats)); }
  function decay() {
    var now = Date.now(), minutes = Math.max(0, Math.min(720, (now - stats.last) / 60000));
    stats.last = now;
    stats.belly = clamp(stats.belly - minutes * .35);
    stats.fun = clamp(stats.fun - minutes * .3);
    stats.love = clamp(stats.love - minutes * .1);
  }
  function meters() {
    Object.keys(bars).forEach(function (k) {
      var v = Math.round(stats[k]);
      bars[k].setAttribute('aria-valuenow', v);
      bars[k].firstElementChild.style.width = v + '%';
    });
  }
  function say(text) { msgEl.textContent = text; }
  function mood() {
    if (stats.belly < 25) return design.name + ' is hungry...';
    if (stats.fun < 25) return design.name + ' wants to play!';
    return design.name + ' is happy to see you!';
  }

  var LINES = {
    feed: [' munches happily. Nom nom!', ' licks the bowl clean.', ' does a tiny snack dance.'],
    pet: [' leans into the scritches.', ' thumps a happy tail.', ' lets out a very small awoo.'],
    play: [' got the zoomies!', ' chases the ball in circles.', ' is absolutely unstoppable.']
  };
  function act(name) {
    decay();
    if (name === 'feed') { stats.belly = clamp(stats.belly + 24); stats.love = clamp(stats.love + 2); }
    if (name === 'pet') { stats.love = clamp(stats.love + 12); stats.fun = clamp(stats.fun + 3); }
    if (name === 'play') { stats.fun = clamp(stats.fun + 24); stats.belly = clamp(stats.belly - 4); stats.love = clamp(stats.love + 2); }
    var options = LINES[name];
    say(design.name + options[Math.floor(Math.random() * options.length)]);
    yard.act(name);
    meters();
    save();
  }

  function apply() {
    design = parse(location.hash) || blank();
    key = 'den.foxxo.' + serialize(design);
    stats = load();
    decay();
    save();
    nameEl.textContent = design.name;
    document.title = design.name + ' the Foxxo | The Foxxo Den';
    yardBtn.setAttribute('aria-label', 'Pet ' + design.name);
    document.getElementById('foxxo-yard').setAttribute('aria-label', design.name + ' the foxxo in a sunny yard');
    meters();
    say(mood());
    if (sheets) yard.show(paint(design, sheets));
  }

  apply();
  addEventListener('hashchange', apply);
  ready.then(function (loaded) {
    sheets = loaded;
    yard.show(paint(design, sheets));
  }, function () { say(design.name + ' got lost on the way here. Try reloading.'); });

  yardBtn.addEventListener('click', function () { act('pet'); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-act]'), function (b) {
    b.addEventListener('click', function () { act(b.dataset.act); });
  });

  setInterval(function () {
    if (document.hidden) return;
    yard.step();
    yard.draw();
  }, 150);
  setInterval(function () { decay(); meters(); save(); }, 30000);
})();
