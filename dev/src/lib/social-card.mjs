// Which social card a page shares. Every page has one: the home page, About, each section index,
// each project and each case study have their own; a blog post or changelog entry uses its
// section's. The cards are images in public/og/, made by tools/build-brand-images.mjs from the
// built pages, so a card always carries the page's own title and description.

export const CARD = { width: 1200, height: 630 };

/** Sections whose entries share the section's card. */
const SHARED_BY_ENTRIES = ['blog', 'changelog', 'releases'];

/** The card's file name, without extension, for a page path such as /tools/betteryts/. */
export function cardKey(path) {
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0 || parts[0].startsWith('404')) return 'home';
  if (SHARED_BY_ENTRIES.includes(parts[0])) return parts[0];
  return parts.join('-');
}

/** The card's public path. */
export const cardPath = (path) => `/og/${cardKey(path)}.jpg`;
