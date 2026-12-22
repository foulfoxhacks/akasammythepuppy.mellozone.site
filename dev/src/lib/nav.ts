// The site's navigation, in the order the header and footer show it. "Projects" is the /tools/
// directory; the address stays /tools/ so every indexed URL keeps working.

export const NAV = [
  { title: 'Projects', href: '/tools/' },
  { title: 'Releases', href: '/releases/' },
  { title: 'Case studies', href: '/case-studies/' },
  { title: 'Blog', href: '/blog/' },
  { title: 'Changelog', href: '/changelog/' },
  { title: 'About', href: '/about/' }
] as const;

/** The home page's contact section, linked from the header and footer on every page. */
export const CONTACT_HREF = '/#contact';
