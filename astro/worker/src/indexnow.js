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

/** Sitemap addresses whose lastmod falls within the last `days` days. */
export function changedSince(sitemap, days, now = Date.now()) {
  const cutoff = now - days * 86400000;
  return [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)]
    .map((match) => ({
      loc: match[1].match(/<loc>([^<]+)<\/loc>/)?.[1] ?? '',
      lastmod: Date.parse(match[1].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? '')
    }))
    .filter((entry) => entry.loc.startsWith(`${SITE}/`) && entry.lastmod >= cutoff)
    .map((entry) => entry.loc)
    .slice(0, MAX_URLS);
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
    const response = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: {'content-type': 'application/json; charset=utf-8'},
      body: JSON.stringify({host: 'akasammythepuppy.me', key: INDEXNOW_KEY, keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`, urlList: urls}),
      signal: AbortSignal.timeout(15000)
    });
    if (response.ok) return {ok: true, text: `Sent ${urls.length} ${urls.length === 1 ? 'page' : 'pages'} changed in the last ${span} to IndexNow, which answered HTTP ${response.status}.`};
    return {ok: false, text: `IndexNow answered HTTP ${response.status}, so the pages weren’t accepted.`};
  } catch {
    return {ok: false, text: 'IndexNow couldn’t be reached. Try again in a minute.'};
  }
}
