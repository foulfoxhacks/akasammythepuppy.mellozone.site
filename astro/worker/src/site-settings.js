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
  feeds: {list: []}
};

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

const clone = (value) => JSON.parse(JSON.stringify(value));

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

/** The settings in force: the defaults, with whatever the admin panel has saved on top. */
export async function readSettings(env) {
  const held = cache.get(env);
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
  cache.set(env, {at: Date.now(), settings});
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
  cache.delete(env);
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
async function tagOf(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return 's' + [...new Uint8Array(digest).slice(0, 6)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * What the settings change on the page at `pathname`, as rewrites for feed-pages.js plus the tag
 * for its ETag, or null when the page is exactly as built.
 */
export async function settingsPagePlan(settings, pathname) {
  const rewrites = [];
  const shown = {};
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
  if (settings.guestbook?.open === false && pathname === '/guestbook/') {
    rewrites.push(['[data-guestbook-form]', {replace: GUESTBOOK_CLOSED}]);
    shown.guestbook = 'closed';
  }
  return rewrites.length ? {rewrites, tag: await tagOf(shown)} : null;
}
