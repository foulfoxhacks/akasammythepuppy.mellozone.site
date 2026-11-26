// The translated pages a running preview serves.
//
// Translated pages stay out of the sitemap until their language is indexed, so the browser checks
// that walk the sitemap would never load one, and translated copy runs longer than the English it
// replaces. This asks the server for every language's version of every translated route and keeps
// the ones it has: every language in an I18N_PREVIEW=1 build, the published ones otherwise.
import { LOCALES, TRANSLATED_ROUTES, localizedPath } from '../src/i18n/locales.mjs';
import { siteFetch } from './lib/http.mjs';

export async function servedTranslations(base) {
  const candidates = LOCALES.flatMap((locale) => TRANSLATED_ROUTES.map((route) => localizedPath(route, locale)));
  const fetchSite = siteFetch(base);
  const statuses = await Promise.all(candidates.map(async (pathname) => {
    const response = await fetchSite(new URL(pathname, base), { method: 'HEAD', redirect: 'manual' });
    return response.status;
  }));
  return candidates.filter((_, index) => statuses[index] === 200);
}
