// The phone menu: the Menu button opens the sections as a sheet under the header. Escape, a link,
// or widening the window past the breakpoint closes it; focus stays inside while it is open and
// returns to the button when it closes.

const WIDE = '(min-width: 62.0625rem)';

export function setupMenu() {
  const toggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
  const menu = document.querySelector<HTMLElement>('[data-menu]');
  if (!toggle || !menu) return;
  const label = toggle.querySelector<HTMLElement>('.menu-label');

  const focusables = () => [toggle, ...menu.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')].filter((element) => element.offsetParent !== null);

  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      close();
      toggle.focus();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusables();
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  function open() {
    menu!.classList.add('is-open');
    toggle!.setAttribute('aria-expanded', 'true');
    if (label) label.textContent = 'Close';
    document.documentElement.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    menu!.querySelector<HTMLElement>('a[href]')?.focus();
  }

  function close() {
    if (!menu!.classList.contains('is-open')) return;
    menu!.classList.remove('is-open');
    toggle!.setAttribute('aria-expanded', 'false');
    if (label) label.textContent = 'Menu';
    document.documentElement.style.overflow = '';
    document.removeEventListener('keydown', onKey);
  }

  toggle.addEventListener('click', () => (menu.classList.contains('is-open') ? close() : open()));
  menu.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('a[href]')) close();
  });
  matchMedia(WIDE).addEventListener('change', (event) => event.matches && close());
  window.addEventListener('pagehide', close);
}
