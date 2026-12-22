// The blog's pages: the whole reading list, newest first, a dozen entries a page. /blog/ is the
// first; the rest are /blog/2/, /blog/3/ and on, built by src/pages/blog/[slug].astro beside the
// entry pages. Each page names the days it covers, which the sidebar and the pager use.
import { formatDate } from './content';
import { READING_ITEMS, type ReadingItem } from './reading';

export const PER_PAGE = 12;

export type BlogPage = { number: number; path: string; items: ReadingItem[]; newest: string; oldest: string; span: string };

const day = (iso: string) => formatDate(new Date(`${iso}T12:00:00Z`));

/** "December 18 to 22, 2026", or one day when the page covers only one. */
export function spanOf(newest: string, oldest: string) {
  if (newest === oldest) return day(newest);
  const [a, b] = [day(oldest), day(newest)];
  const sameYear = oldest.slice(0, 4) === newest.slice(0, 4);
  return `${sameYear ? a.replace(/,\s*\d{4}$/, '') : a} to ${b}`;
}

export const pagePath = (number: number) => (number === 1 ? '/blog/' : `/blog/${number}/`);

export const BLOG_PAGES: BlogPage[] = Array.from({ length: Math.max(1, Math.ceil(READING_ITEMS.length / PER_PAGE)) }, (_, index) => {
  const items = READING_ITEMS.slice(index * PER_PAGE, (index + 1) * PER_PAGE);
  const newest = items[0]?.date ?? '';
  const oldest = items.at(-1)?.date ?? '';
  return { number: index + 1, path: pagePath(index + 1), items, newest, oldest, span: items.length ? spanOf(newest, oldest) : '' };
});
