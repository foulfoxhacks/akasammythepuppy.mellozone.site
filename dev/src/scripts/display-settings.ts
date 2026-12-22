// The display settings dialog (src/components/DisplaySettings.astro). Each change applies at once
// and is saved; the head script (src/lib/display.ts) re-applies it before the next page paints.

import { DISPLAY_STORAGE_KEY } from '../lib/display';

type Preferences = Record<string, string>;

const read = (): Preferences => {
  try {
    return JSON.parse(localStorage.getItem(DISPLAY_STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

const write = (preferences: Preferences) => {
  try {
    localStorage.setItem(DISPLAY_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Storage can be blocked; the choice still applies to this page.
  }
};

const devicePrefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Puts the preferences on <html>, as the head script does. */
function apply(preferences: Preferences) {
  const root = document.documentElement;
  const choice = ['dark', 'light', 'contrast', 'system'].includes(preferences.theme) ? preferences.theme : 'dark';
  const contrast = matchMedia('(prefers-contrast: more)').matches;
  root.dataset.themeChoice = choice;
  root.dataset.theme = contrast && choice !== 'light' ? 'contrast' : choice === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : choice;
  for (const key of ['text', 'spacing', 'font', 'links']) {
    if (preferences[key] && preferences[key] !== 'default') root.dataset[key] = preferences[key];
    else delete root.dataset[key];
  }
  if (preferences.motion === 'reduce' || devicePrefersReducedMotion()) root.dataset.motion = 'reduce';
  else delete root.dataset.motion;
  document.dispatchEvent(new CustomEvent('ffh:display', { detail: preferences }));
}

export function setupDisplaySettings() {
  const opener = document.querySelector<HTMLButtonElement>('[data-display-open]');
  const dialog = document.querySelector<HTMLDialogElement>('[data-display-dialog]');
  const form = document.querySelector<HTMLFormElement>('[data-display-form]');
  if (!opener || !dialog || !form || typeof dialog.showModal !== 'function') {
    opener?.setAttribute('hidden', '');
    return;
  }

  const fill = () => {
    const preferences = read();
    for (const radio of form.querySelectorAll<HTMLInputElement>('input[type="radio"]')) {
      const fallback = radio.name === 'theme' ? 'dark' : 'default';
      radio.checked = (preferences[radio.name] ?? fallback) === radio.value;
    }
    for (const box of form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
      box.checked = preferences[box.name] === box.value || (box.name === 'motion' && devicePrefersReducedMotion());
      if (box.name === 'motion') box.disabled = devicePrefersReducedMotion();
    }
  };

  opener.addEventListener('click', () => {
    fill();
    dialog.showModal();
  });

  form.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement;
    const preferences = read();
    if (input.type === 'checkbox') {
      if (input.checked) preferences[input.name] = input.value;
      else delete preferences[input.name];
    } else {
      preferences[input.name] = input.value;
    }
    write(preferences);
    apply(preferences);
  });

  form.querySelector('[data-display-reset]')?.addEventListener('click', () => {
    write({});
    apply({});
    fill();
  });

  // A click on the backdrop closes the dialog, like Escape.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}
