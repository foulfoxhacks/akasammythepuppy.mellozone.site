// Sammy's live Discord presence, in the home page's contact section. The protocol and wording come
// from the creator site's astro/src/lib/lanyard-presence.js, unchanged; this module only owns the
// socket and the two lines of text. The socket closes while the tab is hidden (an open socket also
// keeps the page out of the back/forward cache) and reopens on return.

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

type View = { name: string; statusLabel: string; activity: string; status?: string };

export function setupPresence() {
  const root = document.querySelector<HTMLElement>('[data-presence]');
  if (!root) return;
  const status = root.querySelector<HTMLElement>('[data-presence-status]')!;
  const activity = root.querySelector<HTMLElement>('[data-presence-activity]')!;

  let received = false;
  const render = (view: View) => {
    status.textContent = `${view.name}, ${view.statusLabel.toLowerCase()}.`;
    activity.textContent = view.activity;
    root.dataset.status = view.status ?? '';
  };
  const show = (presence: unknown) => {
    received = true;
    render(presenceView(presence) as View);
  };
  render(localView(INITIAL_VIEW) as View);

  const loadRest = async () => {
    try {
      const response = await fetch(LANYARD_REST_URL);
      const presence = response.ok ? readRestPayload(await response.json()) : null;
      if (presence) show(presence);
      else if (!received) render(localView(UNAVAILABLE_VIEW) as View);
    } catch {
      if (!received) render(localView(UNAVAILABLE_VIEW) as View);
    }
  };

  if (!('WebSocket' in window)) {
    loadRest();
    return;
  }

  let socket: WebSocket | null = null;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let attempts = 0;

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
        heartbeat = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(HEARTBEAT_FRAME), frame.heartbeatInterval);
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

  // Connect only once the section is near the viewport.
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    connect();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') return disconnect();
      attempts = 0;
      connect();
    });
    window.addEventListener('pagehide', disconnect);
    window.addEventListener('pageshow', (event) => event.persisted && connect());
  }, { rootMargin: '300px' });
  observer.observe(root);
}
