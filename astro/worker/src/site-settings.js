// Site controls from the admin panel's Settings tab, kept in D1 and applied as pages are served.
//
// They change what a page shows without a rebuild, so the Worker renders them into the built HTML
// (feed-pages.js does the rewriting) and adds a tag of the settings in force to the page's ETag.
// A browser holding a page from before a change then revalidates to the new one instead of being
// told 304 Not Modified.
//
// Each page's stylesheet is trimmed to the classes in its built HTML, so anything added here
// carries its own small inline style. The site's policy allows inline styles, not inline scripts.

export const DEFAULTS = {
  announcement: {on: false, message: '', link: '', linkText: ''},
  guestbook: {open: true},
  verification: {},
  // Feeds saved on the Content section's Import page.
  feeds: {list: []},
  // Google AdSense. Off until Sammy turns it on with at least one ad unit; the publisher ID is the
  // one in public/ads.txt.
  ads: {on: false, client: 'ca-pub-4474538763713855', article: '', list: ''},
  // Maintenance mode (maintenance.js): off, or on with a message and an optional end time.
  maintenance: {on: false, message: '', until: '', since: ''},
  // Feature flags (FLAGS below), by name. A flag that isn't saved has its default.
  flags: {},
  // Where Sammy's public X profile and posts are read from (x-source.js), chosen on the Settings page.
  xSource: {selected: 'fxtwitter', custom: []}
};

// Feature flags: named switches for parts of the site, toggled on the console's Feature flags page
// and read as pages are served, so a change needs no rebuild.
//
// To add one, add an entry here, then read it where the feature lives:
//   - in the Worker:  if (flagOn(await readSettings(env), 'new-thing')) { ... }
//   - in a console page, the same call, after importing this file as the Settings page does;
//   - in a page's own script, mark the flag `exposed`: while it is on, every page is served with
//     <html data-flags="new-thing">, so the script can check
//     document.documentElement.dataset.flags?.split(' ').includes('new-thing').
// A flag's key is lower-case words joined by hyphens. Remove the entry once the feature is settled;
// a saved value for a flag that no longer exists is ignored and dropped on the next save.
//
// None of the site's features is behind a flag yet, so the one entry is an example that nothing
// reads: switching it changes nothing on the public site.
export const FLAGS = [
  {
    key: 'example',
    label: 'Example flag',
    description: 'Changes nothing. It shows how a flag works: nothing on the site reads it yet, and it isn’t written into pages.',
    default: false,
    exposed: false
  },
  {
    // Named for turning it off, so with nothing saved every page stays exactly as built and the
    // wall is on (test-feed-pages.mjs holds pages byte for byte when no setting changes them).
    key: 'age-gate-off',
    label: 'Turn off the birthday wall',
    description: 'The birthday wall asks each visitor for their date of birth once per browser session and turns away anyone under 18; the date stays in their browser, and crawlers, link previews and the privacy, terms and trust pages aren’t affected. Turn this on to switch the wall off.',
    default: false,
    exposed: true
  }
];
const FLAG_KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** Whether the flag `key` is on. An unknown flag is off. */
export function flagOn(settings, key, definitions = FLAGS) {
  const definition = definitions.find((flag) => flag.key === key);
  if (!definition) return false;
  const saved = settings?.flags?.[key];
  return typeof saved === 'boolean' ? saved : Boolean(definition.default);
}

/** The exposed flags that are on, for <html data-flags>. */
export const exposedFlags = (settings, definitions = FLAGS) => definitions
  .filter((flag) => flag.exposed && FLAG_KEY.test(flag.key) && flagOn(settings, flag.key, definitions))
  .map((flag) => flag.key);

/**
 * Checks the console's switch for one flag. Returns {value}, the whole flags setting to save (known
 * flags only), or {error}.
 */
export function readFlag(form, saved = {}, definitions = FLAGS) {
  const key = String(form.get('flag') ?? '');
  const definition = definitions.find((flag) => flag.key === key);
  if (!definition) return {error: 'That flag wasn’t recognised.'};
  const value = {};
  for (const flag of definitions) if (typeof saved[flag.key] === 'boolean') value[flag.key] = saved[flag.key];
  value[key] = form.get('on') === '1';
  return {value, flag: definition};
}

// The places an ad may go. Only blog and changelog pages have them: after a post or entry, before
// the links to the older and newer one, and after the lists. Never inside the text, the
// navigation, or any other page.
export const AD_PLACES = [
  {key: 'article', label: 'After a blog post or changelog entry'},
  {key: 'list', label: 'After the blog and changelog lists'}
];
export const AD_PAGE = /^\/(?:blog|changelog)\//;
const AD_CLIENT = /^ca-pub-\d{16}$/;
const AD_SLOT = /^\d{6,12}$/;

