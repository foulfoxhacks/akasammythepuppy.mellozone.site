// IndexNow from the admin panel: sends recently changed sitemap pages to the search engines that
// read it (Bing, Yandex, Seznam, Naver). Google doesn't.
//
// The key must be the one whose file the site serves, public/2150d09272f847bba1debc471304f896.txt.
// IndexNow accepts a submission first and checks the key file afterwards, so a wrong key fails
// quietly. tools/submit-indexnow.mjs uses the same key, and tools/test-site-settings.mjs checks
// that both match the file.

export const INDEXNOW_KEY = '2150d09272f847bba1debc471304f896';
const SITE = 'https://akasammythepuppy.me';
const MAX_URLS = 100;
const PAUSE_KEY = 'jobs:indexnow:paused-until';
const RATE_LIMIT_PAUSE_MS = 24 * 3600000;

/** Every page in the sitemap with its lastmod (milliseconds, NaN when missing). */
export function sitemapPages(sitemap) {
  return [...String(sitemap).matchAll(/<url>([\s\S]*?)<\/url>/g)]
    .map((match) => ({
      loc: match[1].match(/<loc>([^<]+)<\/loc>/)?.[1] ?? '',
      lastmod: Date.parse(match[1].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? '')
    }))
    .filter((entry) => entry.loc.startsWith(`${SITE}/`));
}

/** Sitemap addresses whose lastmod falls within the last `days` days. */
export function changedSince(sitemap, days, now = Date.now()) {
  const cutoff = now - days * 86400000;
  return sitemapPages(sitemap).filter((entry) => entry.lastmod >= cutoff).map((entry) => entry.loc).slice(0, MAX_URLS);
}

/** Sends `urls` (at most 100) to IndexNow. Returns the HTTP status; throws when unreachable. */
export async function sendToIndexNow(urls) {
  const response = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: {'content-type': 'application/json; charset=utf-8'},
    body: JSON.stringify({host: 'akasammythepuppy.me', key: INDEXNOW_KEY, keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`, urlList: urls.slice(0, MAX_URLS)}),
    signal: AbortSignal.timeout(15000)
  });
  return response.status;
}

/** Submits pages changed in the last `days` days. Returns {ok, text} for the page to show. */
export async function submitChanged(env, days, now = Date.now()) {
  const sitemap = await env.ASSETS.fetch(new Request(`${SITE}/sitemap.xml`))
    .then((response) => (response.ok ? response.text() : ''))
    .catch(() => '');
  const urls = changedSince(sitemap, days, now);
  const span = days === 1 ? 'day' : `${days} days`;
  if (!urls.length) return {ok: true, text: `No pages changed in the last ${span}, so nothing was sent.`};
  try {
    const pausedUntil = Number(await env.FEEDS?.get(PAUSE_KEY) ?? 0);
    if (pausedUntil > now) return {ok: false, text: 'IndexNow is rate limited. Wait until ' + new Date(pausedUntil).toISOString() + ' before submitting again.'};
    const status = await sendToIndexNow(urls);
    if (status === 429) {
      if (env.FEEDS) await env.FEEDS.put(PAUSE_KEY, String(now + RATE_LIMIT_PAUSE_MS));
      return {ok: false, text: 'IndexNow answered HTTP 429 (too many requests). Pause submissions for 24 hours; no pages were accepted.'};
    }
    if (status >= 200 && status < 300) return {ok: true, text: `Sent ${urls.length} ${urls.length === 1 ? 'page' : 'pages'} changed in the last ${span} to IndexNow, which answered HTTP ${status}.`};
    return {ok: false, text: `IndexNow answered HTTP ${status}, so the pages weren’t accepted.`};
  } catch {
    return {ok: false, text: 'IndexNow couldn’t be reached. Try again in a minute.'};
  }
}
