import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const MAX_INPUT_PIXELS = 40_000_000;

export async function imageMetadata(file) {
  const metadata = await sharp(file, {
    animated: false,
    failOn: 'error',
    limitInputPixels: MAX_INPUT_PIXELS
  }).metadata();
  return {
    width: Number(metadata.width) || null,
    height: Number(metadata.height) || null,
    format: metadata.format || null
  };
}

// The release audit (tools/audit.py) refuses a cached preview over 300 KB. A busy photo can still
// be larger at 960px and quality 80, so the encoder steps quality down, then the size, until the
// file fits, and throws when even the smallest try doesn't: callers then drop the image.
export const MAX_PREVIEW_BYTES = 300_000;
const MIN_QUALITY = 50;
const MIN_EDGE = 320;

async function encode(buffer, width, height, quality) {
  const { data, info } = await sharp(buffer, {
    animated: false,
    failOn: 'error',
    limitInputPixels: MAX_INPUT_PIXELS
  })
    .rotate()
    .resize({ width, height, fit: 'inside', withoutEnlargement: true })
    .webp({ quality, alphaQuality: 90, effort: 4, smartSubsample: true })
    .toBuffer({ resolveWithObject: true });
  if (!info.width || !info.height) throw new Error('optimized image has no dimensions');
  return { data, width: info.width, height: info.height };
}

export async function optimizeImageBuffer(buffer, options = {}) {
  let width = Number(options.maxWidth) || 960;
  let height = Number(options.maxHeight) || 960;
  let quality = Number(options.quality) || 80;
  const maxBytes = options.maxBytes === Infinity ? Infinity : Number(options.maxBytes) || MAX_PREVIEW_BYTES;
  for (;;) {
    const result = await encode(buffer, width, height, quality);
    if (result.data.length <= maxBytes) return result;
    if (quality > MIN_QUALITY) quality = Math.max(MIN_QUALITY, quality - 10);
    else if (Math.min(result.width, result.height) > MIN_EDGE) {
      width = Math.max(1, Math.round(result.width * 0.8));
      height = Math.max(1, Math.round(result.height * 0.8));
    } else throw new Error(`optimized image is ${result.data.length} bytes, over the ${maxBytes}-byte budget`);
  }
}

export async function writeOptimizedCacheImage(buffer, options) {
  const optimized = await optimizeImageBuffer(buffer, options);
  const digest = crypto.createHash('sha256').update(optimized.data).digest('hex').slice(0, 18);
  const filename = `${options.filenamePrefix}-${digest}.webp`;
  const destination = path.join(options.directory, filename);
  await fs.writeFile(destination, optimized.data);
  return {
    image: `${options.publicPrefix}${filename}`,
    imageWidth: optimized.width,
    imageHeight: optimized.height,
    bytes: optimized.data.length
  };
}