// Search engines and platforms that prove ownership with a meta tag on the home page. The codes are
// public by design: anyone can read them in the page source.
export const VERIFICATION = [
  {key: 'google', meta: 'google-site-verification', label: 'Google Search Console'},
  {key: 'bing', meta: 'msvalidate.01', label: 'Bing Webmaster Tools'},
  {key: 'yandex', meta: 'yandex-verification', label: 'Yandex Webmaster'},
  {key: 'naver', meta: 'naver-site-verification', label: 'Naver Search Advisor'},
  {key: 'seznam', meta: 'seznam-wmt', label: 'Seznam Webmaster'},
  {key: 'baidu', meta: 'baidu-site-verification', label: 'Baidu Webmaster'},
  {key: 'pinterest', meta: 'p:domain_verify', label: 'Pinterest'},
  {key: 'facebook', meta: 'facebook-domain-verification', label: 'Facebook (Meta)'}
];
const CODE = /^[A-Za-z0-9_\-=.:+/]{1,120}$/;

export const LIMITS = {message: 200, link: 300, linkText: 40};

// Each isolate keeps what it read for a few seconds, so pages don't wait on the database. A change
// reaches every page within this long.
export const CACHE_SECONDS = 15;
const cache = new WeakMap();
// Keyed by the database binding, not by env: the Worker's Sentry wrapper hands every request its own
// proxy of env, so a cache keyed by env was never hit and every page read the database. The binding
// is one object for the life of the isolate (Sentry wraps it once and keeps the wrapper).
export const cacheKey = (env) => env.SITE_DB ?? env;

const clone = (value) => JSON.parse(JSON.stringify(value));

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

/** The settings in force: the defaults, with whatever the admin panel has saved on top. */
export async function readSettings(env) {
  const held = cache.get(cacheKey(env));
  if (held && Date.now() - held.at < CACHE_SECONDS * 1000) return held.settings;
  const settings = clone(DEFAULTS);
  try {
    const {results} = await env.SITE_DB.prepare('SELECT key, value FROM settings').all();
    for (const row of results ?? []) {
      if (!(row.key in DEFAULTS)) continue;
      settings[row.key] = {...DEFAULTS[row.key], ...JSON.parse(row.value)};
    }
  } catch {
    // No database, no table yet, or a bad row: the site runs on its defaults.
  }
  cache.set(cacheKey(env), {at: Date.now(), settings});
  return settings;
}

