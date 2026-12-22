// The blog's two helpers, both optional: without script every card is shown.
//
// New since your last visit: the day of the previous visit is kept in this browser's local storage
// (BLOG_VISIT_KEY, named in the privacy policy). Cards dated after it get a "New" badge. The first
// visit marks nothing.
//
// Show: everything, articles only or releases only. A topic left with nothing to show is hidden.
export const BLOG_VISIT_KEY = 'foulfoxhacks:blog-visit';

export function setupBlog() {
  const tools = document.querySelector<HTMLElement>('[data-blog-tools]');
  const cards = [...document.querySelectorAll<HTMLElement>('[data-card]')];
  if (!tools || !cards.length) return;
  tools.hidden = false;

  const today = new Date().toISOString().slice(0, 10);
  let previous: string | null = null;
  try {
    previous = localStorage.getItem(BLOG_VISIT_KEY);
    // Only a visit on an earlier day moves the mark, so reloading today keeps today's badges.
    const stamp = localStorage.getItem(`${BLOG_VISIT_KEY}:today`);
    if (stamp !== today) {
      if (stamp) localStorage.setItem(BLOG_VISIT_KEY, stamp);
      previous = stamp ?? previous;
      localStorage.setItem(`${BLOG_VISIT_KEY}:today`, today);
    }
  } catch {
    previous = null;
  }
  if (previous && /^\d{4}-\d{2}-\d{2}$/.test(previous)) {
    let marked = false;
    for (const card of cards) {
      if ((card.dataset.date ?? '') > previous) {
        card.querySelector<HTMLElement>('[data-new-badge]')?.removeAttribute('hidden');
        marked = true;
      }
    }
    tools.querySelector<HTMLElement>('[data-blog-new]')!.hidden = !marked;
  }

  const buttons = [...tools.querySelectorAll<HTMLButtonElement>('[data-filter]')];
  const shelves = [...document.querySelectorAll<HTMLElement>('.shelf')];
  const show = (filter: string) => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
    for (const card of cards) {
      const kind = card.dataset.kind;
      card.hidden = filter !== 'all' && (kind === 'releases' || kind === 'articles') && kind !== filter;
    }
    for (const shelf of shelves) shelf.hidden = !shelf.querySelector('[data-card]:not([hidden])');
  };
  for (const button of buttons) button.addEventListener('click', () => show(button.dataset.filter ?? 'all'));
}
