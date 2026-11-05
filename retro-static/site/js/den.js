/* The shell: routing, fake browser, widgets, and all the screen-wide chaos.
   ------------------------------------------------------------------------
   Things you will probably want to edit live in EDIT ME right below.      */
(function () {
  /* ======================= EDIT ME ======================= */
  var PAGES = ['home', 'about', 'ref', 'gallery', 'workshop', 'zone', 'arcade', 'maker', 'adopt', 'links', 'secret'];
  var AWAY = [
    'brb, fixing a bug i made fixing a bug',
    'probably in VRChat rn',
    'remember you deserve to exist',
    'rattling my chains at the moon',
    '#KeepItMello',
    'on a sunset dock with Mello',
    'chewing on a Unity error'
  ];
  var MOODS = [['mello', ':3'], ['sleepy', '-w-'], ['caffeinated', 'O_O'], ['zoomie-ish', '>w<'], ['extra fluffy', 'owo'], ['chain-rattling', '^w^'], ['problem-solving', 'o.o']];
  var TIPS = [
    'It looks like you are browsing a website. Would you like a treat?',
    'Psst. Click the UFO. I dare you.',
    'Try typing "awoo" anywhere on this page.',
    'The address bar up there works. Try a page name. Or a secret.',
    'My pocket self gets hungry. Please feed them. They are me.',
    'Remember you deserve to exist.',
    'Up, up, down, down, left, right, left, right, B, A. Just saying.',
    'Too much? Flip the WIGGLE switch in the top corner and everything holds still.',
    'Press play on FoxAmp. Every note is made live in your browser!'
  ];
  var PAGE_TIPS = {
    ref: 'Artists! Click a colour to copy its hex code.',
    arcade: 'High score lives in your browser. Nobody can see how bad you are.',
    gallery: 'These are real VRChat snaps, crunched down to 32 colours.',
    zone: 'Mello is the blue one. I am the loud one.',
    links: 'Take my button! Please! It gets lonely!',
    maker: 'Everything you make here stays in your browser until you save it.',
    adopt: 'Every foxxo deserves a good home. Ideally yours.',
    secret: 'You found it. I knew you would.'
  };
  /* ======================================================= */

  var root = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };
  var view = $('view');
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function setStatus(t) { $('status-text').textContent = t; }

  /* ---------- calm mode ---------- */
  var calm;
  function freeze(on) {
    Array.prototype.forEach.call(document.images, function (i) {
      if (on) {
        if (!/\.gif($|\?)/i.test(i.src) || i.dataset.gif) return;
        var go = function () {
          try {
            var c = document.createElement('canvas');
            c.width = i.naturalWidth; c.height = i.naturalHeight;
            c.getContext('2d').drawImage(i, 0, 0);
            var url = c.toDataURL();
            i.dataset.gif = i.src; i.src = url;
          } catch (e) {}
        };
        if (i.complete) go(); else i.addEventListener('load', go, { once: true });
      } else if (i.dataset.gif) { i.src = i.dataset.gif; delete i.dataset.gif; }
    });
  }
  function setCalm(on, save) {
    calm = on;
    root.classList.toggle('calm', on);
    root.classList.toggle('wild', !on);
    if (save) store('den.calm', on ? '1' : '0');
    $('t-calm').textContent = on ? 'WIGGLE: OFF' : 'WIGGLE: ON';
    $('t-calm').setAttribute('aria-pressed', String(!on));
    freeze(on);
    Array.prototype.forEach.call(document.querySelectorAll('marquee'), function (m) { try { on ? m.stop() : m.start(); } catch (e) {} });
    if (view.contentWindow) view.contentWindow.postMessage({ den: 'calm', on: on }, '*');
    if (!on) fxStart();
  }

  /* ---------- routing + fake browser ---------- */
  function known(n) { return PAGES.indexOf(n) >= 0; }
  function go(n) {
    var name = (n || 'home').toLowerCase().replace(/^.*\//, '').replace(/\.html?$/, '').trim() || 'home';
    view.src = known(name) ? name : '404';
    loading(name);
  }
  var bar = $('progress').firstElementChild, loadTimer;
  function loading(name) {
    if (!calm) $('throb').src = 'img/throbber.gif';
    setStatus('Contacting host: den.foxxo/' + name + '.html ...');
    var p = 0;
    clearInterval(loadTimer);
    bar.style.width = '0';
    loadTimer = setInterval(function () {
      p = Math.min(92, p + rand(6, 22));
      bar.style.width = p + '%';
    }, 90);
  }
  function loaded(name, title) {
    clearInterval(loadTimer);
    bar.style.width = '100%';
    setTimeout(function () { bar.style.width = '0'; }, 500);
    $('throb').src = 'img/throbber-still.png';
    setStatus('Document: Done (' + rand(0.2, 2.9).toFixed(1) + ' secs at 56k)');
    $('url').value = 'fox://den/' + name + '.html';
    $('win-title').textContent = 'FoxScape Navigator - [' + (title || name).split(' | ')[0] + ']';
    Array.prototype.forEach.call(document.querySelectorAll('#nav a'), function (a) {
      if (a.getAttribute('href') === name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (name !== '404' && location.hash.slice(1) !== name) {
      try { history.replaceState(null, '', name === 'home' ? location.pathname : '#' + name); } catch (e) {}
    }
    document.body.classList.toggle('playing', name === 'arcade');
    if (PAGE_TIPS[name]) setTimeout(function () { say(PAGE_TIPS[name]); }, 900);
    if (name === 'secret') window.Amp && Amp.sfx('coin');
  }
  $('nav').addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    window.Amp && Amp.sfx('blip');
    go(a.getAttribute('href'));
    if (innerWidth < 1041) view.scrollIntoView({ block: 'start' });
    else scrollTo(0, 0);
  });
  $('logo-link').addEventListener('click', function (e) { e.preventDefault(); go('home'); scrollTo(0, 0); });
  $('b-back').onclick = function () { history.back(); };
  $('b-fwd').onclick = function () { history.forward(); };
  $('b-reload').onclick = function () { loading($('url').value.replace(/^.*\//, '').replace('.html', '')); view.src = view.src; };
  $('b-home').onclick = function () { go('home'); };
  $('addr').addEventListener('submit', function (e) { e.preventDefault(); go($('url').value); });
  $('b-close').onclick = function () { dialog('Nice try', "You can't close the Den. The Den closes you.", ['OK', 'Awoo']); };
  $('b-min').onclick = function () { say('Minimize? In THIS economy?'); };
  $('b-max').onclick = function () { say('It is already as big as my mane.'); };

  addEventListener('hashchange', function () { go(location.hash.slice(1)); });

  /* ---------- no gaps: all three columns end at the same line ---------- */
  var pageHeight = 520, settling = false;
  var MIN_TRACKS = 4, MIN_FILL = 28, GAP = 10;
  function balance() {
    settling = false;
    var fills = [$('fill-left'), $('fill-right')];
    var tracks = document.querySelectorAll('#sp-list li');
    fills.forEach(function (f) {
      f.hidden = true; f.style.height = '';
      f.previousElementSibling.style.minHeight = '';
    });
    Array.prototype.forEach.call(tracks, function (li, i) { li.hidden = i >= MIN_TRACKS; });
    var wide = innerWidth > 1040;
    if (!wide) { view.style.height = Math.max(520, pageHeight) + 'px'; return; }
    // A short page grows to meet the side columns...
    var chrome = $('browser').offsetHeight - view.offsetHeight;
    var side = Math.max($('left').offsetHeight, $('right').offsetHeight);
    view.style.height = Math.max(520, pageHeight, side - chrome - GAP) + 'px';
    // ...and a tall page gets more recent plays, then a filler panel for whatever is left.
    var line = $('center').offsetHeight;
    for (var i = MIN_TRACKS; i < tracks.length; i++) {
      tracks[i].hidden = false;
      if ($('right').offsetHeight > line) { tracks[i].hidden = true; break; }
    }
    [[$('left'), fills[0]], [$('right'), fills[1]]].forEach(function (pair) {
      var room = line - pair[0].offsetHeight;
      if (room < MIN_FILL) {
        // Too little for a panel, so the column's last box stretches instead.
        var last = pair[1].previousElementSibling;
        if (room > 0) last.style.minHeight = last.offsetHeight + room + 'px';
        return;
      }
      pair[1].hidden = false;
      pair[1].style.height = room - GAP + 'px';
    });
  }
  function settle() {
    if (settling) return;
    settling = true;
    setTimeout(balance, 30); // a timer, not a frame: background tabs get no frames, and it must still run
  }
  addEventListener('resize', settle);
  document.addEventListener('den:layout', function () { tooltips(); settle(); });
  document.addEventListener('toggle', settle, true);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(settle);

  /* old-school hover tooltips: every picture and link says what it is */
  function tooltips() {
    Array.prototype.forEach.call(document.images, function (i) { if (i.alt && !i.title) i.title = i.alt; });
    Array.prototype.forEach.call(document.links, function (a) {
      if (a.title) return;
      var img = a.querySelector('img');
      a.title = a.getAttribute('aria-label') || a.textContent.trim() || (img && img.alt) || '';
    });
  }
  tooltips();

  /* ---------- messages from pages inside the fake browser ---------- */
  addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== view.contentWindow || !d || !d.den) return;
    if (d.den === 'height') { pageHeight = d.h; settle(); }
    else if (d.den === 'page') { loaded(d.name, d.title); if (calm) view.contentWindow.postMessage({ den: 'calm', on: true }, '*'); }
    else if (d.den === 'move') {
      var r = view.getBoundingClientRect();
      moved(d.x + r.left, d.y + r.top);
    }
    else if (d.den === 'key') keyed(d.key);
    else if (d.den === 'sfx') window.Amp && Amp.sfx(d.name);
    else if (d.den === 'say') say(d.text);
  });

  /* ---------- clock, mood, counter ---------- */
  function clock() {
    var n = new Date();
    $('clk').textContent = n.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    $('day').textContent = n.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }
  clock(); setInterval(clock, 1000);

  var dayNo = Math.floor(Date.now() / 864e5);
  var mood = MOODS[dayNo % MOODS.length];
  $('mood').innerHTML = 'I am feeling: <b>' + mood[0] + '</b> ' + mood[1];

  var visits = parseInt(store('den.visits') || '0', 10) + 1;
  store('den.visits', visits);
  $('odo').innerHTML = String(visits).padStart(6, '0').split('').map(function (d, i) {
    return '<b><span style="animation-delay:' + i * .12 + 's">' + d + '</span></b>';
  }).join('');

  var away = $('awaytxt'), awayI = Math.floor(Math.random() * AWAY.length);
  function nextAway() { away.textContent = AWAY[awayI = (awayI + 1) % AWAY.length]; }
  nextAway(); setInterval(function () { if (!calm) nextAway(); }, 9000);

  Array.prototype.forEach.call(document.querySelectorAll('#todo li'), function (li) {
    li.addEventListener('click', function () { li.classList.toggle('done'); });
  });

  /* ---------- moon phase, drawn pixel by pixel ---------- */
  (function moon() {
    var c = $('moon').getContext('2d'), S = 32, R = 13;
    var syn = 29.530588853, ref = Date.UTC(2000, 0, 6, 18, 14);
    var age = (((Date.now() - ref) / 864e5) % syn + syn) % syn, ph = age / syn;
    var names = ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'waning crescent'];
    $('moonname').textContent = names[Math.floor(ph * 8 + .5) % 8];
    for (var y = -R; y <= R; y++) {
      for (var x = -R; x <= R; x++) {
        if (x * x + y * y > R * R) continue;
        var w = Math.sqrt(R * R - y * y);
        var edge = w * Math.cos(ph * 2 * Math.PI);
        var lit = ph < .5 ? x > edge : x < -edge;
        var crater = (x * 7 + y * 13) % 11 === 0 || (x - 4) * (x - 4) + (y + 3) * (y + 3) < 9;
        c.fillStyle = lit ? (crater ? '#c8b880' : '#fff6c2') : '#241a4e';
        c.fillRect(x + S / 2, y + S / 2, 1, 1);
      }
    }
  })();

  /* ---------- FoxAmp UI ---------- */
  (function amp() {
    var name = $('ampname').firstElementChild, time = $('amptime'), play = $('a-play'), viz = $('ampviz').getContext('2d');
    var data = new Uint8Array(32);
    Amp.onChange(function () {
      name.textContent = Amp.current().name + ' *** original chiptune *** ' + Amp.current().bpm + ' bpm *** ';
      play.setAttribute('aria-pressed', String(Amp.isPlaying()));
      play.textContent = Amp.isPlaying() ? 'II' : '▶';
      $('t-sound').textContent = Amp.isPlaying() ? 'MUSIC: ON' : 'MUSIC: OFF';
      $('t-sound').setAttribute('aria-pressed', String(Amp.isPlaying()));
    });
    name.textContent = Amp.current().name + ' *** press play *** ';
    function toggle() { Amp.isPlaying() ? Amp.stop() : Amp.play(); }
    play.onclick = toggle;
    $('t-sound').onclick = toggle;
    $('a-prev').onclick = Amp.prev;
    $('a-next').onclick = Amp.next;
    $('a-stop').onclick = Amp.stop;
    $('a-vol').oninput = function () { Amp.setVolume(this.value / 100); store('den.vol', this.value); };
    var v = store('den.vol');
    if (v !== null) { $('a-vol').value = v; Amp.setVolume(v / 100); }
    function frame() {
      var t = Math.floor(Amp.time());
      time.textContent = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
      viz.fillStyle = '#000'; viz.fillRect(0, 0, 37, 15);
      var on = Amp.isPlaying() && Amp.levels(data);
      for (var i = 0; i < 12; i++) {
        var h = on ? Math.round(data[i + 1] / 255 * 15) : 1;
        for (var y = 0; y < h; y++) {
          viz.fillStyle = y > 11 ? '#ff5a3a' : (y > 7 ? '#ffd23f' : '#7fff9a');
          viz.fillRect(i * 3, 14 - y, 2, 1);
        }
      }
      setTimeout(function () { requestAnimationFrame(frame); }, 50);
    }
    frame();
  })();

  $('t-sfx').onclick = function () {
    var on = !Amp.sfxOn();
    Amp.setSfx(on); store('den.sfx', on ? '1' : '0');
    this.textContent = on ? 'BLIPS: ON' : 'BLIPS: OFF';
    this.setAttribute('aria-pressed', String(on));
  };
  if (store('den.sfx') === '0') { Amp.setSfx(false); $('t-sfx').textContent = 'BLIPS: OFF'; $('t-sfx').setAttribute('aria-pressed', 'false'); }
  $('t-calm').onclick = function () { setCalm(!calm, true); };

  /* ---------- falling things, by season ---------- */
  function season() {
    var m = new Date().getMonth();
    if (m === 11 || m < 2) return ['fall-snow', 'fall-snow', 'fall-star'];
    if (m < 5) return ['fall-flower', 'fall-flower', 'fall-paw'];
    if (m < 8) return ['fall-star', 'fall-flower', 'fall-paw'];
    return ['fall-leaf1', 'fall-leaf2', 'fall-leaf3', 'fall-paw'];
  }
  var fxOn = false;
  function fxStart() {
    if (fxOn || calm) return;
    fxOn = true;
    var kinds = season(), fx = $('fx');
    var count = innerWidth < 700 ? 7 : 14;
    for (var i = 0; i < count; i++) {
      var d = document.createElement('div');
      d.className = 'faller';
      d.style.left = rand(0, 100) + 'vw';
      var dur = rand(9, 19);
      d.style.animationDuration = dur + 's';
      d.style.animationDelay = -rand(0, dur) + 's';
      var im = document.createElement('i');
      im.style.backgroundImage = 'url(img/' + pick(kinds) + '.gif)';
      im.style.animationDuration = rand(1.6, 3.4) + 's';
      d.appendChild(im);
      fx.appendChild(d);
    }
    ufoLoop();
    chaseLoop();
  }

  /* ---------- UFOX ---------- */
  var ufo = $('ufo');
  function ufoMove() {
    var x = rand(0, innerWidth - 80), y = rand(10, Math.min(innerHeight - 200, 420));
    ufo.style.transform = 'translate(' + x + 'px,' + y + 'px)';
  }
  function ufoLoop() { ufoMove(); setInterval(function () { if (!calm && !document.hidden) ufoMove(); }, 5200); }
  ufo.querySelector('button').onclick = function () {
    ufo.classList.add('on');
    Amp.sfx('ufo');
    say(pick(['Take me to your leader. Or a snack.', 'I am not lost. I am scouting.', 'This UFO is 100% fox operated.', 'Beaming up one (1) treat.']));
    setTimeout(function () { ufo.classList.remove('on'); }, 2400);
  };

  /* ---------- Mello chases Sammy along the bottom of the screen ---------- */
  function chase() {
    if (calm || document.hidden) return;
    [['img/run-sammy.gif', 0], ['img/run-mello.gif', 1150]].forEach(function (r) {
      setTimeout(function () {
        var i = document.createElement('i');
        i.style.backgroundImage = 'url(' + r[0] + ')'; i.className = 'runner';
        document.body.appendChild(i);
        setTimeout(function () { i.remove(); }, 7200);
      }, r[1]);
    });
  }
  function chaseLoop() { setTimeout(chase, 14000); setInterval(chase, 52000); }

  /* ---------- cursor sparkle trail + chaser fox ---------- */
  var mx = innerWidth / 2, my = innerHeight / 2, lastTrail = 0, lastMove = Date.now();
  var sparks = ['img/spark-a.png', 'img/spark-b.png', 'img/spark-c.png'];
  function moved(x, y) {
    mx = x; my = y; lastMove = Date.now();
    if (calm || lastMove - lastTrail < 55) return;
    lastTrail = lastMove;
    var s = document.createElement('i');
    s.style.backgroundImage = 'url(' + pick(sparks) + ')'; s.className = 'trail';
    s.style.left = x + rand(-6, 10) + 'px'; s.style.top = y + rand(-2, 14) + 'px';
    document.body.appendChild(s);
    setTimeout(function () { s.remove(); }, 700);
  }
  addEventListener('mousemove', function (e) { moved(e.clientX, e.clientY); }, { passive: true });

  var ch = $('chaser'), cx = 60, cy = innerHeight - 60, frame = 0, tick = 0;
  function show(i, mirror) {
    ch.style.backgroundPosition = (-40 * i) + 'px 0';
    ch.style.transform = 'translate(' + Math.round(cx - 20) + 'px,' + Math.round(cy - 16) + 'px)' + (mirror ? ' scaleX(-1)' : '');
  }
  setInterval(function () {
    if (calm || document.hidden) return;
    tick++;
    var dx = mx - cx, dy = my + 26 - cy, dist = Math.hypot(dx, dy);
    if (dist > 34) {
      var sp = Math.min(9, dist / 9 + 2);
      cx += dx / dist * sp; cy += dy / dist * sp;
      show(tick % 4, dx < 0);
    } else if (Date.now() - lastMove > 12000) {
      show(8 + (tick >> 3) % 2, false);
    } else {
      show(tick % 40 > 36 ? 5 : ((tick >> 3) % 7 === 6 ? 7 : 4), false);
    }
  }, 90);

  /* ---------- buddy (desktop assistant) ---------- */
  var bubble = $('bubble'), bubbleT;
  function say(t) {
    $('bubbletxt').textContent = t;
    bubble.hidden = false;
    clearTimeout(bubbleT);
    bubbleT = setTimeout(function () { bubble.hidden = true; }, 7000);
  }
  var buddyImg = $('buddy').querySelector('img');
  $('buddybtn').onclick = function () {
    Amp.sfx('bark');
    say(pick(TIPS));
    if (calm) return;
    buddyImg.src = 'img/sammy-wave.gif';
    setTimeout(function () { buddyImg.src = 'img/sammy-idle.gif'; }, 1800);
  };
  bubble.querySelector('.x').onclick = function () { bubble.hidden = true; };
  setInterval(function () { if (!calm && !document.hidden && bubble.hidden) say(pick(TIPS)); }, 42000);

  /* ---------- Win9x popups ---------- */
  function dialog(title, text, buttons, icon) {
    var d = document.createElement('div');
    d.className = 'dlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', title);
    d.innerHTML = '<header><span></span><button aria-label="Close">x</button></header><div class="body"><img alt="Sammy" src="' + (icon || 'img/sammy-bust.gif') + '"><p></p></div><footer></footer>';
    d.querySelector('header span').textContent = title;
    d.querySelector('p').textContent = text;
    var shut = function () { d.remove(); };
    d.querySelector('header button').onclick = shut;
    buttons.forEach(function (b) {
      var x = document.createElement('button');
      x.className = 'btn'; x.textContent = b;
      x.onclick = function () { Amp.sfx('boop'); shut(); };
      d.querySelector('footer').appendChild(x);
    });
    var h = d.querySelector('header');
    h.addEventListener('pointerdown', function (e) {
      if (e.target.tagName === 'BUTTON') return;
      var r = d.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
      d.style.marginLeft = 0;
      var mv = function (ev) { d.style.left = ev.clientX - ox + 'px'; d.style.top = ev.clientY - oy + 'px'; };
      var up = function () { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    document.body.appendChild(d);
    return d;
  }
  function popupOnce() {
    try { if (sessionStorage.getItem('den.popup')) return; sessionStorage.setItem('den.popup', '1'); } catch (e) {}
    setTimeout(function () {
      if (calm) return;
      dialog('CONGRATULATIONS!!!', 'You are the 1,000,000th visitor to this exact pixel! You have won ONE (1) head pat.', ['Claim pat', 'No thanks']);
    }, 38000);
  }

  /* ---------- secret codes ---------- */
  var KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  var ki = 0, typed = '';
  function keyed(k) {
    ki = (k === KONAMI[ki] || k.toLowerCase() === KONAMI[ki]) ? ki + 1 : (k === KONAMI[0] ? 1 : 0);
    if (ki === KONAMI.length) {
      ki = 0;
      root.classList.toggle('party');
      Amp.sfx('bark');
      if (root.classList.contains('party')) { go('secret'); say('PARTY MODE! Do the code again to stop.'); }
    }
    typed = (typed + k.toLowerCase()).slice(-4);
    if (typed === 'awoo') {
      typed = '';
      Amp.sfx('howl');
      var h = document.createElement('div');
      h.id = 'howl'; h.textContent = 'AWOOOOOO!!';
      document.body.appendChild(h);
      setTimeout(function () { h.remove(); }, 3000);
    }
  }
  addEventListener('keydown', function (e) {
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
    keyed(e.key);
  });

  /* ---------- flaming text: fire seeded from the logo's own letter shapes ---------- */
  (function fire() {
    var cv = $('fire'), W = 136, H = 27, LOGO_H = 19;
    cv.width = W; cv.height = H;
    var c = cv.getContext('2d'), img = c.createImageData(W, H);
    var heat = new Uint8Array(W * H), seeds = [];
    var pal = [[0, 0, 0, 0], [122, 42, 8, 150], [194, 74, 16, 215], [239, 106, 20, 240], [255, 143, 31, 250], [255, 181, 46, 255], [255, 210, 63, 255], [255, 246, 194, 255]];
    var src = new Image();
    src.onload = function () {
      try {
        var o = document.createElement('canvas');
        o.width = W; o.height = LOGO_H;
        var g = o.getContext('2d');
        g.drawImage(src, 0, 0, W, LOGO_H);
        var a = g.getImageData(0, 0, W, LOGO_H).data;
        for (var y = 0; y < LOGO_H; y++) {
          for (var x = 0; x < W; x++) {
            if (a[(y * W + x) * 4 + 3] > 100) seeds.push((y + H - LOGO_H) * W + x);
          }
        }
        step();
      } catch (e) { cv.style.display = 'none'; }
    };
    src.src = 'img/logo-still.png';
    function step() {
      if (!calm && !document.hidden) {
        for (var s = 0; s < seeds.length; s++) if (Math.random() < .42) heat[seeds[s]] = 7;
        for (var y = 1; y < H; y++) {
          for (var x = 0; x < W; x++) {
            var i = y * W + x, r = (Math.random() * 3) | 0;
            var t = i - W + 1 - r;
            var v = heat[i] - (Math.random() < .62 ? 1 : 0);
            heat[t < 0 ? 0 : t] = v < 0 ? 0 : v;
          }
        }
        for (var p = 0; p < W * H; p++) {
          var q = pal[heat[p]];
          img.data[p * 4] = q[0]; img.data[p * 4 + 1] = q[1]; img.data[p * 4 + 2] = q[2]; img.data[p * 4 + 3] = q[3];
        }
        c.putImageData(img, 0, 0);
      }
      setTimeout(step, 75);
    }
  })();

  /* ---------- splash: FoxNet dial-up ---------- */
  var script = [
    ['FOXNET DIALER v2.0', 200],
    ['(c) 1998 Den Systems Inc.', 200],
    ['', 120],
    ['ATZ', 260],
    ['OK', 180],
    ['ATDT 1-800-FOXXO-DEN', 520],
    ['CARRIER 56000', 420],
    ['PROTOCOL: PAWS/2.0', 260],
    ['SNIFFING FOR TREATS... OK', 380],
    ['POLISHING CHAINS...... OK', 380],
    ['PULLING UP SOCKS...... OK', 380],
    ['', 100],
    ['CONNECT! WELCOME, WEBSURFER.', 0]
  ];
  function runTerm() {
    var t = $('term'), i = 0, out = '';
    if (calm) { t.textContent = script.map(function (s) { return s[0]; }).join('\n'); return; }
    (function line() {
      if (i >= script.length) return;
      out += script[i][0] + '\n';
      t.textContent = out + '█';
      t.scrollTop = t.scrollHeight;
      setTimeout(line, script[i++][1]);
    })();
  }
  function enter(withSound) {
    var s = $('splash');
    s.classList.add('gone');
    setTimeout(function () { s.remove(); }, 600);
    try { sessionStorage.setItem('den.in', '1'); } catch (e) {}
    if (withSound) { Amp.sfx('dial'); setTimeout(Amp.play, 2400); }
    else { Amp.setSfx(store('den.sfx') === '1'); if (store('den.sfx') !== '1') { $('t-sfx').textContent = 'BLIPS: OFF'; $('t-sfx').setAttribute('aria-pressed', 'false'); } }
    popupOnce();
    setTimeout(function () { say('Hi! I\'m Sammy! Click me if you get lost.'); }, 1200);
  }
  $('in-sound').onclick = function () { enter(true); };
  $('in-quiet').onclick = function () { enter(false); };

  /* ---------- start ---------- */
  var pref = store('den.calm');
  if (pref === null) pref = matchMedia('(prefers-reduced-motion: reduce)').matches ? '1' : '0';
  setCalm(pref === '1', false);
  var first = location.hash.slice(1);
  if (first) go(first); else loading('home');
  var been = false;
  try { been = !!sessionStorage.getItem('den.in'); } catch (e) {}
  if (been || first) { $('splash').remove(); popupOnce(); } else runTerm();
})();
