// The Feeder composer's image upload. A chosen file is prepared like a Media library upload
// (media-prepare.js: checked, re-encoded without camera or location data, smaller copies made),
// uploaded to the library with the post's alt text, and its public address on the site
// (https://akasammythepuppy.me/media/<hash>) is put in the image field before the post is sent.
// Without this script the image address field still works.
import { prepare } from './media-prepare.js';

const SITE = 'https://akasammythepuppy.me';
const form = document.querySelector('[data-feeder-composer]');

if (form) {
  const file = form.querySelector('[data-feeder-file]');
  const image = form.querySelector('[data-feeder-image]');
  const alt = form.querySelector('[data-feeder-alt]');
  const status = form.querySelector('[data-feeder-upload-status]');
  const preview = form.querySelector('[data-feeder-preview]');
  const csrf = form.querySelector('[name="_csrf"]').value;
  const widths = (file.dataset.widths ?? '').split(',').map(Number).filter(Boolean);
  const max = Number(file.dataset.max) || 15728640;
  let uploaded = null;

  file.addEventListener('change', () => {
    uploaded = null;
    const chosen = file.files?.[0];
    if (!chosen) { preview.hidden = true; return; }
    // A data: address, which the console's img-src allows (blob: isn't).
    const reader = new FileReader();
    reader.addEventListener('load', () => { preview.src = String(reader.result); preview.hidden = false; });
    reader.readAsDataURL(chosen);
    status.textContent = 'It’s uploaded when you post. Describe it below first.';
  });

  form.addEventListener('submit', async (event) => {
    const chosen = file.files?.[0];
    if (!chosen || uploaded === chosen) return;
    event.preventDefault();
    // Library images are public on the site, so an NSFW post never uploads one (the server refuses it too).
    if (form.querySelector('[name="nsfw"]')?.checked) { status.textContent = 'An NSFW image can’t go into your media library, because its address on your site is public. Use an image hosted elsewhere, or untick NSFW.'; return; }
    const submitter = event.submitter;
    if (!alt.value.trim()) { status.textContent = 'Describe the image (its alt text) before posting.'; alt.focus(); return; }
    try {
      status.textContent = 'Preparing the image…';
      const {original, variants} = await prepare(chosen, widths, max);
      status.textContent = 'Uploading the image…';
      const body = new FormData();
      body.append('original', original, chosen.name);
      for (const variant of variants) body.append('variant', variant, `${chosen.name}.webp`);
      body.append('name', chosen.name);
      body.append('alt', alt.value.trim());
      const response = await fetch('/admin/api/media/upload', {method: 'POST', headers: {'x-csrf-token': csrf}, body, credentials: 'same-origin'});
      const answer = await response.json().catch(() => null);
      if (!response.ok || !answer?.ok || !/^[0-9a-f]{64}$/.test(answer.hash ?? '')) throw new Error(answer?.error ?? `The console answered ${response.status}.`);
      image.value = `${SITE}/media/${answer.hash}`;
      uploaded = chosen;
      status.textContent = answer.created ? 'Uploaded. Posting…' : 'That image was already in your library. Posting…';
      form.requestSubmit(submitter);
    } catch (error) {
      status.textContent = `The image wasn’t uploaded: ${error.message}`;
    }
  });
}
