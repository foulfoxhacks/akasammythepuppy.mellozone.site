// The tool manual's contents: marks the chapter being read, and starts folded on narrow screens,
// where the list would otherwise push the manual a screen down.

export function setupContents() {
  const details = document.querySelector<HTMLDetailsElement>('.contents-details');
  if (!details) return;
  if (matchMedia('(max-width: 62rem)').matches) details.open = false;

  const links = new Map<string, HTMLAnchorElement>();
  for (const link of details.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) links.set(link.hash.slice(1), link);
  const headings = [...links.keys()].map((id) => document.getElementById(id)).filter((heading): heading is HTMLElement => Boolean(heading));

  const visible = new Set<string>();
  const mark = () => {
    const current = headings.find((heading) => visible.has(heading.id))?.id;
    if (!current) return;
    links.forEach((link, id) => {
      link.classList.toggle('is-current', id === current);
      if (id === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.chapter!;
        if (entry.isIntersecting) visible.add(id);
        else visible.delete(id);
      }
      mark();
    },
    { rootMargin: '-15% 0px -55% 0px' }
  );
  // Observe each chapter (the heading's section), so a long chapter stays current while read.
  for (const heading of headings) {
    const chapter = heading.closest('section') ?? heading;
    chapter.dataset.chapter = heading.id;
    observer.observe(chapter);
  }
}
