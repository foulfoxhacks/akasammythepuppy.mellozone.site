<script lang="ts">
  // Recently played on Spotify, as a calm ticker under the navigation: the creator site's Keep
  // Android Open ticker, carrying Sammy's last plays instead. Data comes from the Worker at
  // /api/spotify/recent (worker/src/spotify.js). It scrolls at one slow, even speed, pauses on
  // hover, focus or the pause button, closes for 30 days, and holds still for reduced motion.
  // Its height is part of the header from the first paint, so nothing moves when tracks arrive.
  import { onMount, tick } from 'svelte';
  import { TICKER_STORAGE_KEY } from '../lib/display';

  let { profileUrl }: { profileUrl: string } = $props();

  type Track = { title: string; artists: string; album: string; image: string; url: string; playedAt?: string };
  type Answer = { configured: boolean; nowPlaying: Track | null; tracks: Track[] };

  const PIXELS_PER_SECOND = 32;
  const REFRESH_MS = 120000;

  let state = $state<'loading' | 'ready' | 'unavailable'>('loading');
  let nowPlaying = $state<Track | null>(null);
  let tracks = $state<Track[]>([]);
  let paused = $state(false);
  let moving = $state(false);
  let now = $state(Date.now());
  let viewport: HTMLDivElement;
  let track: HTMLParagraphElement;

  const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' });
  function ago(iso?: string) {
    if (!iso) return '';
    const minutes = Math.round((Date.parse(iso) - now) / 60000);
    if (minutes > -60) return relative.format(minutes, 'minute');
    if (minutes > -1440) return relative.format(Math.round(minutes / 60), 'hour');
    return relative.format(Math.round(minutes / 1440), 'day');
  }

  const reducedMotion = () =>
    document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The track holds two copies of the items, so translating it by half loops seamlessly.
  async function measure() {
    await tick();
    const copy = track?.querySelector<HTMLElement>('.spotify-ticker-copy');
    if (!copy || !viewport) return;
    // One copy, measured directly: while still, the second copy is display:none, so half the
    // track's width would undercount and the ticker would never start.
    const width = copy.getBoundingClientRect().width;
    moving = !reducedMotion() && width > viewport.clientWidth;
    track.style.setProperty('--ticker-duration', `${Math.max(20, width / PIXELS_PER_SECOND)}s`);
  }

  async function load() {
    try {
      const response = await fetch('/api/spotify/recent', { headers: { Accept: 'application/json' } });
      const answer: Answer = await response.json();
      if (!response.ok || (!answer.tracks.length && !answer.nowPlaying)) throw new Error('empty');
      nowPlaying = answer.nowPlaying;
      tracks = answer.tracks;
      state = 'ready';
      now = Date.now();
      measure();
    } catch {
      if (state === 'loading') state = 'unavailable';
    }
  }

  function close() {
    try {
      localStorage.setItem(TICKER_STORAGE_KEY, String(Date.now()));
    } catch {
      // Storage can be blocked; it still closes for this page view.
    }
    document.documentElement.dataset.ticker = 'hidden';
  }

  onMount(() => {
    if (document.documentElement.dataset.ticker === 'hidden') return;
    load();
    const refresh = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS);
    const clock = setInterval(() => (now = Date.now()), 60000);
    const onResize = () => measure();
    window.addEventListener('resize', onResize);
    return () => {
      clearInterval(refresh);
      clearInterval(clock);
      window.removeEventListener('resize', onResize);
    };
  });

  const items = $derived([...(nowPlaying ? [{ ...nowPlaying, live: true }] : []), ...tracks.map((t) => ({ ...t, live: false }))]);
</script>

<div class="spotify-ticker" data-moving={moving || undefined} data-paused={paused || undefined}>
  <p class="spotify-ticker-label">
    <svg aria-hidden="true" class="size-3.5 shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.52 17.34c-.24.36-.66.48-1.02.24-2.82-1.74-6.36-2.1-10.56-1.14-.42.12-.78-.18-.9-.54-.12-.42.18-.78.54-.9 4.56-1.02 8.52-.6 11.64 1.32.42.18.48.66.3 1.02zm1.44-3.3c-.3.42-.84.6-1.26.3-3.24-1.98-8.16-2.58-11.94-1.38-.48.12-1.02-.12-1.14-.6-.12-.48.12-1.02.6-1.14C9.6 9.9 15 10.56 18.72 12.84c.36.18.54.78.24 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.3c-.6.18-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.54.3.72 1.02.42 1.56-.3.42-1.02.6-1.56.3z"></path></svg>
    <span class="hidden sm:inline">Recently played</span>
  </p>
  <div bind:this={viewport} class="spotify-ticker-viewport">
    {#if state === 'ready'}
      <p bind:this={track} class="spotify-ticker-track">
        {#each [0, 1] as copy (copy)}
          <span aria-hidden={copy === 1 || undefined} class="spotify-ticker-copy" inert={copy === 1 || undefined}>
            {#each items as item, index (item.url + index)}
              <a class="spotify-ticker-item" href={item.url} rel="noopener" target="_blank">
                {#if item.image}<img alt="" height="20" loading="lazy" src={item.image} width="20" />{/if}
                {#if item.live}<strong class="spotify-ticker-live">Now playing</strong>{/if}
                <span class="font-semibold text-ink">{item.title}</span>
                <span>{item.artists}</span>
                {#if !item.live && item.playedAt}<time datetime={item.playedAt}>{ago(item.playedAt)}</time>{/if}
              </a>
            {/each}
          </span>
        {/each}
      </p>
    {:else}
      <p class="spotify-ticker-still">
        {#if state === 'loading'}
          <span class="text-muted">Loading recently played…</span>
        {:else}
          <a class="spotify-ticker-item" href={profileUrl} rel="noopener" target="_blank">Spotify profile ↗</a>
        {/if}
      </p>
    {/if}
  </div>
  {#if moving}
    <button aria-label={paused ? 'Play the scrolling text' : 'Pause the scrolling text'} aria-pressed={paused} class="spotify-ticker-button" onclick={() => (paused = !paused)} type="button">
      {#if paused}
        <svg aria-hidden="true" class="size-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"></path></svg>
      {:else}
        <svg aria-hidden="true" class="size-3.5" fill="currentColor" viewBox="0 0 24 24"><rect height="14" rx="1" width="4" x="6" y="5"></rect><rect height="14" rx="1" width="4" x="14" y="5"></rect></svg>
      {/if}
    </button>
  {/if}
  <button aria-label="Hide recently played" class="spotify-ticker-button" onclick={close} type="button">
    <svg aria-hidden="true" class="size-3.5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.2" viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"></path></svg>
  </button>
</div>
