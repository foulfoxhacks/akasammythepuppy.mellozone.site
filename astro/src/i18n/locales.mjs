// The languages the site is translated into, and which pages have translations.
//
// English is the source. Every translated page is rendered from the built English page by
// tools/i18n.mjs, using the sentences in src/i18n/messages/<code>.json, so a translation can never
// drift from the page it translates: copy that has no translation yet stays in English.
//
// A language moves through three states, and only the owner moves it on:
//   draft     built only with I18N_PREVIEW=1, for review; never part of a normal or deployed build
//   review    published at /<code>/, marked noindex and left out of the sitemap and hreflang until
//             someone fluent has read it (search engines treat unreviewed machine translation as
//             low-quality content)
//   indexed   published and indexable, listed in the sitemap with hreflang alternates
//
// Changelog and blog entries stay in English. The media kit is left out for now: its figures and
// sentences change daily from collected data, so a translated page would be part English.

export const SITE = 'https://akasammythepuppy.me';

export const DEFAULT_LOCALE = { code: 'en', lang: 'en-US', hreflang: 'en', ogLocale: 'en_US', name: 'English', prefix: '' };

export const LOCALES = [
  { code: 'es', lang: 'es', hreflang: 'es', ogLocale: 'es_ES', name: 'Español', prefix: '/es', status: 'draft' },
  { code: 'pt-br', lang: 'pt-BR', hreflang: 'pt-BR', ogLocale: 'pt_BR', name: 'Português (Brasil)', prefix: '/pt-br', status: 'draft' },
  { code: 'de', lang: 'de', hreflang: 'de', ogLocale: 'de_DE', name: 'Deutsch', prefix: '/de', status: 'draft' },
  { code: 'fr', lang: 'fr', hreflang: 'fr', ogLocale: 'fr_FR', name: 'Français', prefix: '/fr', status: 'draft' }
];

export const TRANSLATED_ROUTES = ['/', '/about/', '/work/', '/community/', '/schedule/', '/live/', '/connect/', '/press/', '/projects/', '/privacy/', '/terms/'];

/** Languages that are built: those past draft, or every language in a preview build. */
export const builtLocales = (preview = false) => LOCALES.filter((locale) => preview || locale.status !== 'draft');

/** Languages that search engines may index. */
export const indexedLocales = () => LOCALES.filter((locale) => locale.status === 'indexed');

/** The address of an English route in a language. */
export const localizedPath = (route, locale) => `${locale.prefix}${route}`;

/** The language and English route a path belongs to, or null when it is not a translated page. */
export function localeOfPath(pathname) {
  for (const locale of LOCALES) {
    if (pathname === `${locale.prefix}/` || pathname.startsWith(`${locale.prefix}/`)) {
      const route = pathname.slice(locale.prefix.length) || '/';
      return TRANSLATED_ROUTES.includes(route) ? { locale, route } : null;
    }
  }
  return null;
}
