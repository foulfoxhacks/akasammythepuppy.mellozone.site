// The site's navigation, in the order the header and footer show it. "Projects" is the /tools/
// directory; the address stays /tools/ so every indexed URL keeps working.

export const NAV = [
  { title: 'Projects', href: '/tools/', number: '01' },
  { title: 'Releases', href: '/releases/', number: '02' },
  { title: 'Case studies', href: '/case-studies/', number: '03' },
  { title: 'Changelog', href: '/changelog/', number: '04' },
  { title: 'About', href: '/about/', number: '05' }
] as const;

/** The home page's contact section, linked from the header and footer on every page. */
export const CONTACT_HREF = '/#contact';
