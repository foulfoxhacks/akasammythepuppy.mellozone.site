import { localeOfPath } from '../../../astro/src/i18n/locales.mjs';

export const VIEWS = {
  all: ['All pages', () => true],
  issues: ['Need a look', (item) => item.issues.length > 0],
  sitemap: ['In the root sitemap', (item) => item.listed],
  unlisted: ['Outside the root sitemap', (item) => !item.listed],
  translations: ['Translations', (item) => Boolean(localeOfPath(item.path))]
};

export function reportView(key) {
  return Object.hasOwn(VIEWS, key) ? key : 'all';
}
