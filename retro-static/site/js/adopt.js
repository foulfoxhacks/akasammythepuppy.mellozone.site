/* The customizer at /adopt. js/pet-embed.js owns the design: this file only asks it to parse, paint
   and serialize. js/gif.js makes the GIF. Nothing leaves the browser.

   The name a visitor types, and the one in a shared hash, is only ever written with .value,
   .textContent, setAttribute or canvas text. Timers drive everything, never requestAnimationFrame. */
(function () {
  'use strict';

  var F = window.DenFoxxo;
  var ORIGIN = 'https://retro.akasammythepuppy.me';
  var ADOPT = ORIGIN + '/adopt';
  var CALM_REDRAW = 180; // ms after the last change before the slower outputs catch up

  var PRESETS = [
    ['Classic', 'd9622b', 'fff0dc', 'fff8ee', '4a3040', '3a2410', 'ff5a8a'],
    ['Arctic', 'e4eef8', 'ffffff', 'b8d4f0', '7f9cc4', '2a4a7a', '5ab0ff'],
    ['Silver', '9aa0b0', 'eceef4', 'ffffff', '4a4e5e', '2a2e3e', 'ff5a5a'],
    ['Midnight', '35307a', '7a6ad8', 'b8a8ff', '171436', 'ffd23f', 'ffd23f'],
    ['Bubblegum', 'ff8ac0', 'fff0f8', 'ffd0e8', 'c84a90', '6a1a5a', '7fd0ff'],
    ['Mint', '5ac8a0', 'e8fff4', 'c8f8e4', '2a7a6a', '1a4a3a', 'ffb52e'],
    ['Sunset', 'ff6a4a', 'ffd08a', 'ffe85a', '7a2a6a', '4a1040', 'a06aff'],
    ['Grape', '7a3ac8', 'e8d0ff', 'ffb0e0', '3a1a6a', '1a0a3a', '7fe9ff'],
    ['Slime', '9ae03a', 'f4ffc8', 'e0ff7a', '4a7a1a', '2a4a0a', 'ff5ad0']
  ];
  var NAMES = ['Biscuit', 'Mochi', 'Pixel', 'Ember', 'Waffle', 'Comet', 'Noodle', 'Clover', 'Bean', 'Sprout', 'Pudding', 'Zigzag'];
  var WEAR_WORDS = { none: '', bow: ' wearing a bow', flower: ' wearing a flower', hat: ' wearing a party hat', crown: ' wearing a crown', scarf: ' wearing a scarf' };

  /* Each GIF: [sheet cell, hundredths of a second]. */
  var C = F.CELL;
  var MOVES = {
    idle: [[C.sit, 60], [C.flick, 14], [C.sit, 14], [C.flick, 14], [C.sit, 70], [C.blink, 12], [C.sit, 50], [C.happy, 45]],
    zoom: [[C.run[0], 8], [C.run[1], 8], [C.run[2], 8], [C.run[3], 8]],
    nap: [[C.nap[0], 70], [C.nap[1], 70]]
  };
  var GIF_ALT = { idle: 'sitting and wagging', zoom: 'running', nap: 'napping' };

  function $(id) { return document.getElementById(id); }
  var nameBox = $('adopt-name'), form = $('adopt-form'), msg = $('adopt-msg'), yardBtn = $('adopt-boop');
  var yardCanvas = $('adopt-yard'), gifImg = $('adopt-gif'), gifSize = $('adopt-gif-size');
  var moveBox = $('adopt-move'), scaleBox = $('adopt-scale'), cert = $('adopt-cert');
  var pickers = Array.prototype.slice.call(document.querySelectorAll('input[type=color]'));
  var wears = Array.prototype.slice.call(document.querySelectorAll('input[name=wear]'));
  var presetButtons = [];

  var design = F.blank(), sheets = null, strip = null, dirty = false, timer = 0, typed = false;
  var yard = F.pen(yardCanvas, F.isCalm);

  function say(text) { msg.textContent = text; }
  function sfx(name) { if (window.denSfx) window.denSfx(name); }

  /* ---- the design to and from the controls ---- */
  function fill() {
    nameBox.value = design.name;
    typed = design.name !== F.blank().name;
    pickers.forEach(function (p) { p.value = '#' + design[p.dataset.slot]; });
    wears.forEach(function (r) { r.checked = r.value === design.wear; });
    marks();
  }
  /* What only changes with the design: pressed palette, the disabled accessory color. */
  function marks() {
    presetButtons.forEach(function (b, i) {
      var same = F.COLORS.every(function (slot, n) { return design[slot] === PRESETS[i][n + 1]; });
      b.setAttribute('aria-pressed', same ? 'true' : 'false');
    });
    $('adopt-gear').disabled = design.wear === 'none';
  }
  function describe() { return design.name + ' the pixel foxxo' + WEAR_WORDS[design.wear]; }

  /* ---- drawing, at once ---- */
  function repaint() {
    yardBtn.setAttribute('aria-label', 'Pet ' + design.name);
    yardCanvas.setAttribute('aria-label', describe() + ' in a sunny yard');
    if (!sheets) return;
    strip = F.paint(design, sheets);
    yard.show(strip);
  }

  /* ---- the outputs, a moment later: a color picker fires many times a second ---- */
  function settle() {
    clearTimeout(timer);
    timer = 0;
    var code = F.serialize(design);
    if (dirty) {
      dirty = false;
      try { history.replaceState(null, '', '#' + code); } catch (e) { /* the link box below still has it */ }
    }
    $('adopt-share').value = ADOPT + '#' + code;
    snippets(code);
    if (!strip) return;
    preview();
    certificate();
  }
  function changed() {
    dirty = true;
    marks();
    repaint();
    clearTimeout(timer);
    timer = setTimeout(settle, CALM_REDRAW);
  }

  /* The name has passed validation, but it still gets escaped on its way into HTML someone will paste. */
  function esc(s) { return s.replace(/[&<>"']/g, function (ch) { return '&#' + ch.charCodeAt(0) + ';'; }); }
  function slug() {
    var s = design.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s && s !== 'foxxo' ? 'foxxo-' + s : 'foxxo';
  }
  function scale() { return Math.max(1, Math.min(3, parseInt(scaleBox.value, 10) || 2)); }
  function snippets(code) {
    var alt = esc(design.name + ', my adopted pixel foxxo');
    var s = scale();
    $('adopt-gif-code').value = '<a href="' + ADOPT + '" title="Adopt your own foxxo at The Foxxo Den"><img src="' + slug() + '.gif" alt="' + alt +
      '" width="' + F.W * s + '" height="' + F.H * s + '"></a>';
    $('adopt-live-code').value = '<iframe src="' + esc(ORIGIN + '/embed/pet#' + code) + '" title="' + alt +
      '" width="240" height="340" style="border:0" loading="lazy"></iframe>\n<br><a href="' + ADOPT + '">Adopt your own foxxo</a>';
  }

  /* ---- the GIF ---- */
  function cellCanvas(s) {
    var c = document.createElement('canvas');
    c.width = F.W * s; c.height = F.H * s;
    return c;
  }
  function move() { return MOVES[moveBox.value] || MOVES.idle; }
  function gifBytes() {
    var s = scale(), c = cellCanvas(s);
    var x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = false;
    var steps = move();
    var frames = steps.map(function (step) {
      x.clearRect(0, 0, c.width, c.height);
      x.drawImage(strip, step[0] * F.W, 0, F.W, F.H, 0, 0, c.width, c.height);
      return x.getImageData(0, 0, c.width, c.height).data;
    });
    return window.DenGif.encode({
      width: c.width, height: c.height, frames: frames, loop: 0,
      delay: steps.map(function (step) { return step[1]; })
    });
  }
  function base64(bytes) {
    var text = '';
    for (var i = 0; i < bytes.length; i += 8192) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return btoa(text);
  }
  /* page.js can only freeze files ending in .gif, so a data: preview has to freeze itself. The
     policy allows data: images but not blob: ones. */
  function preview() {
    var s = scale(), bytes = gifBytes();
    if (F.isCalm()) {
      var c = cellCanvas(s), x = c.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(strip, move()[0][0] * F.W, 0, F.W, F.H, 0, 0, c.width, c.height);
      gifImg.src = c.toDataURL('image/png');
    } else {
      gifImg.src = 'data:image/gif;base64,' + base64(bytes);
    }
    gifImg.width = F.W * s;
    gifImg.height = F.H * s;
    gifImg.alt = design.name + ' the pixel foxxo, ' + GIF_ALT[moveBox.value] + WEAR_WORDS[design.wear];
    gifSize.textContent = F.W * s + ' x ' + F.H * s + ', ' + Math.max(1, Math.round(bytes.length / 1024)) + ' KB';
  }

  /* ---- the certificate ---- */
  var INK = '#1a0a5a', RUST = '#a8341c', GOLD = '#ffd23f', DEEP_GOLD = '#bd8416', PAPER = '#fff4d6';
  var HEAD = '"Press Start 2P", monospace', BODY = 'VT323, "Courier New", monospace', SMALL = 'Silkscreen, monospace';

  function text(c, words, x, y, font, color, align) {
    c.font = font;
    c.textAlign = align || 'center';
    c.fillStyle = color;
    c.fillText(words, x, y);
  }
  function pixels(c, shape, x, y, size, color) {
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    F.blit(c, shape, 0, 0, color);
    c.restore();
  }
  function fitSize(c, words, family, biggest, width) {
    var size = biggest;
    do {
      c.font = size + 'px ' + family;
      if (c.measureText(words).width <= width) break;
      size -= 2;
    } while (size > 12);
    return size;
  }
  function serial() {
    var h = 2166136261, s = F.serialize(design);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ('00000' + (h >>> 8).toString(16)).slice(-6).toUpperCase();
  }
  function seal(c, cx, cy) {
    var r = 3; // size of one seal pixel
    c.fillStyle = RUST;
    c.fillRect(cx - 30, cy + 36, 22, 54);
    c.fillRect(cx + 8, cy + 36, 22, 54);
    c.fillStyle = PAPER;
    for (var n = 0; n < 2; n++) {
      var left = cx - 30 + n * 38;
      for (var i = 0; i < 4; i++) c.fillRect(left + (i < 2 ? i * 3 : 21 - (i - 1) * 3 + 3), 90 + cy - 3 * (i < 2 ? 2 - i : i - 1), 3, 3 * (i < 2 ? 2 - i : i - 1));
    }
    for (var y = -19; y <= 19; y++) {
      for (var x = -19; x <= 19; x++) {
        var d = Math.sqrt(x * x + y * y), a = Math.atan2(y, x);
        var edge = 16.5 + (Math.cos(a * 12) > 0 ? 2.5 : 0);
        if (d > edge) continue;
        c.fillStyle = d > 14.5 ? DEEP_GOLD : d > 12.5 ? GOLD : d > 11 ? DEEP_GOLD : GOLD;
        c.fillRect(cx + x * r, cy + y * r, r, r);
      }
    }
    pixels(c, F.SHAPES.heart, cx - 21, cy - 18, 6, RUST);
  }
  function certificate() {
    if (!strip) return;
    var c = cert.getContext('2d'), W = cert.width, H = cert.height, mid = W / 2;
    c.textBaseline = 'alphabetic';
    c.imageSmoothingEnabled = false;

    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#f4e2b4';
    for (var y = 0; y < H; y += 4) for (var x = (y & 4); x < W; x += 8) c.fillRect(x, y, 2, 2);
    [[0, 12, INK], [12, 8, GOLD], [20, 4, RUST], [30, 2, DEEP_GOLD]].forEach(function (band) {
      c.strokeStyle = band[2];
      c.lineWidth = band[1];
      c.strokeRect(band[0] + band[1] / 2, band[0] + band[1] / 2, W - band[0] * 2 - band[1], H - band[0] * 2 - band[1]);
    });
    [[46, 46], [W - 66, 46], [46, H - 66], [W - 66, H - 66]].forEach(function (at) { pixels(c, F.SHAPES.star, at[0], at[1], 4, RUST); });

    var title = c.createLinearGradient(0, 62, 0, 96);
    title.addColorStop(0, '#d81a7a');
    title.addColorStop(1, INK);
    c.font = '26px ' + HEAD;
    c.textAlign = 'center';
    c.fillStyle = GOLD;
    c.fillText('CERTIFICATE OF ADOPTION', mid + 3, 95);
    c.fillStyle = title;
    c.fillText('CERTIFICATE OF ADOPTION', mid, 92);
    text(c, 'THE FOXXO DEN', mid, 124, '18px ' + SMALL, RUST);

    text(c, 'This certifies that', mid, 168, '30px ' + BODY, INK);
    var size = fitSize(c, design.name, HEAD, 38, 640);
    text(c, design.name, mid + 3, 222, size + 'px ' + HEAD, GOLD);
    text(c, design.name, mid, 219, size + 'px ' + HEAD, RUST);
    c.fillStyle = INK;
    c.fillRect(100, 234, W - 200, 3);
    text(c, 'has been officially adopted from The Foxxo Den,', mid, 268, '30px ' + BODY, INK);
    text(c, 'to be fed, petted and booped for ever and ever.', mid, 296, '30px ' + BODY, INK);

    /* the portrait */
    var px = mid - 92, py = 318, pw = 184, ph = 156;
    c.fillStyle = INK;
    c.fillRect(px - 6, py - 6, pw + 12, ph + 12);
    c.fillStyle = GOLD;
    c.fillRect(px - 3, py - 3, pw + 6, ph + 6);
    c.fillStyle = '#9fd8ff';
    c.fillRect(px, py, pw, ph);
    c.fillStyle = '#4fb85a';
    c.fillRect(px, py + ph - 28, pw, 28);
    c.drawImage(strip, C.happy * F.W, 0, F.W, F.H, px + 12, py + 16, F.W * 4, F.H * 4);

    /* the date */
    var date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    var left = 158;
    text(c, date, left, 412, '28px ' + BODY, INK);
    c.fillStyle = INK;
    c.fillRect(left - 94, 420, 188, 2);
    text(c, 'DATE OF ADOPTION', left, 440, '14px ' + SMALL, RUST);

    seal(c, W - 158, 392);

    text(c, 'ADOPTION NO. ' + serial(), mid, 516, '14px ' + SMALL, RUST);
    text(c, 'retro.akasammythepuppy.me/adopt', mid, 540, '22px ' + BODY, INK);
    cert.setAttribute('aria-label', 'An adoption certificate for ' + describe() + ', dated ' + date);
  }

  /* ---- taking things home ---- */
  function save(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  function copy(box) {
    settle();
    var done = function () { say('Copied! Now paste it where ' + design.name + ' is going to live.'); };
    var byHand = function () {
      box.focus();
      box.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { /* the message below covers it */ }
      if (ok) done(); else say('Your browser said no, but the text is selected: press Ctrl+C to copy it.');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(box.value).then(done, byHand);
    else byHand();
  }

  /* ---- controls ---- */
  PRESETS.forEach(function (p) {
    var b = document.createElement('button');
    var chip = document.createElement('i');
    b.type = 'button';
    chip.style.setProperty('--a', '#' + p[1]);
    chip.style.setProperty('--b', '#' + p[2]);
    chip.style.setProperty('--c', '#' + p[6]);
    b.appendChild(chip);
    b.appendChild(document.createTextNode(p[0]));
    b.addEventListener('click', function () {
      F.COLORS.forEach(function (slot, n) { design[slot] = p[n + 1]; });
      pickers.forEach(function (k) { k.value = '#' + design[k.dataset.slot]; });
      changed();
      say(design.name + ' looks great in ' + p[0] + '.');
    });
    presetButtons.push(b);
    $('adopt-presets').appendChild(b);
  });

  function typedName(e) {
    if (e.isComposing) return;
    var clean = F.tidyName(nameBox.value);
    if (clean !== nameBox.value) {
      var at = nameBox.selectionStart - (nameBox.value.length - clean.length);
      nameBox.value = clean;
      nameBox.setSelectionRange(at, at);
    }
    design.name = clean.trim() || F.blank().name;
    typed = clean.trim() !== '';
    changed();
  }
  nameBox.addEventListener('input', typedName);
  nameBox.addEventListener('compositionend', typedName);

  pickers.forEach(function (p) {
    p.addEventListener('input', function () {
      var hex = p.value.slice(1).toLowerCase();
      if (!F.validColor(hex)) return;
      design[p.dataset.slot] = hex;
      changed();
    });
  });
  wears.forEach(function (r) {
    r.addEventListener('change', function () {
      if (!r.checked || F.WEARS.indexOf(r.value) < 0) return;
      design.wear = r.value;
      changed();
      yard.act('pet');
      say(r.value === 'none' ? design.name + ' likes the natural look.' : design.name + ' is showing off!');
    });
  });

  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function hsl(h, s, l) {
    var k = function (n) {
      var t = (n + h / 30) % 12, a = s / 100 * Math.min(l / 100, 1 - l / 100);
      return ('0' + Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(t - 3, 9 - t, 1)))).toString(16)).slice(-2);
    };
    return k(0) + k(8) + k(4);
  }
  $('adopt-surprise').addEventListener('click', function () {
    var h = Math.random() * 360;
    var name = typed ? design.name : pick(NAMES);
    design = {
      name: name, wear: pick(F.WEARS),
      fur: hsl(h, 55 + Math.random() * 35, 42 + Math.random() * 24),
      belly: hsl(h + 30, 75, 92),
      mark: hsl(h + 70, 85, 86),
      paws: hsl(h + 200, 35, 26),
      eyes: hsl(h + 180, 60, 18),
      gear: hsl(h + 150, 85, 62)
    };
    var keep = typed;
    fill();
    typed = keep;
    changed();
    yard.act('party');
    say('Ta-da! Meet ' + design.name + '.');
    sfx('boop');
  });
  $('adopt-reset').addEventListener('click', function () {
    design = F.blank();
    fill();
    changed();
    say('Back to a fresh foxxo.');
  });

  yardBtn.addEventListener('click', function () {
    yard.act('pet');
    say(design.name + ' leans into the scritches.');
  });
  moveBox.addEventListener('change', settle);
  scaleBox.addEventListener('change', settle);

  $('adopt-gif-save').addEventListener('click', function () {
    settle();
    save(new Blob([gifBytes()], { type: 'image/gif' }), slug() + '.gif');
    yard.act('party');
    say(design.name + ' is packed and ready! Upload the GIF to your site, then paste the code below it.');
    sfx('bark');
  });
  $('adopt-cert-save').addEventListener('click', function () {
    settle();
    cert.toBlob(function (blob) {
      if (!blob) { say('The printer jammed. Try that again?'); return; }
      save(blob, slug() + '-certificate.png');
      yard.act('party');
      say('Congratulations! ' + design.name + ' is officially yours.');
      sfx('coin');
    }, 'image/png');
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-copy]'), function (b) {
    var box = $(b.dataset.copy);
    b.addEventListener('click', function () { copy(box); });
    box.addEventListener('focus', function () { box.select(); });
  });

  /* ---- starting up ---- */
  function open() {
    var found = F.parse(location.hash);
    design = found || F.blank();
    fill();
    repaint();
    settle();
    if (found) say(design.name + ' is ready for a forever home!');
    else if (location.hash.length > 1) say('That adoption link looked scuffed, so here is a fresh foxxo instead.');
    else say('Hi! I am a brand new foxxo. Make me yours!');
  }
  addEventListener('hashchange', open);
  open();

  /* Canvas text in a web font only works once that font has loaded. */
  var fonts = document.fonts ? Promise.all(['26px ' + HEAD, '30px ' + BODY, '18px ' + SMALL].map(function (f) {
    return document.fonts.load(f);
  })).catch(function () { /* the fallback fonts still make a fine certificate */ }) : Promise.resolve();

  F.ready.then(function (loaded) {
    sheets = loaded;
    form.disabled = false;
    $('adopt-gif-save').disabled = false;
    $('adopt-cert-save').disabled = false;
    repaint();
    settle();
    return fonts;
  }).then(certificate, function () {
    say('The foxxos got lost on the way here. Try reloading the page.');
  });

  setInterval(function () {
    if (document.hidden) return;
    yard.step();
    yard.draw();
  }, 150);

  /* The WIGGLE switch: the preview has to stop or start with everything else. */
  var wasCalm = F.isCalm();
  new MutationObserver(function () {
    if (F.isCalm() === wasCalm) return;
    wasCalm = F.isCalm();
    if (strip) preview();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
})();
