import hashes from '../../.astro/csp-scripts.json' with { type: 'json' };

// The Ko-fi panel in the corner of every page (site-chrome.ts) is a frame from ko-fi.com.
// The furry webring's widget is a third-party script, so only the page that shows it may run it.
// The hash is the widget's one inline handler, the onclick on its random-site link.
const WEBRING_SCRIPTS = " https://furryring.neocities.org 'unsafe-hashes' 'sha256-9V7QB0m4DoxefjKgnTqHzUZ2iUor3GYb06WDws4MdkY='";

// Executable inline code is build-hashed. CSS uses inline styles for existing
// responsive layouts and Web Animations; no wildcard script or connect origins.
const buildPolicy = (pageScripts = '') => [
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
  `connect-src 'self' https://api.lanyard.rest wss://api.lanyard.rest https://discord.com https://www.facebook.com https://connect.facebook.net https://*.clarity.ms https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://cloudflareinsights.com https://*.cloudflareinsights.com https://o4510801594679296.ingest.us.sentry.io`,
  "frame-src https://challenges.cloudflare.com https://calendar.google.com https://discord.com https://ko-fi.com https://social-poller.kc3wca.workers.dev https://stratus-social.kc3wca.workers.dev https://stratussocial.mellozone.site",
  "manifest-src 'self'"
].join('; ');

export const CONTENT_SECURITY_POLICY = buildPolicy();
const BUTTONS_PAGE_POLICY = buildPolicy(WEBRING_SCRIPTS);

export const contentSecurityPolicyFor = (pathname) => (pathname === '/buttons/' ? BUTTONS_PAGE_POLICY : CONTENT_SECURITY_POLICY);
