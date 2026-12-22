// Search, filters and sorting for the project directory (/tools/). Every entry is already in the
// HTML; this only hides and reorders them. The choices are kept in the address
// (?q=&category=...), so a filtered view can be shared and the back button works.

const KEYS = ['category', 'platform', 'language', 'lifecycle'] as const;

export function setupDirectory() {
  const form = document.querySelector<HTMLFormElement>('[data-directory]');
  const list = document.querySelector<HTMLElement>('[data-directory-list]');
  if (!form || !list) return;

  const entries = [...list.querySelectorAll<HTMLElement>('[data-entry]')];
  const count = form.querySelector<HTMLElement>('[data-count]')!;
  const empty = document.querySelector<HTMLElement>('[data-empty]')!;
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  const compare: Record<string, (a: HTMLElement, b: HTMLElement) => number> = {
    updated: (a, b) => (b.dataset.updated ?? '').localeCompare(a.dataset.updated ?? ''),
    release: (a, b) => (b.dataset.release ?? '').localeCompare(a.dataset.release ?? ''),
    name: (a, b) => (a.dataset.name ?? '').localeCompare(b.dataset.name ?? ''),
    category: (a, b) => (a.dataset.category ?? '').localeCompare(b.dataset.category ?? '') || (a.dataset.name ?? '').localeCompare(b.dataset.name ?? '')
  };

  const apply = (record: boolean) => {
    const words = field('q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const chosen = KEYS.map((key) => [key, field(key).value] as const);
    let shown = 0;
    for (const entry of entries) {
      const text = entry.dataset.text ?? '';
      const visible = words.every((word) => text.includes(word)) && chosen.every(([key, value]) => !value || (entry.dataset[key] ?? '').split(' ').includes(value));
      entry.hidden = !visible;
      if (visible) shown += 1;
    }
    const sort = field('sort').value;
    [...entries].sort((a, b) => compare[sort](a, b) || compare.name(a, b)).forEach((entry) => list.append(entry));
    count.textContent = shown === 1 ? '1 project' : `${shown} projects`;
    empty.hidden = shown > 0;
    if (record) {
      const params = new URLSearchParams();
      if (field('q').value.trim()) params.set('q', field('q').value.trim());
      for (const [key, value] of chosen) if (value) params.set(key, value);
      if (sort !== 'updated') params.set('sort', sort);
      const query = params.toString();
      history.replaceState(null, '', query ? `?${query}` : location.pathname);
    }
  };

  const params = new URLSearchParams(location.search);
  for (const name of ['q', ...KEYS, 'sort']) {
    const value = params.get(name);
    const control = field(name);
    if (value && (control instanceof HTMLInputElement || [...control.options].some((option) => option.value === value))) control.value = value;
  }
  form.hidden = false;
  form.addEventListener('input', () => apply(true));
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('reset', () => setTimeout(() => apply(true)));
  apply(false);
}
