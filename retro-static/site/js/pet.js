/* Pocket Sammy: a little LCD pet. Saved in the visitor's own browser. */
(function () {
  var cv = document.getElementById('petlcd');
  if (!cv) return;
  var c = cv.getContext('2d');
  var W = 100, H = 60;
  cv.width = W; cv.height = H;
  c.imageSmoothingEnabled = false;
  var sheet = new Image();
  sheet.src = 'img/sheet-lcd.png';
  var DARK = '#1f3a1a', MID = '#6a8f40', BG = '#c4d88c';

  var KEY = 'den.pet';
  var s = { belly: 70, fun: 70, zzz: 80, last: Date.now(), nap: false };
  try { s = Object.assign(s, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}

  function clamp(v) { return Math.max(0, Math.min(100, v)); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function decay() {
    var now = Date.now(), m = Math.min(720, (now - s.last) / 60000);
    s.last = now;
    s.belly = clamp(s.belly - m * .35);
    s.fun = clamp(s.fun - m * .3);
    s.zzz = clamp(s.zzz + (s.nap ? m * 3 : -m * .2));
    if (s.nap && s.zzz >= 100) s.nap = false;
  }
  decay();

  var mood = 'idle', moodT = 0, msg = '', msgT = 0, tick = 0, food = 0;
  function say(t, ms) { msg = t; msgT = ms || 40; }
  function act(name) {
    decay();
    if (s.nap && name !== 'nap') { say('shhh zzz'); return; }
    if (name === 'feed') { s.belly = clamp(s.belly + 24); s.zzz = clamp(s.zzz - 2); mood = 'happy'; moodT = 16; food = 16; say(s.belly > 95 ? 'so full!!' : 'nom nom'); window.Amp && Amp.sfx('coin'); }
    if (name === 'play') {
      if (s.zzz < 12) { say('too sleepy'); return; }
      s.fun = clamp(s.fun + 24); s.zzz = clamp(s.zzz - 8); s.belly = clamp(s.belly - 3); mood = 'zoom'; moodT = 22; say('zoomies!'); window.Amp && Amp.sfx('bark');
    }
    if (name === 'boop') { s.fun = clamp(s.fun + 6); mood = 'happy'; moodT = 10; say('boop!'); window.Amp && Amp.sfx('boop'); }
    if (name === 'nap') { s.nap = !s.nap; say(s.nap ? 'goodnight' : 'good morning'); }
    save();
  }
  Array.prototype.forEach.call(document.querySelectorAll('#pet [data-act]'), function (b) {
    b.addEventListener('click', function () { act(b.dataset.act); draw(); });
  });

  function cell(i, x, y, mirror) {
    if (mirror) {
      c.save(); c.translate(x + 40, y); c.scale(-1, 1);
      c.drawImage(sheet, i * 40, 0, 40, 32, 0, 0, 40, 32);
      c.restore();
    } else c.drawImage(sheet, i * 40, 0, 40, 32, x, y, 40, 32);
  }
  function meter(x, y, v, label) {
    c.fillStyle = DARK;
    c.fillText(label, x, y + 5);
    c.strokeStyle = DARK; c.strokeRect(x + 6.5, y + .5, 22, 4);
    c.fillRect(x + 7, y + 1, Math.round(v / 100 * 21), 3);
  }

  var walk = 30, dir = 1;
  function draw() {
    c.fillStyle = BG; c.fillRect(0, 0, W, H);
    c.fillStyle = MID;
    for (var i = 0; i < W; i += 4) c.fillRect(i, 50, 2, 1);
    if (!sheet.complete) return;
    var calm = document.documentElement.classList.contains('calm');
    var low = Math.min(s.belly, s.fun);
    var y = 18;
    if (s.nap) {
      cell(8 + (tick >> 3) % 2, 30, y);
      c.fillStyle = DARK; c.font = '8px Silkscreen, monospace';
      c.fillText((tick >> 3) % 2 ? 'z' : 'Z', 68, 22 - (tick >> 3) % 2 * 3);
    } else if (mood === 'zoom') {
      walk += dir * 3;
      if (walk > 58) dir = -1;
      if (walk < 2) dir = 1;
      cell(tick % 4, walk, y, dir < 0);
    } else if (mood === 'happy') {
      cell(6, 30, y - (tick % 4 < 2 ? 2 : 0));
    } else {
      var blink = tick % 48 > 44;
      cell(blink ? 5 : ((tick >> 2) % 6 === 5 ? 7 : 4), 30, y);
      if (low < 25 && (tick >> 3) % 2) { c.fillStyle = DARK; c.fillRect(70, 22, 2, 7); c.fillRect(70, 31, 2, 2); }
    }
    if (food > 0) {
      c.fillStyle = DARK;
      var bx = 62 - (16 - food);
      c.fillRect(bx, 38, 8, 2); c.fillRect(bx - 1, 37, 2, 4); c.fillRect(bx + 7, 37, 2, 4);
    }
    c.font = '8px Silkscreen, monospace';
    c.textBaseline = 'alphabetic';
    meter(2, 2, s.belly, 'B');
    meter(36, 2, s.fun, 'F');
    meter(70, 2, s.zzz, 'Z');
    c.fillStyle = DARK;
    var line = msgT > 0 ? msg : (s.nap ? 'sleeping...' : (low < 25 ? (s.belly < s.fun ? 'hungry...' : 'bored...') : 'mello :3'));
    c.fillText(line, 3, 58);
    if (!calm) tick++;
    if (moodT > 0 && --moodT === 0) mood = 'idle';
    if (msgT > 0) msgT--;
    if (food > 0) food--;
  }
  sheet.onload = draw;
  setInterval(function () {
    if (document.hidden) return;
    draw();
  }, 150);
  setInterval(function () { decay(); save(); }, 30000);
})();
