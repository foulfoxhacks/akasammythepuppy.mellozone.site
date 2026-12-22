// Fills the "Recently played" strip from /api/spotify/recent once it is in view, and refreshes it
// every two minutes while the tab is visible. On any failure the strip stays hidden and the Spotify
// profile link that is already in the HTML stays. With tracks, a second copy of the list (hidden
// from assistive technology and the tab order) follows the first, so the strip can loop.

import { PRIVACY_EVENT, liveExtrasAllowed } from './privacy-choices';

type Track = { title: string; artists: string; album: string; image: string; url: string; playedAt?: string };
type Answer = { configured: boolean; nowPlaying: Track | null; tracks: Track[] };

const REFRESH_MS = 120_000;
const SHOWN = 20;
/** Seconds the reel takes to pass one track, so a longer list scrolls at the same speed. */
const SECONDS_PER_TRACK = 4;

const relative = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto', style: 'short' });
function ago(iso?: string) {
  if (!iso) return '';
  const minutes = Math.round((Date.parse(iso) - Date.now()) / 60000);
  if (minutes > -60) return relative.format(minutes, 'minute');
  if (minutes > -1440) return relative.format(Math.round(minutes / 60), 'hour');
  return relative.format(Math.round(minutes / 1440), 'day');
}

function item(track: Track, live: boolean) {
  const li = document.createElement('li');
  const link = document.createElement('a');
  link.href = track.url;
  link.rel = 'noopener';
  // Album covers come from Spotify's image server, so they wait for the visitor's privacy choice.
  if (track.image && liveExtrasAllowed()) {
    const image = document.createElement('img');
    image.src = track.image;
    image.alt = '';
    image.width = 32;
    image.height = 32;
    image.loading = 'lazy';
    link.append(image);
  }
  const title = document.createElement('span');
  title.className = 'track-title';
  title.textContent = track.title;
  const meta = document.createElement('span');
  meta.className = 'track-meta';
  if (live) {
    const now = document.createElement('span');
    now.className = 'track-live';
    now.textContent = 'Now playing · ';
    meta.append(now);
  }
  meta.append(`${track.artists}${!live && track.playedAt ? ` · ${ago(track.playedAt)}` : ''}`);
  link.append(title, meta);
  li.append(link);
  return li;
}

export function setupNowPlaying() {
  const section = document.querySelector<HTMLElement>('[data-now-playing]');
  const list = section?.querySelector<HTMLOListElement>('[data-tracks]');
  const reel = section?.querySelector<HTMLElement>('[data-reel]');
  if (!section || !list || !reel || !('IntersectionObserver' in window)) return;

  const load = async () => {
    try {
      const response = await fetch('/api/spotify/recent', { headers: { Accept: 'application/json' } });
      if (!response.ok) return;
      const answer: Answer = await response.json();
      const items = [...(answer.nowPlaying ? [item(answer.nowPlaying, true)] : []), ...answer.tracks.map((track) => item(track, false))].slice(0, SHOWN);
      if (!items.length) return;
      list.replaceChildren(...items);
      reel.querySelector('[data-copy]')?.remove();
      const copy = list.cloneNode(true) as HTMLOListElement;
      copy.removeAttribute('aria-live');
      copy.removeAttribute('data-tracks');
      copy.dataset.copy = '';
      copy.setAttribute('aria-hidden', 'true');
      copy.inert = true;
      reel.append(copy);
      section.style.setProperty('--reel-duration', `${items.length * SECONDS_PER_TRACK}s`);
      section.classList.add('has-tracks', 'is-looping');
    } catch {
      // Keep the profile link.
    }
  };

  let timer: ReturnType<typeof setInterval> | undefined;
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    load();
    timer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS);
  }, { rootMargin: '200px' });
  observer.observe(section);
  window.addEventListener('pagehide', () => clearInterval(timer));
  window.addEventListener(PRIVACY_EVENT, () => section.classList.contains('has-tracks') && load());
}
