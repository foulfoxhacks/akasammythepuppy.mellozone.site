/* FOXXO FETCH: catch treats, dodge bugs. An original little catch-'em game. */
(function () {
  var cv = document.getElementById('game');
  var W = 272, H = 184;
  cv.width = W; cv.height = H;
  var c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;
  var sheet = new Image();
  sheet.src = 'img/sheet-sammy.png';
  var scene = new Image();
  scene.src = 'img/stars-still.png';

  var best = 0;
  try { best = parseInt(localStorage.getItem('den.fetch') || '0', 10); } catch (e) {}

  var state = 'title', score, lives, items, sammy, keys = {}, spawn, speed, tick = 0, flash = 0, pops;
  var pointerX = null;

  /* Daily challenge: the date picks the drops, so everyone plays the same day. */
  var wantDaily = false, daily = false, drops = 0, rand = Math.random;
  function utcDay() { return new Date().toISOString().slice(0, 10); }
  function seeded(text) {
    var s = 2166136261;
    for (var i = 0; i < text.length; i++) s = Math.imul(s ^ text.charCodeAt(i), 16777619);
    s = (s >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }
  /* Classic ramps up with your score. Daily ramps with the drop count, so how well you play can
     never change what falls or when. worker/rules.js mirrors these numbers to spot fake scores. */
  function pace() { return daily ? drops : score; }

  function reset() {
    score = 0; lives = 3; items = []; pops = []; spawn = 0; speed = .9; flash = 0; drops = 0;
    sammy = { x: W / 2, dir: 1 };
    pointerX = null;
    state = 'play';
    daily = wantDaily;
    var day = daily ? utcDay() : null;
    rand = daily ? seeded(day) : Math.random;
    /* community.js is optional: without it the game simply stays local. */
    if (window.denBoard) denBoard.runStart(daily ? 'daily' : 'classic', day);
  }

  var KINDS = [
    { k: 'bone', pts: 1, w: 50 },
    { k: 'chain', pts: 5, w: 16 },
    { k: 'sock', pts: 3, w: 22 },
    { k: 'bug', pts: 0, w: 26 }
  ];
  function roll() {
    var r = rand() * 114;
    for (var i = 0; i < KINDS.length; i++) { r -= KINDS[i].w; if (r < 0) return KINDS[i]; }
    return KINDS[0];
  }

  function px(x, y, w, h, col) { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); }
  function drawItem(it) {
    var x = it.x, y = it.y;
    if (it.k === 'bone') {
      px(x - 5, y - 1, 10, 3, '#fff0dc'); px(x - 7, y - 3, 3, 3, '#fff0dc'); px(x - 7, y + 1, 3, 3, '#fff0dc');
      px(x + 4, y - 3, 3, 3, '#fff0dc'); px(x + 4, y + 1, 3, 3, '#fff0dc');
    } else if (it.k === 'chain') {
      for (var i = 0; i < 3; i++) {
        c.strokeStyle = i % 2 ? '#bd8416' : '#ffd23f';
        c.strokeRect(Math.round(x - 8 + i * 5) + .5, Math.round(y - 2) + .5, 5, 4);
      }
    } else if (it.k === 'sock') {
      for (var j = 0; j < 4; j++) px(x - 2, y - 7 + j * 3, 5, 3, j % 2 ? '#fff6e6' : '#d8942c');
      px(x - 2, y + 5, 8, 3, '#d8942c');
    } else {
      px(x - 4, y - 3, 8, 7, '#ff3a4a'); px(x - 3, y - 5, 6, 2, '#1a0a1a');
      px(x - 6, y - 2, 2, 1, '#1a0a1a'); px(x + 4, y - 2, 2, 1, '#1a0a1a');
      px(x - 6, y + 1, 2, 1, '#1a0a1a'); px(x + 4, y + 1, 2, 1, '#1a0a1a');
      px(x - 2, y - 4, 1, 1, '#fff'); px(x + 1, y - 4, 1, 1, '#fff');
      px(x, y - 3, 1, 7, '#1a0a1a');
    }
  }
  function text(t, x, y, col, size, align) {
    c.font = (size || 8) + 'px "Press Start 2P", monospace';
    c.textAlign = align || 'left';
    c.fillStyle = '#2a0a3a'; c.fillText(t, x + 1, y + 1);
    c.fillStyle = col; c.fillText(t, x, y);
  }

  function update() {
    tick++;
    if (state !== 'play') return;
    var mv = 0;
    if (keys.ArrowLeft || keys.a) mv = -3;
    if (keys.ArrowRight || keys.d) mv = 3;
    if (mv) { sammy.x += mv; sammy.dir = mv; pointerX = null; }
    else if (pointerX !== null) {
      var dx = pointerX - sammy.x;
      if (Math.abs(dx) > 2) { sammy.x += Math.sign(dx) * Math.min(4, Math.abs(dx)); sammy.dir = dx; }
    }
    sammy.x = Math.max(16, Math.min(W - 16, sammy.x));

    if (--spawn <= 0) {
      var k = roll();
      items.push({ k: k.k, pts: k.pts, x: 12 + rand() * (W - 24), y: -8, v: speed + rand() * .7 });
      drops++;
      spawn = Math.max(14, 44 - pace() / 6);
    }
    speed = Math.min(2.6, .9 + pace() / 120);

    items = items.filter(function (it) {
      it.y += it.v;
      if (it.y > 138 && it.y < 170 && Math.abs(it.x - sammy.x) < 17) {
        if (it.k === 'bug') {
          lives--; flash = 10;
          window.denSfx && denSfx('hurt');
          pops.push({ x: it.x, y: it.y, t: 'OW!', c: '#ff5a5a', n: 26 });
          if (lives <= 0) over();
        } else {
          score += it.pts;
          window.denSfx && denSfx('coin');
          pops.push({ x: it.x, y: it.y, t: '+' + it.pts, c: '#ffd23f', n: 26 });
        }
        return false;
      }
      return it.y < H + 10;
    });
    pops = pops.filter(function (p) { p.y -= .5; return --p.n > 0; });
    if (flash) flash--;
  }
  function over() {
    state = 'over';
    if (score > best) {
      best = score;
      try { localStorage.setItem('den.fetch', best); } catch (e) {}
    }
    if (window.denBoard) denBoard.runOver(score);
  }

  function draw() {
    c.fillStyle = '#08031c'; c.fillRect(0, 0, W, H);
    if (scene.complete && scene.naturalWidth) { c.drawImage(scene, 0, 0); c.drawImage(scene, 256, 0); }
    // ground
    px(0, 168, W, 16, '#3a1a78');
    for (var x = 0; x < W; x += 8) px(x, 168, 4, 2, '#a06aff');
    if (state !== 'title') {
      items.forEach(drawItem);
      if (sheet.complete) {
        var moving = state === 'play' && (keys.ArrowLeft || keys.ArrowRight || keys.a || keys.d || (pointerX !== null && Math.abs(pointerX - sammy.x) > 3));
        var f = state === 'over' ? 8 : (moving ? (tick >> 2) % 4 : 4);
        var sx = Math.round(sammy.x - 20), sy = 139;
        c.save();
        if (sammy.dir < 0) { c.translate(sx + 40, sy); c.scale(-1, 1); c.drawImage(sheet, f * 40, 0, 40, 32, 0, 0, 40, 32); }
        else c.drawImage(sheet, f * 40, 0, 40, 32, sx, sy, 40, 32);
        c.restore();
      }
      pops.forEach(function (p) { text(p.t, p.x, p.y, p.c, 8, 'center'); });
      text('SCORE ' + score, 6, 13, '#ffd23f');
      text('HI ' + best, W / 2, 13, '#7fd0ff', 8, 'center');
      if (daily) text('DAILY', 6, 25, '#7fff9a');
      for (var i = 0; i < lives; i++) { px(W - 14 - i * 12, 6, 3, 3, '#ff4f8a'); px(W - 10 - i * 12, 6, 3, 3, '#ff4f8a'); px(W - 14 - i * 12, 8, 7, 2, '#ff4f8a'); px(W - 12 - i * 12, 10, 3, 2, '#ff4f8a'); }
    }
    if (flash % 4 > 1) { c.fillStyle = 'rgba(255,60,80,.28)'; c.fillRect(0, 0, W, H); }
    if (state === 'title') {
      text('FOXXO FETCH', W / 2, 52, '#ffd23f', 16, 'center');
      text('CATCH TREATS. DODGE BUGS.', W / 2, 76, '#fff0dc', 8, 'center');
      drawItem({ k: 'bone', x: 70, y: 98 }); text('1', 84, 102, '#fff0dc');
      drawItem({ k: 'sock', x: 112, y: 98 }); text('3', 126, 102, '#fff0dc');
      drawItem({ k: 'chain', x: 156, y: 98 }); text('5', 170, 102, '#fff0dc');
      drawItem({ k: 'bug', x: 204, y: 98 }); text('!!', 214, 102, '#ff5a5a');
      text(wantDaily ? 'DAILY ' + utcDay() : 'CLASSIC', W / 2, 120, '#7fd0ff', 8, 'center');
      if ((tick >> 5) % 2 === 0) text('PRESS SPACE OR TAP', W / 2, 134, '#7fff9a', 8, 'center');
    }
    if (state === 'over') {
      text('GAME OVER', W / 2, 70, '#ff5a5a', 16, 'center');
      text('SCORE ' + score, W / 2, 92, '#ffd23f', 8, 'center');
      if ((tick >> 5) % 2 === 0) text('SPACE OR TAP TO RETRY', W / 2, 114, '#7fff9a', 8, 'center');
    }
  }

  var last = 0, acc = 0;
  function loop(t) {
    acc += Math.min(100, t - last); last = t;
    while (acc >= 16.67) { update(); acc -= 16.67; }
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  function start() { if (state !== 'play') reset(); }
  addEventListener('keydown', function (e) {
    /* The page has a form and buttons now: typing initials must not steer Sammy or restart. */
    if (/^(INPUT|BUTTON|A)$/.test(e.target.tagName || '')) return;
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    keys[k] = true;
    if (k === ' ' || k === 'ArrowLeft' || k === 'ArrowRight') e.preventDefault();
    if (k === ' ' || k === 'Enter') start();
  });
  addEventListener('keyup', function (e) { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
  function aim(e) {
    var r = cv.getBoundingClientRect();
    pointerX = (e.clientX - r.left) / r.width * W;
  }
  cv.addEventListener('pointerdown', function (e) { start(); aim(e); });
  cv.addEventListener('pointermove', aim);

  /* A run in progress is left alone: the choice applies to the next one. */
  var modes = document.querySelectorAll('[data-mode]');
  Array.prototype.forEach.call(modes, function (button) {
    button.addEventListener('click', function () {
      wantDaily = button.getAttribute('data-mode') === 'daily';
      Array.prototype.forEach.call(modes, function (other) {
        other.setAttribute('aria-pressed', String(other === button));
      });
      if (state !== 'play') state = 'title';
      cv.focus();
    });
  });
})();
