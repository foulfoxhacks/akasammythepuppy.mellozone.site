// The site's navigation: the pages of the portfolio, in the order the header and footer show them.
// "Projects" is the /tools/ hub; the address stays /tools/ so every indexed URL keeps working.

export const NAV = [
  { title: 'About', href: '/about/' },
  { title: 'Projects', href: '/tools/' },
  { title: 'Case studies', href: '/case-studies/' },
  { title: 'Blog', href: '/blog/' },
  { title: 'Changelog', href: '/changelog/' }
] as const;

/** The home page's contact section, linked from the header and footer on every page. */
export const CONTACT_HREF = '/#contact';
