<script lang="ts">
  // Sammy's live Discord presence, in a bento tile. The protocol and wording come from the creator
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
  const DOT: Record<string, string> = { online: 'bg-emerald-400', idle: 'bg-signal', dnd: 'bg-rose-500', offline: 'bg-muted/50' };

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

<div class="flex items-center gap-4">
  <div class="relative shrink-0">
    <img alt="Sammy's Discord profile image" class="size-16 rounded-xs border border-line object-cover" height="64" src={view.avatar} width="64" />
    <span aria-hidden="true" class={['absolute -right-1 -bottom-1 size-4 rounded-full border-2 border-surface', DOT[view.status] ?? 'bg-muted/40']}></span>
  </div>
  <div class="min-w-0">
    <p class="flex flex-wrap items-center gap-2 font-bold">
      {view.name}
      <span class="chip">{view.statusLabel}</span>
    </p>
    {#if view.devices}<p class="mt-1 text-xs text-muted">{view.devices}</p>{/if}
  </div>
</div>
<p aria-live="polite" class="mt-4 text-sm text-muted">{view.activity}</p>
