// The share buttons under an entry's title: the system share sheet where the browser has one, and
// "Copy link" where the clipboard can be written. Without either, the buttons stay hidden.
export function setupShare() {
  const box = document.querySelector<HTMLElement>('[data-share]');
  if (!box) return;
  const status = box.querySelector<HTMLElement>('[data-share-status]');
  const url = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? location.href;
  const title = document.querySelector('h1')?.textContent?.trim() ?? document.title;
  const native = box.querySelector<HTMLButtonElement>('[data-share-native]');
  const copy = box.querySelector<HTMLButtonElement>('[data-share-copy]');
  let any = false;

  if (native && typeof navigator.share === 'function') {
    native.hidden = false;
    any = true;
    native.addEventListener('click', () => navigator.share({ title, url }).catch(() => {}));
  }
  if (copy && navigator.clipboard?.writeText) {
    any = true;
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(url);
        if (status) status.textContent = 'Link copied.';
      } catch {
        if (status) status.textContent = 'Could not copy; the address bar has the link.';
      }
    });
  } else if (copy) {
    copy.hidden = true;
  }
  box.hidden = !any;
}