/** A link is a path on this site or an https address. Anything else is refused. */
export function safeLink(value) {
  const link = String(value ?? '').trim();
  if (!link) return '';
  if (/^\/(?!\/)[^\s<>"']*$/.test(link)) return link;
  try {
    const url = new URL(link);
    if (url.protocol === 'https:' && !/[\s<>"']/.test(link)) return url.href;
  } catch {}
  return null;
}

/**
 * Checks a submitted announcement. Returns {value} to save, or {error} saying what to fix.
 * Turning it on needs a message; a link needs link text, and the other way round.
 */
export function readAnnouncement(form) {
  const on = form.get('on') === '1';
  const message = String(form.get('message') ?? '').replace(/\s+/g, ' ').trim();
  const linkText = String(form.get('linkText') ?? '').replace(/\s+/g, ' ').trim();
  const link = safeLink(form.get('link'));
  if (message.length > LIMITS.message) return {error: `Keep the message to ${LIMITS.message} characters.`};
  if (linkText.length > LIMITS.linkText) return {error: `Keep the link text to ${LIMITS.linkText} characters.`};
  if (link === null || String(form.get('link') ?? '').trim().length > LIMITS.link) return {error: 'The link must be a path on this site, like /live/, or an https address.'};
  if (on && !message) return {error: 'Write a message before turning the announcement on.'};
  if (link && !linkText) return {error: 'Give the link some text, like “Watch live”.'};
  if (linkText && !link) return {error: 'Add the address the link text should go to.'};
  return {value: {on, message, link, linkText}};
}

/**
 * Checks submitted verification codes. Each can be the code itself or the whole meta tag the
 * service hands out, which is easier to paste. Returns {value} or {error}.
 */
export function readVerification(form) {
  const value = {};
  for (const {key, meta, label} of VERIFICATION) {
    let code = String(form.get(key) ?? '').trim();
    const pasted = code.match(/content\s*=\s*["']([^"']*)["']/i);
    if (/^<meta/i.test(code)) {
      if (!pasted) return {error: `${label}: that meta tag has no content="…" to take the code from.`};
      const name = code.match(/(?:name|property)\s*=\s*["']([^"']*)["']/i)?.[1];
      if (name && name.toLowerCase() !== meta.toLowerCase()) return {error: `${label}: that tag is for ${name}, not ${meta}.`};
      code = pasted[1].trim();
    }
    if (!code) continue;
    if (!CODE.test(code)) return {error: `${label}: a verification code is letters, numbers and - _ = . : + / only.`};
    value[key] = code;
  }
  return {value};
}

/**
 * Checks the submitted ad settings. Each place takes an ad unit's number (data-ad-slot in the code
 * AdSense gives you), or the whole ad code, which is easier to paste. Returns {value} or {error}.
 */
export function readAds(form) {
  const on = form.get('on') === '1';
  let client = String(form.get('client') ?? '').trim();
  client = client.match(/ca-pub-\d{16}/)?.[0] ?? client;
  if (!AD_CLIENT.test(client)) return {error: 'The publisher ID looks like ca-pub- followed by 16 digits.'};
  const value = {on, client};
  for (const {key, label} of AD_PLACES) {
    let slot = String(form.get(key) ?? '').trim();
    slot = slot.match(/data-ad-slot\s*=\s*["']?(\d+)/i)?.[1] ?? slot;
    if (slot && !AD_SLOT.test(slot)) return {error: `${label}: an ad unit is its number, 6 to 12 digits, or the whole ad code.`};
    value[key] = slot;
  }
  if (on && !AD_PLACES.some(({key}) => value[key])) return {error: 'Add at least one ad unit before turning ads on.'};
  return {value};
}

/**
 * An ad space, or '' when ads are off or that place has no unit. It stays hidden until the visitor
 * allows marketing (site-analytics.js), and it is marked as an ad. Inline styles, because each page's
 * stylesheet is trimmed to its built classes.
 */
export function adHtml(ads, place) {
  if (!ads?.on || !AD_CLIENT.test(ads.client ?? '') || !AD_SLOT.test(ads[place] ?? '')) return '';
  return `<aside class="ad-slot" aria-label="Advertisement" data-ad-box hidden style="box-sizing:border-box;width:min(100% - 2rem,46rem);margin:2.5rem auto;padding:.75rem;border:1px solid rgba(255,200,87,.3);border-radius:12px"><p style="margin:0 0 .5rem;font-size:.72rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.8">Advertisement</p><ins class="adsbygoogle" style="display:block;min-height:250px" data-ad-client="${escape(ads.client)}" data-ad-slot="${escape(ads[place])}" data-ad-format="auto" data-full-width-responsive="true"></ins></aside>`;
}

/** The meta tags for the codes that are set, or '' when none are. */
export function verificationHtml(verification = {}) {
  return VERIFICATION.filter(({key}) => CODE.test(verification[key] ?? ''))
    .map(({key, meta}) => `<meta name="${escape(meta)}" content="${escape(verification[key])}">`)
    .join('');
}

export async function saveSetting(env, key, value) {
  await env.SITE_DB.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(key, JSON.stringify(value), new Date().toISOString())
    .run();
  cache.delete(cacheKey(env));
}

/** The announcement bar's markup, or '' when it's off. */
export function announcementHtml(announcement) {
  if (!announcement?.on || !announcement.message) return '';
  const link = safeLink(announcement.link);
  const action = link && announcement.linkText
    ? ` <a href="${escape(link)}" style="color:inherit;font-weight:700;text-decoration:underline;text-underline-offset:.2em">${escape(announcement.linkText)}</a>`
    : '';
  return `<div class="site-announcement" role="region" aria-label="Announcement" lang="en" style="box-sizing:border-box;width:min(100% - 2rem,72rem);margin:1rem auto;padding:.75rem 1rem;border-radius:12px;background:#efba65;color:#1d1309;font:600 1rem/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;text-align:center">${escape(announcement.message)}${action}</div>`;
}

const GUESTBOOK_CLOSED = '<p class="guestbook-closed" role="status" style="margin:1rem 0;padding:.9rem 1rem;border:1px solid currentColor;border-radius:12px">The guestbook is closed to new messages for now. You can still read the messages below.</p>';

/** A short, stable tag for the settings a page shows, for its ETag. */
export async function tagOf(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return 's' + [...new Uint8Array(digest).slice(0, 6)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * What the settings change on the page at `pathname`, as rewrites for feed-pages.js plus the tag
 * for its ETag, or null when the page is exactly as built.
 */
export async function settingsPagePlan(settings, pathname, {flags = FLAGS} = {}) {
  const rewrites = [];
  const shown = {};
  const exposed = exposedFlags(settings, flags);
  if (exposed.length) {
    rewrites.push(['html', {attrs: {'data-flags': exposed.join(' ')}}]);
    shown.flags = exposed;
  }
  const banner = announcementHtml(settings.announcement);
  if (banner) {
    rewrites.push(['#main-content', {prepend: banner}]);
    shown.announcement = settings.announcement;
  }
  // Verification is checked on the home page only, so that's the only page that carries the tags.
  const verification = verificationHtml(settings.verification);
  if (verification && pathname === '/') {
    rewrites.push(['head', {append: verification}]);
    shown.verification = settings.verification;
  }
  if (AD_PAGE.test(pathname)) {
    const placed = AD_PLACES.filter(({key}) => adHtml(settings.ads, key));
    for (const {key} of placed) rewrites.push([`[data-ad-place="${key}"]`, {replace: adHtml(settings.ads, key)}]);
    if (placed.length) shown.ads = settings.ads;
  }
  if (settings.guestbook?.open === false && pathname === '/guestbook/') {
    rewrites.push(['[data-guestbook-form]', {replace: GUESTBOOK_CLOSED}]);
    shown.guestbook = 'closed';
  }
  return rewrites.length ? {rewrites, tag: await tagOf(shown)} : null;
}
