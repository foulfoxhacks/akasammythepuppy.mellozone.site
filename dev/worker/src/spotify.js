// Recently played tracks from Sammy's Spotify account, for the ticker at the top of every page.
//
// GET /api/spotify/recent answers
//   { configured, polledAt, nowPlaying, tracks: [{ title, artists, album, image, url, playedAt }] }
// from the Web API's recently-played and currently-playing endpoints. The client secret and the
// refresh token are Worker secrets (SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET,
// SPOTIFY_REFRESH_TOKEN; tools/spotify-authorize.mjs creates the token) and never reach a browser.
// Answers are cached at the edge for two minutes, so visitors do not each reach Spotify.

export const SPOTIFY_SCOPES = ['user-read-recently-played', 'user-read-currently-playing'];
export const SPOTIFY_CACHE_SECONDS = 120;
const CACHE_CONTROL = `public, max-age=${SPOTIFY_CACHE_SECONDS}`;
// The retro site shows these plays in a side box and reads them from its own hostname, which
// browsers refuse without this permission. No other origin gets it.
export const RETRO_SITE_ORIGIN = 'https://retro.akasammythepuppy.me';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const PLAYER_API = 'https://api.spotify.com/v1/me/player';
const LIMIT = 20;

// An access token lasts an hour; one isolate reuses it until a minute before it expires.
let accessToken = { value: '', expires: 0 };

const json = (body, status, cache = 'no-store') =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache } });

/** The same response, readable by the retro site. A cached response's headers cannot be changed. */
export function allowRetroSite(response) {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', RETRO_SITE_ORIGIN);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * A cached answer with its two-minute lifetime back. On production caches.default returns a hit
 * with max-age=14400, Cloudflare's default Browser Cache TTL, in place of the Cache-Control it was
 * stored with, which told browsers to keep the plays for four hours. Age stays, so a browser counts
 * the time already spent at the edge.
 */
function withStoredLifetime(cached) {
  const headers = new Headers(cached.headers);
  headers.set('Cache-Control', CACHE_CONTROL);
  return new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers });
}

/** The fields the ticker shows, from a Web API track object; null for episodes and missing data. */
export function trackView(track) {
  if (!track || track.type !== 'track' || !track.name) return null;
  const images = [...(track.album?.images ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const image = images.find((candidate) => (candidate.width ?? 0) >= 64) ?? images.at(-1);
  return {
    title: track.name,
    artists: (track.artists ?? []).map((artist) => artist.name).filter(Boolean).join(', '),
    album: track.album?.name ?? '',
    image: image?.url ?? '',
    url: track.external_urls?.spotify ?? ''
  };
}

/** The endpoint's answer from the two Web API responses. Repeated plays in a row show once. */
export function shapeRecent(recent, current, now = new Date()) {
  const tracks = [];
  for (const item of recent?.items ?? []) {
    const view = trackView(item.track);
    if (!view) continue;
    const previous = tracks.at(-1);
    if (previous && previous.url === view.url) continue;
    tracks.push({ ...view, playedAt: item.played_at });
  }
  const nowPlaying = current?.is_playing ? trackView(current.item) : null;
  return { configured: true, polledAt: now.toISOString(), nowPlaying, tracks: tracks.slice(0, LIMIT) };
}

async function getAccessToken(env, fetcher) {
  if (accessToken.value && Date.now() < accessToken.expires) return accessToken.value;
  const response = await fetcher(TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: env.SPOTIFY_REFRESH_TOKEN })
  });
  if (!response.ok) return '';
  const token = await response.json();
  accessToken = { value: token.access_token, expires: Date.now() + (Number(token.expires_in) - 60) * 1000 };
  return accessToken.value;
}

/** Forget the cached access token (tests). */
export const resetSpotifyToken = () => {
  accessToken = { value: '', expires: 0 };
};

export async function recentlyPlayed(request, env, ctx, fetcher = fetch) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method' }, 405);
  // Not connected yet is a setting, not a failure: a 200, so no visitor's console shows an error.
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET || !env.SPOTIFY_REFRESH_TOKEN) {
    return json({ configured: false, nowPlaying: null, tracks: [] }, 200);
  }

  const cache = typeof caches === 'undefined' ? null : caches.default;
  const key = new Request(new URL('/api/spotify/recent', request.url).href);
  const cached = await cache?.match(key);
  if (cached) return withStoredLifetime(cached);

  const token = await getAccessToken(env, fetcher);
  if (!token) return json({ configured: true, error: 'token', nowPlaying: null, tracks: [] }, 502);

  const auth = { headers: { Authorization: `Bearer ${token}` } };
  const [recent, current] = await Promise.all([
    fetcher(`${PLAYER_API}/recently-played?limit=${LIMIT}`, auth),
    fetcher(`${PLAYER_API}/currently-playing?additional_types=track`, auth)
  ]);
  if (!recent.ok) {
    // A revoked or expired token: drop it so the next request asks for a fresh one.
    if (recent.status === 401) resetSpotifyToken();
    return json({ configured: true, error: 'spotify', nowPlaying: null, tracks: [] }, 502);
  }
  const currentBody = current.status === 200 ? await current.json() : null;
  const response = json(shapeRecent(await recent.json(), currentBody), 200, CACHE_CONTROL);
  if (cache) ctx?.waitUntil(cache.put(key, response.clone()));
  return response;
}
