/* The two live side boxes: Discord presence through Lanyard, and recent plays from the Spotify
   poller at foulfoxhacks.dev (dev/worker/src/spotify.js). These are the only connections the site
   makes, and site/_headers allows nothing else. The Discord wording follows
   astro/src/lib/lanyard-presence.js. If either source is down, its box falls back to a plain link. */
(function () {
  var DISCORD_ID = '1200276108474601534';
  var LANYARD_REST = 'https://api.lanyard.rest/v1/users/' + DISCORD_ID;
  var LANYARD_SOCKET = 'wss://api.lanyard.rest/socket';
  var SPOTIFY_RECENT = 'https://foulfoxhacks.dev/api/spotify/recent';
  var SPOTIFY_PROFILE = 'https://open.spotify.com/user/2z4kruowiuhpf3w0vvhmhdpoz';
  var SPOTIFY_REFRESH_MS = 120000;

  var $ = function (id) { return document.getElementById(id); };
  function layout() { document.dispatchEvent(new Event('den:layout')); }

  /* ---------- Discord ---------- */
  var STATUS = { online: 'Online', idle: 'Idle', dnd: 'Do not disturb', offline: 'Offline' };
  var VERBS = ['Playing', 'Streaming', 'Listening to', 'Watching', 'Custom', 'Competing in'];
  var CUSTOM_STATUS = 4;
  var seen = false, attempt = 0, beat = null;

  function activity(p) {
    if (p.spotify) return 'Listening to ' + p.spotify.song + ' by ' + p.spotify.artist;
    var a = (p.activities || []).filter(function (x) { return x.type !== CUSTOM_STATUS; })[0];
    if (!a) return 'No shared activity right now.';
    return (VERBS[a.type] || 'Active in') + ' ' + [a.name, a.details, a.state].filter(Boolean).join(' · ');
  }
  function devices(p) {
    var on = [
      p.active_on_discord_web && 'web',
      p.active_on_discord_desktop && 'desktop',
      p.active_on_discord_mobile && 'mobile',
      p.active_on_discord_embedded && 'embedded',
      p.active_on_discord_vr && 'VR'
    ].filter(Boolean);
    return on.length ? 'Active on ' + on.join(', ') : '';
  }
  function showPresence(p) {
    seen = true;
    var user = p.discord_user || {};
    var status = Object.prototype.hasOwnProperty.call(STATUS, p.discord_status) ? p.discord_status : 'offline';
    var avatar = $('dc-avatar');
    if (user.id && user.avatar) {
      delete avatar.dataset.gif; // a real photo now: the WIGGLE switch must not restore the placeholder
      avatar.src = 'https://cdn.discordapp.com/avatars/' + user.id + '/' + user.avatar + '.png?size=128';
    }
    $('dc-name').textContent = user.global_name || user.username || 'Sammy';
    $('dc-status').textContent = STATUS[status];
    $('dc-status').dataset.status = status;
    $('dc-activity').textContent = activity(p);
    $('dc-devices').textContent = devices(p);
    layout();
  }
  function presenceDown() {
    if (seen) return; // keep the last known card through a dropped connection
    $('dc-status').textContent = 'Unavailable';
    $('dc-status').dataset.status = 'offline';
    $('dc-activity').textContent = 'Live Discord status is taking a nap.';
    layout();
  }
  // Doubles from 1s to a 60s ceiling, with jitter so every open tab does not return at once.
  function backoff(n) {
    return Math.round(Math.min(60000, 1000 * Math.pow(2, n)) * (1 + Math.random() * 0.25));
  }
  function connect() {
    var socket = new WebSocket(LANYARD_SOCKET);
    socket.onmessage = function (event) {
      var message;
      try { message = JSON.parse(event.data); } catch (e) { return; }
      if (!message) return;
      if (message.op === 1) {
        socket.send(JSON.stringify({ op: 2, d: { subscribe_to_id: DISCORD_ID } }));
        clearInterval(beat);
        beat = setInterval(function () {
          if (socket.readyState === 1) socket.send('{"op":3}');
        }, Number(message.d && message.d.heartbeat_interval) || 30000);
      } else if (message.op === 0 && (message.t === 'INIT_STATE' || message.t === 'PRESENCE_UPDATE') && message.d && 'discord_status' in message.d) {
        attempt = 0;
        showPresence(message.d);
      }
    };
    socket.onclose = function () {
      clearInterval(beat);
      presenceDown();
      setTimeout(connect, backoff(attempt++));
    };
  }
  fetch(LANYARD_REST)
    .then(function (r) { return r.json(); })
    .then(function (body) { if (body && body.success && body.data) showPresence(body.data); })
    .catch(presenceDown);
  connect();

  /* ---------- Spotify ---------- */
  var loaded = false;

  function art(url) { return /^https:\/\/i\.scdn\.co\//.test(url || '') ? url : ''; }
  function link(url) { return /^https:\/\/open\.spotify\.com\//.test(url || '') ? url : SPOTIFY_PROFILE; }
  function ago(iso) {
    var minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (!(minutes >= 0)) return '';
    if (minutes < 60) return minutes + 'm ago';
    if (minutes < 1440) return Math.round(minutes / 60) + 'h ago';
    return Math.round(minutes / 1440) + 'd ago';
  }
  function row(track) {
    var li = document.createElement('li');
    var a = document.createElement('a');
    a.href = link(track.url); a.target = '_blank'; a.rel = 'noopener';
    var cover = art(track.image);
    if (cover) {
      var img = new Image(28, 28);
      img.src = cover; img.loading = 'lazy'; img.alt = (track.album || track.title) + ' cover';
      a.appendChild(img);
    }
    var text = document.createElement('span');
    var title = document.createElement('b');
    title.textContent = track.title;
    var by = document.createElement('i');
    by.textContent = track.artists + (track.playedAt ? ' · ' + ago(track.playedAt) : '');
    text.appendChild(title); text.appendChild(by);
    a.appendChild(text);
    li.appendChild(a);
    return li;
  }
  function showPlays(answer) {
    var tracks = (answer && answer.tracks) || [];
    var live = answer && answer.nowPlaying;
    var top = live || tracks[0];
    if (!top) throw new Error('empty');
    loaded = true;
    $('sp-label').textContent = live ? 'NOW PLAYING' : 'LAST PLAYED';
    $('sp-label').classList.toggle('blink', Boolean(live));
    $('sp-now').href = link(top.url);
    $('sp-title').textContent = top.title;
    $('sp-artist').textContent = top.artists;
    var cover = art(top.image);
    if (cover) {
      $('sp-art').src = cover;
      $('sp-art').alt = (top.album || top.title) + ' cover';
      $('sp-art').hidden = false;
    }
    var list = $('sp-list');
    list.textContent = '';
    (live ? tracks : tracks.slice(1)).forEach(function (t) { list.appendChild(row(t)); });
    layout();
  }
  function playsDown() {
    if (loaded) return;
    $('sp-label').textContent = 'SPOTIFY';
    $('sp-title').textContent = 'Peek at my profile';
    $('sp-artist').textContent = '';
    layout();
  }
  function loadPlays() {
    // no-cache: the endpoint's browser cache lifetime is far longer than this refresh.
    fetch(SPOTIFY_RECENT, { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('status'); return r.json(); })
      .then(showPlays)
      .catch(playsDown);
  }
  loadPlays();
  setInterval(function () { if (!document.hidden) loadPlays(); }, SPOTIFY_REFRESH_MS);
})();
