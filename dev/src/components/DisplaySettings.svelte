<script lang="ts">
  // The Display settings link and panel, the same choices as the creator site's panel. The head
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
    ['light', 'Paper'],
    ['dark', 'Night edition'],
    ['contrast', 'High contrast']
  ];
  const textOptions = [
    ['default', 'Default'],
    ['large', 'Large'],
    ['larger', 'Larger']
  ];

  const media = (query: string) => matchMedia(query).matches;
  const resolveTheme = (choice: string) =>
    choice !== 'system' ? choice : media('(prefers-contrast: more)') ? 'contrast' : media('(prefers-color-scheme: dark)') ? 'dark' : 'light';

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
    const queries = ['(prefers-color-scheme: dark)', '(prefers-contrast: more)'].map((q) => matchMedia(q));
    const follow = () => {
      if (prefs.theme === 'system') document.documentElement.dataset.theme = resolveTheme('system');
    };
    queries.forEach((q) => q.addEventListener('change', follow));
    return () => queries.forEach((q) => q.removeEventListener('change', follow));
  });
</script>

<button aria-controls="display-settings" aria-haspopup="dialog" class="display-toggle" onclick={() => dialog.showModal()} type="button">Display</button>

<dialog aria-labelledby="display-settings-title" bind:this={dialog} class="display-settings" id="display-settings" onclick={(event) => event.target === dialog && dialog.close()}>
  <form class="ds-form" method="dialog">
    <div class="ds-head">
      <h2 id="display-settings-title">Display settings</h2>
      <button type="submit" value="close">Close</button>
    </div>
    <fieldset>
      <legend>Printing</legend>
      {#each themeOptions as [value, label] (value)}
        <label><input checked={prefs.theme === value} name="theme" onchange={() => update({ theme: value })} type="radio" {value} /><span>{label}</span></label>
      {/each}
    </fieldset>
    <fieldset>
      <legend>Text size</legend>
      {#each textOptions as [value, label] (value)}
        <label><input checked={prefs.text === value} name="text" onchange={() => update({ text: value })} type="radio" {value} /><span>{label}</span></label>
      {/each}
    </fieldset>
    <fieldset>
      <legend>Reading and motion</legend>
      <label><input checked={prefs.spacing} onchange={(e) => update({ spacing: e.currentTarget.checked })} type="checkbox" /><span>Wider line, word and letter spacing</span></label>
      <label><input checked={prefs.font} onchange={(e) => update({ font: e.currentTarget.checked })} type="checkbox" /><span>Readable font <small>Atkinson Hyperlegible</small></span></label>
      <label><input checked={prefs.links} onchange={(e) => update({ links: e.currentTarget.checked })} type="checkbox" /><span>Underline links and show bold focus outlines</span></label>
      <label><input checked={prefs.motion} onchange={(e) => update({ motion: e.currentTarget.checked })} type="checkbox" /><span>Reduce motion <small>Always on when your device asks for reduced motion</small></span></label>
    </fieldset>
    <div class="ds-foot">
      <span>Saved in this browser only.</span>
      <span><button onclick={() => update({ ...DEFAULTS })} type="button">Reset</button><button type="submit" value="done">Done</button></span>
    </div>
  </form>
</dialog>
