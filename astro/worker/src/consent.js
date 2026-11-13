// Consent from the cookie bar: the cc_cookie written by public/assets/vendor/cookieconsent and read
// the same way by public/assets/js/site-analytics.js. Server events go to Meta only with marketing
// consent. CONSENT_REVISION must match the one in site-analytics.js (tools/test-worker.mjs checks).
// 4: Metricool's additional Analytics pixel requires visitors to confirm the updated choice.
//
// This lives outside worker.js because a Worker's main module may export only handlers.

export const CONSENT_REVISION = 4;

export function hasMarketingConsent(request) {
  const entry = (request.headers.get('cookie') || '').split(/;\s*/).find((part) => part.startsWith('cc_cookie='));
  if (!entry) return false;
  try {
    const value = JSON.parse(decodeURIComponent(entry.slice('cc_cookie='.length)));
    return value.revision === CONSENT_REVISION && Array.isArray(value.categories) && value.categories.includes('marketing');
  } catch {
    return false;
  }
}
