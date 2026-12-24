// One upload from the Media library's script (src/scripts/media-upload.js): the original, already
// re-encoded through the browser's canvas so its camera and location data are gone, and up to three
// smaller WebP copies made there too. multipart/form-data in, JSON out; the CSRF token comes in the
// x-csrf-token header. The checks, the hashes and the storage are the site Worker's own
// (astro/worker/src/media.js): types by their first bytes, no EXIF, GPS or XMP left, content-hash
// keys, and the quota.
import { env } from 'cloudflare:workers';
import { checkUpload, formatBytes, getMedia, mediaSetup, quotaCheck, readQuotaSetting, storeUpload, totalBytes, usedBytes } from '../../../../../../astro/worker/src/media.js';

const refuse = (locals, status, error) => {
  locals.audit = false;
  return Response.json({ error }, { status });
};

const bytesOf = async (value) => (value && typeof value === 'object' && typeof value.arrayBuffer === 'function' ? new Uint8Array(await value.arrayBuffer()) : null);

export async function POST({ request, locals }) {
  const setup = await mediaSetup(env);
  if (!setup.ready) return refuse(locals, 503, `Media storage is not set up yet. Still needed: ${setup.steps.join(' ')}`);
  const form = await request.formData().catch(() => null);
  if (!form) return refuse(locals, 400, 'The upload didn’t arrive as a form. Reload the page and try again.');
  const original = await bytesOf(form.get('original'));
  if (!original) return refuse(locals, 400, 'Choose an image to upload.');
  const variants = [];
  for (const value of form.getAll('variant')) {
    const bytes = await bytesOf(value);
    if (bytes) variants.push(bytes);
  }
  const checked = await checkUpload({ original, variants, name: form.get('name'), alt: form.get('alt') });
  if (checked.error) return refuse(locals, 400, checked.error);
  const upload = checked.value;
  try {
    // An image already stored takes no more room, so it is never refused for the quota.
    if (await getMedia(env.SITE_DB, upload.hash)) {
      locals.audit = false;
      return Response.json({ ok: true, created: false, hash: upload.hash, href: `/admin/media/${upload.hash}`, message: 'That image is already in the library.' });
    }
    const [{ bytes: used }, quota] = await Promise.all([usedBytes(env.SITE_DB), readQuotaSetting(env.SITE_DB)]);
    const fits = quotaCheck(used, totalBytes(upload), quota);
    if (!fits.ok) return refuse(locals, 413, `This would take the library to ${formatBytes(fits.after)}, past its limit of ${formatBytes(quota)}. Delete unused images, or raise the limit under Media storage.`);
    await storeUpload(env, upload, { by: locals.identity.login });
    locals.audit = { action: 'media.upload', target: upload.hash, detail: { name: upload.name, type: upload.type, bytes: totalBytes(upload), variants: upload.variants.map((variant) => variant.width), alt: Boolean(upload.alt) } };
    return Response.json({ ok: true, created: true, hash: upload.hash, href: `/admin/media/${upload.hash}`, message: upload.alt ? 'Uploaded.' : 'Uploaded. Add its alt text before using it.' });
  } catch {
    return refuse(locals, 502, 'The image couldn’t be stored just now. Try again in a minute.');
  }
}
