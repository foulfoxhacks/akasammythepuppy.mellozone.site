<script lang="ts">
  // Sammy's live Discord presence, in a margin note. The protocol and wording come from the creator
  // site's src/lib/lanyard-presence.js, unchanged; this component only owns the socket and the
  // markup, the same split as astro/src/components/LanyardPresence.svelte.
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
  } from '../../../astro/src/lib/lanyard-presence.js';

  const REST_POLL_MS = 60000;

  let view = $state(localView(INITIAL_VIEW));

  onMount(() => {
    let socket: WebSocket | null = null;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let received = false;

    const show = (presence: unknown) => {
      received = true;
      view = presenceView(presence);
    };

    const loadRest = async () => {
      try {
        const response = await fetch(LANYARD_REST_URL);
        const presence = response.ok ? readRestPayload(await response.json()) : null;
        if (presence) show(presence);
        else if (!received) view = localView(UNAVAILABLE_VIEW);
      } catch {
        if (!received) view = localView(UNAVAILABLE_VIEW);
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
        if (socket !== ws) return;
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
    // back/forward cache, so the socket closes while hidden and reopens on return.
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') return disconnect();
      attempts = 0;
      connect();
    };
    const onPageShow = (event: PageTransitionEvent) => {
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

<p><b>{view.name}</b>, {view.statusLabel.toLowerCase()}.</p>
<p aria-live="polite">{view.activity}</p>
