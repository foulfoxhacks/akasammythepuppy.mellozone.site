// The Media library's upload form. Each chosen image is checked by its first bytes, drawn through a
// canvas (which leaves its camera and location data behind, and turns it the way the camera meant),
// re-encoded in its own format, and sent with smaller WebP copies made the same way. Variants are
// made here because the site uses no Queues or paid image transforms (admin/README.md). The server
// checks everything again (astro/worker/src/media.js); this only saves a wasted upload.

const form = document.querySelector('[data-media-upload]');

const sniff = (b) => {
  const text = (start, length) => String.fromCharCode(...b.subarray(start, start + length));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && text(1, 3) === 'PNG') return 'image/png';
  if (/^GIF8[79]a$/.test(text(0, 6))) return 'image/gif';
  if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') return 'image/webp';
  if (text(4, 4) === 'ftyp' && /avi[fs]/.test(text(8, 24))) return 'image/avif';
  if (/^\s*(<\?xml|<svg|<!doctype svg)/i.test(new TextDecoder().decode(b))) return 'image/svg+xml';
  return null;
};

const size = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function encode(bitmap, width, type, quality) {
  const height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function prepare(file, widths, max) {
  const type = sniff(new Uint8Array(await file.slice(0, 64).arrayBuffer()));
  if (type === 'image/svg+xml') throw new Error('SVG files can carry script, so they aren’t taken.');
  if (!type) throw new Error('It isn’t a JPEG, PNG, WebP, AVIF or GIF image.');
  if (file.size > max) throw new Error(`It is ${size(file.size)}. The most is ${size(max)}.`);
  // A GIF is sent as it is, so an animation keeps moving: GIF has no camera or location block.
  if (type === 'image/gif') return {original: file, variants: [], note: 'GIFs keep their animation, so no smaller copies are made.'};
  const bitmap = await createImageBitmap(file, {imageOrientation: 'from-image'});
  try {
    let original = await encode(bitmap, bitmap.width, type, 0.92);
    let note = '';
    // Few browsers can write AVIF; WebP keeps its quality and transparency.
    if (original?.type !== type && type === 'image/avif') {
      original = await encode(bitmap, bitmap.width, 'image/webp', 0.9);
      note = 'This browser can’t write AVIF, so it was stored as WebP.';
    }
    if (!original || (original.type !== type && !note)) throw new Error('This browser couldn’t re-encode it. Try another browser.');
    if (original.size > max) throw new Error(`Re-encoded, it is ${size(original.size)}. The most is ${size(max)}.`);
    const variants = [];
    for (const width of widths.filter((value) => value < bitmap.width)) {
      const variant = await encode(bitmap, width, 'image/webp', 0.82);
      if (variant?.type !== 'image/webp') { note = `${note} This browser can’t write WebP, so no smaller copies were made.`.trim(); break; }
      variants.push(variant);
    }
    return {original, variants, note};
  } finally {
    bitmap.close();
  }
}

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
