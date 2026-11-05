/* The parts of the Den that need the backend: the shared hit counter in the shell and the Foxxo
   Fetch boards in the arcade. All of it is optional. If /api/* cannot be reached, each widget says
   so calmly and everything else carries on. Stored text only ever reaches the page by textContent. */
(function () {
  function $(id) { return document.getElementById(id); }

  function api(path, method, body) {
    var stop = new AbortController();
    var timer = setTimeout(function () { stop.abort(); }, 5000);
    var init = { method: method || 'GET', signal: stop.signal };
    if (body) { init.headers = { 'Content-Type': 'application/json' }; init.body = JSON.stringify(body); }
    return fetch(path, init).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (response.ok) return data;
        var failure = new Error('API said no');
        failure.code = data.error;
        throw failure;
      });
    }).finally(function () { clearTimeout(timer); });
  }

  /* ---------- shared hit counter: one count per browser session ---------- */
  var pack = $('pack');
  if (pack) {
    /* With no sessionStorage there is no way to tell a reload from a visit, so only read. */
    var claimed = false;
    try {
      if (!sessionStorage.getItem('den.hit')) { sessionStorage.setItem('den.hit', '1'); claimed = true; }
    } catch (e) {}

    var showHits = function (data) {
      if (typeof data.hits !== 'number') throw new Error('No total');
      var odo = $('pack-odo');
      odo.textContent = '';
      String(data.hits).padStart(6, '0').split('').forEach(function (digit, i) {
        var cell = document.createElement('b'), roll = document.createElement('span');
        roll.textContent = digit;
        roll.style.animationDelay = i * .12 + 's';
        cell.appendChild(roll);
        odo.appendChild(cell);
      });
      odo.setAttribute('aria-label', data.hits + ' visits from the whole pack');
      pack.hidden = false;
    };

    api('/api/hit', claimed ? 'POST' : 'GET').catch(function (failure) {
      if (!claimed) throw failure;
      /* The count did not land, so the next page load may try again. The total may still read. */
      try { sessionStorage.removeItem('den.hit'); } catch (e) {}
      return api('/api/hit');
    }).then(showHits).catch(function () { $('pack-down').hidden = false; });
  }

  /* ---------- Foxxo Fetch boards ---------- */
  var boards = $('boards');
  if (!boards) return;

  var form = $('score-form'), input = $('initials'), send = $('score-send');
  var run = null, pending = null;
  var LOCAL_ONLY = 'MY SCOREBOARD IS NAPPING, SO THIS RUN STAYS LOCAL. YOUR HIGH SCORE IS SAFE!';

  function say(text) { $('board-note').textContent = text; }

  function fill(id, rows) {
    var table = $(id);
    table.textContent = '';
    (rows.length ? rows : [null]).forEach(function (row, i) {
      var line = table.insertRow(), who = document.createElement('th');
      who.textContent = row ? (i + 1) + '. ' + row.initials : '--';
      line.appendChild(who);
      line.insertCell().textContent = row ? row.score : 'NO SCORES YET. GO GET ONE!';
    });
  }

  function loadBoards() {
    return api('/api/scores').then(function (data) {
      fill('board-daily', data.daily);
      fill('board-weekly', data.weekly);
      fill('board-all', data.allTime);
      $('daily-date').textContent = data.day;
      boards.hidden = false;
      $('boards-down').hidden = true;
    }).catch(function () {
      boards.hidden = true;
      $('boards-down').hidden = false;
    });
  }

  /* fetch.js calls these. Neither one can hold up the game: the token arrives while you play. */
  window.denBoard = {
    runStart: function (mode, day) {
      form.hidden = true;
      pending = null;
      say('');
      run = api('/api/runs', 'POST', { mode: mode }).then(function (data) {
        /* A different day means the drops played were not the server's, so it stays a friendly. */
        return data.token && (!day || data.day === day) ? data : null;
      }).catch(function () { return null; });
    },
    runOver: function (score) {
      var mine = run;
      if (!score || !mine) return;
      mine.then(function (data) {
        if (mine !== run) return;
        if (!data) { say(LOCAL_ONLY); return; }
        pending = { token: data.token, score: score };
        say(score + ' POINTS! SIGN THE BOARD?');
        form.hidden = false;
      });
    }
  };

  try { input.value = localStorage.getItem('den.initials') || ''; } catch (e) {}
  input.addEventListener('input', function () {
    input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  });

  /* Nothing ever submits for real: the policy has form-action 'none'. */
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!pending || send.disabled) return;
    var initials = input.value;
    if (!/^[A-Z0-9]{3}$/.test(initials)) { say('THREE LETTERS OR NUMBERS, PLEASE!'); return; }
    send.disabled = true;
    api('/api/scores', 'POST', { token: pending.token, initials: initials, score: pending.score }).then(function () {
      try { localStorage.setItem('den.initials', initials); } catch (e) {}
      pending = null;
      form.hidden = true;
      say('YOU ARE ON THE BOARD! NICE FETCHING!');
      return loadBoards();
    }).catch(function (failure) {
      if (failure.code === 'bad_initials') { say('NOT THOSE INITIALS, PAL. TRY THREE OTHERS!'); return; }
      if (failure.code === 'run_closed' || failure.code === 'implausible') {
        pending = null;
        form.hidden = true;
        say('THE BOARD COULD NOT TAKE THAT RUN. YOUR HIGH SCORE HERE IS STILL SAFE!');
        return;
      }
      say('MY SCOREBOARD IS NAPPING. GIVE IT A MOMENT AND TRY AGAIN!');
    }).finally(function () { send.disabled = false; });
  });

  loadBoards();
})();
