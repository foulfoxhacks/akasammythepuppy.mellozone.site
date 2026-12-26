// The Media library's upload form. Each chosen image is checked by its first bytes, drawn through a
// canvas (which leaves its camera and location data behind, and turns it the way the camera meant),
// re-encoded in its own format, and sent with smaller WebP copies made the same way. Variants are
// made here because the site uses no Queues or paid image transforms (admin/README.md). The server
// checks everything again (astro/worker/src/media.js); this only saves a wasted upload.

const form = document.querySelector('[data-media-upload]');

import { prepare } from './media-prepare.js';

if (form) {
  const input = form.querySelector('input[type="file"]');
  const alt = form.querySelector('[name="alt"]');
  const button = form.querySelector('button[type="submit"]');
  const status = form.querySelector('[data-upload-status]');
  const results = form.querySelector('[data-upload-results]');
  const progress = form.querySelector('progress');
  const csrf = form.querySelector('[name="_csrf"]').value;
  const widths = (form.dataset.widths ?? '').split(',').map(Number).filter(Boolean);
  const max = Number(form.dataset.max) || 15728640;

  const report = (name, text, href, tone) => {
    const item = document.createElement('li');
    const label = document.createElement(href ? 'a' : 'span');
    label.textContent = name;
    if (href) label.href = href;
    const detail = document.createElement('span');
    detail.textContent = text;
    if (tone) detail.className = `tag ${tone}`;
    item.append(label, ' ', detail);
    results.append(item);
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const files = [...input.files];
    if (!files.length) { status.textContent = 'Choose at least one image.'; return; }
    button.disabled = true;
    results.replaceChildren();
    progress.max = files.length;
    progress.value = 0;
    progress.hidden = false;
    const done = [];
    for (const [index, file] of files.entries()) {
      status.textContent = `Preparing ${file.name} (${index + 1} of ${files.length})…`;
      try {
        const {original, variants, note} = await prepare(file, widths, max);
        status.textContent = `Uploading ${file.name} (${index + 1} of ${files.length})…`;
        const body = new FormData();
        body.append('original', original, file.name);
        for (const variant of variants) body.append('variant', variant, `${file.name}.webp`);
        body.append('name', file.name);
        body.append('alt', files.length === 1 ? alt.value : '');
        const response = await fetch('/admin/api/media/upload', {method: 'POST', headers: {'x-csrf-token': csrf}, body, credentials: 'same-origin'});
        const answer = await response.json().catch(() => null);
        if (!response.ok || !answer?.ok) throw new Error(answer?.error ?? `The console answered ${response.status}.`);
        done.push(answer.href);
        report(file.name, [answer.message, note].filter(Boolean).join(' '), answer.href, answer.created ? 'ok' : '');
      } catch (error) {
        report(file.name, error.message, null, 'bad');
      }
      progress.value = index + 1;
    }
    button.disabled = false;
    progress.hidden = true;
    status.textContent = `${done.length} of ${files.length} uploaded.`;
    // One image goes straight to its page, where its alt text is written.
    if (files.length === 1 && done.length === 1) window.location.assign(done[0]);
    else if (done.length) status.textContent += ' Reload the page to see them in the library.';
  });
}
