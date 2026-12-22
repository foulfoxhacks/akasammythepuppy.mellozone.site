// Fills the footer's "Recently played" list from /api/spotify/recent once the footer is in view,
// and refreshes it every two minutes while the tab is visible. On any failure the Spotify profile
// link that is already in the HTML stays.

type Track = { title: string; artists: string; album: string; image: string; url: string; playedAt?: string };
type Answer = { configured: boolean; nowPlaying: Track | null; tracks: Track[] };

const REFRESH_MS = 120_000;
const SHOWN = 4;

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
  if (track.image) {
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
  if (!section || !list || !('IntersectionObserver' in window)) return;

  const load = async () => {
    try {
      const response = await fetch('/api/spotify/recent', { headers: { Accept: 'application/json' } });
      if (!response.ok) return;
      const answer: Answer = await response.json();
      const items = [...(answer.nowPlaying ? [item(answer.nowPlaying, true)] : []), ...answer.tracks.map((track) => item(track, false))].slice(0, SHOWN);
      if (items.length) list.replaceChildren(...items);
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
}
