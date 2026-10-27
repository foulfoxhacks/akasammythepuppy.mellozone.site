<script>
  // The live Discord presence card on the home page. It renders the same markup the static page
  // always had, then holds one Lanyard WebSocket open so status, activity and Spotify changes
  // arrive as Discord reports them instead of on a 60-second poll.
  //
  // The page owns the surrounding .presence-line box (see home.html); this component fills it.
  import { onMount } from 'svelte';
  import {
    HEARTBEAT_FRAME,
    INITIAL_VIEW,
    LANYARD_REST_URL,
    LANYARD_SOCKET_URL,
    UNAVAILABLE_VIEW,
    initializeFrame,
    localView,
    presenceView,
    readFrame,
    readRestPayload,
    reconnectDelay
  } from '../lib/lanyard-presence.js';
  import { say } from '../lib/client-strings.js';

  const REST_POLL_MS = 60000;

  let view = $state(localView(INITIAL_VIEW, say));

  onMount(() => {
    let socket = null;
    let heartbeat = 0;
    let retry = 0;
    let attempts = 0;
    let received = false;

    const show = (presence) => {
      received = true;
      view = presenceView(presence, say);
    };

    const loadRest = async () => {
      try {
        const response = await fetch(LANYARD_REST_URL);
        const presence = response.ok ? readRestPayload(await response.json()) : null;
        if (presence) show(presence);
        else if (!received) view = localView(UNAVAILABLE_VIEW, say);
      } catch {
        if (!received) view = localView(UNAVAILABLE_VIEW, say);
      }
    };

    if (!('WebSocket' in window)) {
      loadRest();
      const poll = setInterval(loadRest, REST_POLL_MS);
      return () => clearInterval(poll);
    }

    const clearTimers = () => {
      clearInterval(heartbeat);
      clearTimeout(retry);
      heartbeat = 0;
      retry = 0;
    };

    const connect = () => {
      if (socket) return;
      const ws = new WebSocket(LANYARD_SOCKET_URL);
      socket = ws;
      ws.addEventListener('message', (event) => {
        const frame = readFrame(event.data);
        if (frame?.type === 'hello') {
          ws.send(initializeFrame());
          clearInterval(heartbeat);
          heartbeat = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) ws.send(HEARTBEAT_FRAME);
          }, frame.heartbeatInterval);
        } else if (frame?.type === 'presence') {
          attempts = 0;
          show(frame.presence);
        }
      });
      // 'error' is always followed by 'close', so close is the single place to recover.
      ws.addEventListener('close', () => {
        if (socket !== ws) return; // closed on purpose by disconnect(), or already replaced
        socket = null;
        clearTimers();
        if (!received) loadRest();
        retry = setTimeout(connect, reconnectDelay(attempts++));
      });
    };

    const disconnect = () => {
      clearTimers();
      const ws = socket;
      socket = null;
      ws?.close(1000);
    };

    // A hidden tab needs no live updates, and an open socket keeps the page out of the
    // back/forward cache, so the socket closes while hidden and reopens on return. Reopening
    // sends a fresh INIT_STATE, so nothing missed while away stays stale.
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') return disconnect();
      attempts = 0;
      connect();
    };
    const onPageShow = (event) => {
      if (event.persisted) connect();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', disconnect);
    window.addEventListener('pageshow', onPageShow);
    connect();

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', disconnect);
      window.removeEventListener('pageshow', onPageShow);
      disconnect();
    };
  });
</script>

<img alt="Sammy The Femboy Puppy Discord profile image" data-lanyard-avatar="" height="96" src={view.avatar} width="96" />
<div>
  <div class="presence-name"><strong data-lanyard-name="">{view.name}</strong><span class={['status-pill', view.status]} data-lanyard-status="">{view.statusLabel}</span></div>
  <p data-lanyard-activity="">{view.activity}</p>
  <small data-lanyard-devices="">{view.devices}</small>
</div>
