// Image preparation shared by the Media library's upload form (media-upload.js) and the Feeder's
// composer (feeder-image.js). Each image is checked by its first bytes, drawn through a canvas (which
// leaves its camera and location data behind, and turns it the way the camera meant), re-encoded in
// its own format, and given smaller WebP copies made the same way. The server checks everything
// again (astro/worker/src/media.js); this only saves a wasted upload.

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

export const size = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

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

export async function prepare(file, widths, max) {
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
