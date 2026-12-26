import hashes from '../../.astro/csp-scripts.json' with { type: 'json' };

// The Ko-fi panel and the Discord chat panel in the corners of every page (site-chrome.ts) are
// frames from ko-fi.com and WidgetBot, loaded only when asked for. The Twitch player and chat on
// /live/ are frames from Twitch, so only the live page in each language may show them.
const TWITCH_FRAMES = ' https://player.twitch.tv https://www.twitch.tv';
// A video's watch page (/social/videos/<slug>/) shows the platform's own player once the visitor
// presses play, so only those pages may frame YouTube, TikTok and Instagram.
const VIDEO_FRAMES = ' https://www.youtube-nocookie.com https://www.tiktok.com https://www.instagram.com';
const VIDEO_PAGE = /^\/social\/videos\/[^/]+\/$/;
// Google AdSense on blog and changelog pages (site-settings.js). Google supports a nonce-based policy
// for AdSense, but a nonce changes with every response, and these pages are revalidated with 304s
// that keep the old page and its old nonce. So the ad hosts are allowed by name instead, on these
// pages only. Google says these hosts can change; a blocked one shows in the console.
const AD_PAGE = /^\/(?:blog|changelog)\//;
const GOOGLE_ADS = ' https://*.googlesyndication.com https://*.googletagservices.com https://*.googleadservices.com https://*.doubleclick.net https://*.google.com https://*.google https://*.gstatic.com';
// The furry webring's widget is a third-party script, so only the page that shows it may run it.
// The hash is the widget's one inline handler, the onclick on its random-site link.
const WEBRING_SCRIPTS = " https://furryring.neocities.org 'unsafe-hashes' 'sha256-9V7QB0m4DoxefjKgnTqHzUZ2iUor3GYb06WDws4MdkY='";

// Executable inline code is build-hashed. CSS uses inline styles for existing
// responsive layouts and Web Animations; no wildcard script or connect origins.
const buildPolicy = (pageScripts = '', pageFrames = '', pageConnect = '') => [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  `script-src 'self' ${hashes.join(' ')} https://challenges.cloudflare.com https://static.cloudflareinsights.com https://connect.facebook.net https://www.clarity.ms https://scripts.clarity.ms https://www.googletagmanager.com${pageScripts}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  `connect-src 'self'${pageConnect} https://api.lanyard.rest wss://api.lanyard.rest https://discord.com https://www.facebook.com https://connect.facebook.net https://*.clarity.ms https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://cloudflareinsights.com https://*.cloudflareinsights.com https://o4510801594679296.ingest.us.sentry.io`,
  `frame-src https://challenges.cloudflare.com https://calendar.google.com https://discord.com https://ko-fi.com https://e.widgetbot.io https://stratus-social.kc3wca.workers.dev https://stratussocial.mellozone.site${pageFrames}`,
  "manifest-src 'self'"
].join('; ');

export const CONTENT_SECURITY_POLICY = buildPolicy();
const BUTTONS_PAGE_POLICY = buildPolicy(WEBRING_SCRIPTS);
const LIVE_PAGE_POLICY = buildPolicy('', TWITCH_FRAMES);
const VIDEO_PAGE_POLICY = buildPolicy('', VIDEO_FRAMES);
const AD_PAGE_POLICY = buildPolicy(GOOGLE_ADS, GOOGLE_ADS, GOOGLE_ADS);
const LIVE_PAGE = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?live\/$/;

const policyFor = (pathname) => {
  if (pathname === '/buttons/') return BUTTONS_PAGE_POLICY;
  if (LIVE_PAGE.test(pathname)) return LIVE_PAGE_POLICY;
  if (VIDEO_PAGE.test(pathname)) return VIDEO_PAGE_POLICY;
  if (AD_PAGE.test(pathname)) return AD_PAGE_POLICY;
  return CONTENT_SECURITY_POLICY;
};

// Cloudflare's bot detection (Bot Fight Mode's JavaScript Detections, which a free zone cannot
// turn off) injects an inline script into every HTML page at the edge, after this Worker. With
// hashes alone the browser refused it on every page, a console error each time. Cloudflare reads
// a nonce from this header and puts it on the script it injects, so each page response carries a
// fresh one. The site's own inline scripts keep their build hashes and never use the nonce. A 304
// cannot strand an old nonce: where Cloudflare injects, it also strips the page's ETag, so those
// responses are never revalidated.
export const contentSecurityPolicyFor = (pathname, nonce = '') => {
  const policy = policyFor(pathname);
  if (!nonce) return policy;
  return policy.replace(/(script-src [^;]*)/, `$1 'nonce-${nonce}'`);
};

/** 128 random bits, base64: a CSP nonce for one response. */
export function scriptNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
