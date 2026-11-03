<script lang="ts">
  // The Display settings button and panel, the same choices as the creator site's panel. The head
  // script (src/lib/display.ts) has already applied any saved choice before the first paint; this
  // component reads it back from <html>, and writes each change to <html> and to localStorage.
  import { onMount } from 'svelte';
  import { DISPLAY_STORAGE_KEY } from '../lib/display';

  type Prefs = { theme: string; text: string; spacing: boolean; font: boolean; links: boolean; motion: boolean };
  const DEFAULTS: Prefs = { theme: 'system', text: 'default', spacing: false, font: false, links: false, motion: false };

  let dialog: HTMLDialogElement;
  let prefs = $state<Prefs>({ ...DEFAULTS });

  const themeOptions = [
    ['system', 'Match my device'],
    ['dark', 'Dark'],
    ['light', 'Light'],
    ['contrast', 'High contrast']
  ];
  const textOptions = [
    ['default', 'Default'],
    ['large', 'Large'],
    ['larger', 'Larger']
  ];

  const media = (query: string) => matchMedia(query).matches;
  const resolveTheme = (choice: string) =>
    choice !== 'system' ? choice : media('(prefers-contrast: more)') ? 'contrast' : media('(prefers-color-scheme: light)') ? 'light' : 'dark';

  function apply(next: Prefs) {
    const root = document.documentElement;
    root.dataset.themeChoice = next.theme;
    root.dataset.theme = resolveTheme(next.theme);
    const set = (key: string, value: string | false) => (value ? (root.dataset[key] = value) : delete root.dataset[key]);
    set('text', next.text !== 'default' && next.text);
    set('spacing', next.spacing && 'wide');
    set('font', next.font && 'readable');
    set('links', next.links && 'underline');
    set('motion', next.motion && 'reduce');
    const saved: Record<string, string> = {};
    if (next.theme !== 'system') saved.theme = next.theme;
    if (next.text !== 'default') saved.text = next.text;
    if (next.spacing) saved.spacing = 'wide';
    if (next.font) saved.font = 'readable';
    if (next.links) saved.links = 'underline';
    if (next.motion) saved.motion = 'reduce';
    try {
      if (Object.keys(saved).length) localStorage.setItem(DISPLAY_STORAGE_KEY, JSON.stringify(saved));
      else localStorage.removeItem(DISPLAY_STORAGE_KEY);
    } catch {
      // Storage can be blocked; the choice still applies to this page view.
    }
  }

  const update = (patch: Partial<Prefs>) => {
    prefs = { ...prefs, ...patch };
    apply(prefs);
  };

  onMount(() => {
    const data = document.documentElement.dataset;
    prefs = {
      theme: data.themeChoice || 'system',
      text: data.text || 'default',
      spacing: data.spacing === 'wide',
      font: data.font === 'readable',
      links: data.links === 'underline',
      motion: data.motion === 'reduce'
    };
    // "Match my device" keeps following the device while the page is open.
    const queries = ['(prefers-color-scheme: light)', '(prefers-contrast: more)'].map((q) => matchMedia(q));
    const follow = () => {
      if (prefs.theme === 'system') document.documentElement.dataset.theme = resolveTheme('system');
    };
    queries.forEach((q) => q.addEventListener('change', follow));
    return () => queries.forEach((q) => q.removeEventListener('change', follow));
  });
</script>

<button
  aria-controls="display-settings"
  aria-haspopup="dialog"
  aria-label="Display settings"
  class="display-toggle grid size-11 shrink-0 cursor-pointer place-items-center rounded-xs border border-line bg-raised/60 text-ink transition-colors hover:border-accent"
  onclick={() => dialog.showModal()}
  type="button"
>
  <svg aria-hidden="true" class="size-5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"></circle><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" stroke="none"></path></svg>
</button>

<dialog
  aria-labelledby="display-settings-title"
  bind:this={dialog}
  class="display-settings m-auto w-[min(100%-2rem,32rem)] rounded-xs border border-line bg-surface p-0 text-ink shadow-2xl"
  id="display-settings"
  onclick={(event) => event.target === dialog && dialog.close()}
>
  <form class="grid gap-5 p-6" method="dialog">
    <div class="flex items-center justify-between gap-4">
      <h2 class="text-lg font-bold" id="display-settings-title">Display settings</h2>
      <button aria-label="Close display settings" class="grid size-9 cursor-pointer place-items-center rounded-xs border border-line hover:border-accent" type="submit" value="close">
        <svg aria-hidden="true" class="size-4" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"></path></svg>
      </button>
    </div>

    <fieldset class="grid gap-2">
      <legend class="mb-2 text-xs font-extrabold tracking-widest text-signal uppercase">Theme</legend>
      <div class="grid grid-cols-2 gap-2">
        {#each themeOptions as [value, label] (value)}
          <label class="option">
            <input checked={prefs.theme === value} name="theme" onchange={() => update({ theme: value })} type="radio" {value} />
            <span>{label}</span>
          </label>
        {/each}
      </div>
    </fieldset>

    <fieldset class="grid gap-2">
      <legend class="mb-2 text-xs font-extrabold tracking-widest text-signal uppercase">Text size</legend>
      <div class="grid grid-cols-3 gap-2">
        {#each textOptions as [value, label] (value)}
          <label class="option">
            <input checked={prefs.text === value} name="text" onchange={() => update({ text: value })} type="radio" {value} />
            <span>{label}</span>
          </label>
        {/each}
      </div>
    </fieldset>

    <fieldset class="grid gap-2">
      <legend class="mb-2 text-xs font-extrabold tracking-widest text-signal uppercase">Reading and motion</legend>
      <label class="option">
        <input checked={prefs.spacing} onchange={(e) => update({ spacing: e.currentTarget.checked })} type="checkbox" />
        <span>Wider line, word and letter spacing</span>
      </label>
      <label class="option">
        <input checked={prefs.font} onchange={(e) => update({ font: e.currentTarget.checked })} type="checkbox" />
        <span>Readable font <small class="block text-muted">Atkinson Hyperlegible</small></span>
      </label>
      <label class="option">
        <input checked={prefs.links} onchange={(e) => update({ links: e.currentTarget.checked })} type="checkbox" />
        <span>Underline links and show bold focus outlines</span>
      </label>
      <label class="option">
        <input checked={prefs.motion} onchange={(e) => update({ motion: e.currentTarget.checked })} type="checkbox" />
        <span>Reduce motion <small class="block text-muted">Always on when your device asks for reduced motion</small></span>
      </label>
    </fieldset>

    <div class="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
      <p class="text-sm text-muted">Saved in this browser only.</p>
      <div class="flex gap-2">
        <button class="cursor-pointer rounded-xs border border-line px-4 py-2 text-sm font-semibold hover:border-accent" onclick={() => update({ ...DEFAULTS })} type="button">Reset</button>
        <button class="cursor-pointer rounded-xs bg-accent px-4 py-2 text-sm font-bold text-on-accent" type="submit" value="done">Done</button>
      </div>
    </div>
  </form>
</dialog>

<style>
  .option {
    display: flex;
    align-items: flex-start;
    gap: .65rem;
    padding: .7rem .8rem;
    border: 1px solid var(--line);
    border-radius: .85rem;
    background: color-mix(in oklab, var(--surface-raised) 70%, transparent);
    font-size: .92rem;
    line-height: 1.35;
    cursor: pointer;
  }
  .option:has(input:checked) {
    border-color: var(--accent);
    background: color-mix(in oklab, var(--accent) 14%, var(--surface));
  }
  .option input {
    margin-top: .15rem;
    accent-color: var(--accent);
  }
</style>
