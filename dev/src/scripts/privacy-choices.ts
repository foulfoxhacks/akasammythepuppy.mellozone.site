// The visitor's privacy choice. foulfoxhacks.dev sets no cookies and loads no analytics; the only
// connections to other companies are the "live extras": the Discord status on the home page (from
// Lanyard, api.lanyard.rest) and the album covers in the Spotify strip (from Spotify's image
// server, i.scdn.co). They stay off until the visitor allows them, and always stay off when the
// browser sends a Global Privacy Control signal. The choice is kept in this browser's local storage
// under one key, and nowhere else.

export const PRIVACY_STORAGE_KEY = 'foulfoxhacks:privacy';
export const PRIVACY_EVENT = 'foulfoxhacks:privacy-choice';

type Choice = 'on' | 'off';

declare global {
  interface Navigator {
    globalPrivacyControl?: boolean;
  }
}

/** True when the browser sends Global Privacy Control. */
export const sendsGpc = () => navigator.globalPrivacyControl === true;

export function storedChoice(): Choice | null {
  try {
    const value = localStorage.getItem(PRIVACY_STORAGE_KEY);
    return value === 'on' || value === 'off' ? value : null;
  } catch {
    return null;
  }
}

/** Whether the live extras may connect to Lanyard and Spotify's image server. */
export const liveExtrasAllowed = () => !sendsGpc() && storedChoice() === 'on';

export function saveChoice(choice: Choice) {
  try {
    localStorage.setItem(PRIVACY_STORAGE_KEY, choice);
  } catch {
    // Storage is blocked: the choice holds for this page only.
  }
  window.dispatchEvent(new CustomEvent(PRIVACY_EVENT, { detail: choice }));
}

/** Runs `start` once the live extras are allowed: now, or when the visitor allows them. */
export function whenLiveExtrasAllowed(start: () => void) {
  if (liveExtrasAllowed()) {
    start();
    return;
  }
  const listener = () => {
    if (!liveExtrasAllowed()) return;
    window.removeEventListener(PRIVACY_EVENT, listener);
    start();
  };
  window.addEventListener(PRIVACY_EVENT, listener);
}

/** The banner and the "Privacy choices" buttons. */
export function setupPrivacyChoices() {
  const banner = document.querySelector<HTMLElement>('[data-privacy-banner]');
  if (!banner) return;
  const gpcNote = banner.querySelector<HTMLElement>('[data-privacy-gpc]');
  const actions = banner.querySelector<HTMLElement>('[data-privacy-actions]');
  const state = banner.querySelector<HTMLElement>('[data-privacy-state]');

  const describe = () => {
    if (!state) return;
    state.textContent = sendsGpc()
      ? 'Live extras are off: your browser sends Global Privacy Control.'
      : storedChoice() === 'on'
        ? 'Live extras are on.'
        : 'Live extras are off.';
  };

  const open = (focus: boolean) => {
    if (gpcNote) gpcNote.hidden = !sendsGpc();
    if (actions) actions.hidden = sendsGpc();
    describe();
    banner.hidden = false;
    if (focus) banner.querySelector<HTMLElement>('button, a')?.focus();
  };
  const close = () => {
    banner.hidden = true;
  };

  banner.querySelectorAll<HTMLButtonElement>('[data-privacy-choose]').forEach((button) => {
    button.addEventListener('click', () => {
      saveChoice(button.dataset.privacyChoose === 'on' ? 'on' : 'off');
      describe();
      close();
    });
  });
  banner.querySelector('[data-privacy-close]')?.addEventListener('click', close);
  banner.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-privacy-open]').forEach((button) => {
    button.hidden = false;
    button.addEventListener('click', () => open(true));
  });

  // Ask once. A browser that sends GPC is never asked: its answer is already no.
  if (!sendsGpc() && storedChoice() === null) open(false);
}
