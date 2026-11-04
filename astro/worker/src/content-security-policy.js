import hashes from '../../.astro/csp-scripts.json' with { type: 'json' };

// Executable inline code is build-hashed. CSS uses inline styles for existing
// responsive layouts and Web Animations; no wildcard script or connect origins.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  `script-src 'self' ${hashes.join(' ')} https://challenges.cloudflare.com https://static.cloudflareinsights.com https://connect.facebook.net https://www.clarity.ms https://scripts.clarity.ms https://www.googletagmanager.com`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  `connect-src 'self' https://api.lanyard.rest wss://api.lanyard.rest https://discord.com https://www.facebook.com https://connect.facebook.net https://*.clarity.ms https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://cloudflareinsights.com https://*.cloudflareinsights.com https://o4510801594679296.ingest.us.sentry.io`,
  "frame-src https://challenges.cloudflare.com https://calendar.google.com https://discord.com https://social-poller.kc3wca.workers.dev https://stratus-social.kc3wca.workers.dev https://stratussocial.mellozone.site",
  "manifest-src 'self'"
].join('; ');
