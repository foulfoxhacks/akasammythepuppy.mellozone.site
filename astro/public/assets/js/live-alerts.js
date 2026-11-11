// The live page's script. It loads the Twitch player and chat when asked (first), and turns go-live
// alerts on or off for this device (second).

// The Twitch player and chat. The link opens Twitch without JavaScript; with it, the frames are
// created on the click, so twitch.tv is contacted only then. Twitch's embeds must be told the
// address of the page they sit in, and the chat follows the page's light or dark theme.
(() => {
  const root = document.querySelector('[data-live-watch]');
  const load = root?.querySelector('[data-live-watch-load]');
  if (!load) return;
  const channel = root.dataset.channel;
  const text = (name) => root.querySelector(`[data-live-watch-text="${name}"]`)?.textContent.trim() ?? '';
  const frame = (src, title) => {
    const element = document.createElement('iframe');
    element.src = src;
    element.title = title;
    element.allow = 'autoplay; fullscreen; picture-in-picture';
    element.allowFullscreen = true;
    return element;
  };
  load.addEventListener('click', (event) => {
    event.preventDefault();
    const parent = encodeURIComponent(location.hostname);
    const dark = document.documentElement.dataset.theme !== 'light';
    const player = frame(`https://player.twitch.tv/?channel=${channel}&parent=${parent}&autoplay=true`, text('player'));
    const chat = frame(`https://www.twitch.tv/embed/${channel}/chat?parent=${parent}${dark ? '&darkpopout' : ''}`, text('chat'));
    root.querySelector('[data-live-watch-player]').replaceChildren(player);
    const holder = root.querySelector('[data-live-watch-chat]');
    holder.replaceChildren(chat);
    holder.hidden = false;
    root.querySelector('[data-live-watch-stage]').setAttribute('data-loaded', '');
    player.focus();
  });
})();

// Go-live alerts on /live/: turn browser notifications on or off for this device.
//
// Nothing happens until the button is pressed: the service worker is only registered, and
// permission only asked for, when someone turns alerts on. The words shown come from hidden text in
// the page, so they appear in the page's language.
(() => {
  const root = document.querySelector('[data-live-alerts]');
  if (!root) return;
  const button = root.querySelector('[data-alerts-toggle]');
  const label = root.querySelector('[data-alerts-label]');
  const status = root.querySelector('[data-alerts-status]');
  const text = (name) => root.querySelector(`[data-alerts-text="${name}"]`)?.textContent.trim() ?? '';
  const say = (name) => { status.textContent = text(name); };
  const SCOPE = '/';
  const WORKER = '/alerts-sw.js';

  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    button.style.display = 'none';
    say('unsupported');
    return;
  }

  const keyBytes = (value) => {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4)), (char) => char.charCodeAt(0));
  };
  const existing = async () => {
    const registration = await navigator.serviceWorker.getRegistration(SCOPE);
    return registration ? registration.pushManager.getSubscription() : null;
  };
  const show = (on) => {
    button.setAttribute('aria-pressed', String(on));
    label.textContent = text(on ? 'turn-off' : 'turn-on');
  };
  const tell = async (method, subscription) => {
    const response = await fetch('/api/alerts', {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint })
    });
    if (!response.ok) throw new Error(`alerts ${response.status}`);
  };

  async function turnOn() {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      say(permission === 'denied' ? 'denied' : 'off');
      return false;
    }
    const keyResponse = await fetch('/api/alerts/key');
    if (!keyResponse.ok) throw new Error('alerts key');
    const { publicKey } = await keyResponse.json();
    const registration = await navigator.serviceWorker.register(WORKER, { scope: SCOPE });
    await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
    try {
      await tell('POST', subscription);
    } catch (error) {
      await subscription.unsubscribe().catch(() => {});
      throw error;
    }
    say('on');
    return true;
  }

  async function turnOff(subscription) {
    await tell('DELETE', subscription).catch(() => {});
    await subscription.unsubscribe();
    say('turned-off');
    return false;
  }

  button.addEventListener('click', async () => {
    button.disabled = true;
    say('working');
    try {
      const subscription = await existing();
      show(subscription ? await turnOff(subscription) : await turnOn());
    } catch {
      say('failed');
      show(Boolean(await existing().catch(() => null)));
    } finally {
      button.disabled = Notification.permission === 'denied';
    }
  });

  (async () => {
    const subscription = await existing().catch(() => null);
    show(Boolean(subscription));
    if (Notification.permission === 'denied' && !subscription) {
      say('denied');
      return;
    }
    say(subscription ? 'on' : 'off');
    button.disabled = false;
  })();
})();
