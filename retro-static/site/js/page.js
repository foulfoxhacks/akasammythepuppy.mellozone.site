/* Runs inside each page: talks to the shell, handles calm mode, small page toys.
   Every page also works on its own URL. Never redirect a page into the shell from here: search
   engines would treat that as a redirect to the home page and drop the page from their index. */
(function () {
  var root = document.documentElement;
  var framed = window.top !== window.self;
  root.classList.toggle('framed', framed);

  function send(msg) { if (framed) { msg.den = msg.den || 'x'; parent.postMessage(msg, '*'); } }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ---- calm mode ---- */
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
          } catch (e) { /* opened from disk: leave it moving */ }
        };
        if (i.complete) go(); else i.addEventListener('load', go, { once: true });
      } else if (i.dataset.gif) {
        i.src = i.dataset.gif; delete i.dataset.gif;
      }
    });
  }
  function setCalm(on) {
    root.classList.toggle('calm', on);
    root.classList.toggle('wild', !on);
    freeze(on);
    Array.prototype.forEach.call(document.querySelectorAll('marquee'), function (m) { try { on ? m.stop() : m.start(); } catch (e) {} });
  }
  var pref = store('den.calm');
  if (pref === null) pref = matchMedia('(prefers-reduced-motion: reduce)').matches ? '1' : '0';
  setCalm(pref === '1');

  /* ---- talk to the shell ---- */
  var pageName = location.pathname.split('/').pop().replace(/\.html$/, '') || 'home';
  function reportHeight() {
    var p = document.getElementById('page');
    if (p) send({ den: 'height', h: p.offsetHeight + 4 }); // offsetHeight ignores the tube-on squash
  }
  // sent on load, not right away: the shell may still be starting up
  addEventListener('load', function () {
    send({ den: 'page', name: pageName, title: document.title });
    reportHeight();
  });
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(reportHeight);
    addEventListener('DOMContentLoaded', function () { var p = document.getElementById('page'); if (p) ro.observe(p); });
  }
  var queued = null;
  addEventListener('mousemove', function (e) {
    if (!queued) requestAnimationFrame(function () { send(queued); queued = null; });
    queued = { den: 'move', x: e.clientX, y: e.clientY };
  }, { passive: true });
  addEventListener('keydown', function (e) {
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
    send({ den: 'key', key: e.key });
  });
  addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a,button');
    if (a) send({ den: 'sfx', name: 'blip' });
  });
  addEventListener('message', function (e) {
    if (e.data && e.data.den === 'calm') setCalm(e.data.on);
  });
  window.denSfx = function (n) { send({ den: 'sfx', name: n }); };
  window.denSay = function (t) { send({ den: 'say', text: t }); };

  /* ---- external links open in a new tab ---- */
  addEventListener('DOMContentLoaded', function () {
    setCalm(root.classList.contains('calm'));
    Array.prototype.forEach.call(document.querySelectorAll('a[href^="http"],a[href^="mailto"]'), function (a) {
      a.target = '_blank'; a.rel = 'noopener';
    });

    /* old-school hover tooltips: every picture and link says what it is */
    Array.prototype.forEach.call(document.images, function (i) { if (i.alt && !i.title) i.title = i.alt; });
    Array.prototype.forEach.call(document.links, function (a) {
      if (a.title) return;
      var img = a.querySelector('img');
      a.title = a.getAttribute('aria-label') || a.textContent.trim() || (img && img.alt) || '';
    });

    /* typewriter: <div data-type>text</div> */
    Array.prototype.forEach.call(document.querySelectorAll('[data-type]'), function (el) {
      if (root.classList.contains('calm')) return;
      var full = el.textContent, i = 0;
      el.style.minHeight = el.offsetHeight + 'px';
      el.textContent = '';
      (function tick() {
        el.textContent = full.slice(0, ++i) + (i < full.length ? '_' : '');
        if (i < full.length) setTimeout(tick, full[i] === '\n' ? 180 : 16);
      })();
    });

    /* hex swatches copy to the clipboard */
    Array.prototype.forEach.call(document.querySelectorAll('[data-hex]'), function (b) {
      b.addEventListener('click', function () {
        var hex = b.dataset.hex;
        var done = function () {
          var t = document.getElementById('toast') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'toast' }));
          t.textContent = hex + ' copied!';
          clearTimeout(t._t); t._t = setTimeout(function () { t.remove(); }, 1400);
        };
        if (navigator.clipboard) navigator.clipboard.writeText(hex).then(done, done); else done();
      });
    });

    /* snoot booper */
    var boop = document.getElementById('boop');
    if (boop) {
      var n = parseInt(store('den.boops') || '0', 10);
      var out = document.getElementById('boops');
      var idle = boop.getAttribute('src');
      var timer;
      out.textContent = n;
      boop.parentNode.addEventListener('click', function () {
        n++; store('den.boops', n); out.textContent = n;
        boop.src = 'img/sammy-love.gif';
        send({ den: 'sfx', name: 'boop' });
        clearTimeout(timer);
        timer = setTimeout(function () { boop.src = idle; }, 1800);
      });
    }

    /* photo album */
    var lb = document.getElementById('lightbox');
    if (lb) {
      var img = lb.querySelector('img'), cap = lb.querySelector('p'), ttl = lb.querySelector('header span');
      Array.prototype.forEach.call(document.querySelectorAll('.album button'), function (b) {
        b.addEventListener('click', function () {
          var t = b.querySelector('img');
          img.src = t.src; img.alt = t.alt; cap.textContent = b.dataset.cap; ttl.textContent = b.querySelector('span').textContent + '.gif';
          lb.hidden = false; lb.querySelector('button').focus();
          lb.scrollIntoView();
        });
      });
      var shut = function () { lb.hidden = true; };
      lb.addEventListener('click', function (e) { if (e.target === lb) shut(); });
      lb.querySelector('button').addEventListener('click', shut);
      addEventListener('keydown', function (e) { if (e.key === 'Escape') shut(); });
    }
  });
})();
