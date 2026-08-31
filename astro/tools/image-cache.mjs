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

export async function optimizeImageBuffer(buffer, options = {}) {
  const maxWidth = Number(options.maxWidth) || 960;
  const maxHeight = Number(options.maxHeight) || 960;
  const quality = Number(options.quality) || 80;
  const pipeline = sharp(buffer, {
    animated: false,
    failOn: 'error',
    limitInputPixels: MAX_INPUT_PIXELS
  })
    .rotate()
    .resize({
      width: maxWidth,
      height: maxHeight,
      fit: 'inside',
      withoutEnlargement: true
    })
    .webp({
      quality,
      alphaQuality: 90,
      effort: 4,
      smartSubsample: true
    });

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  if (!info.width || !info.height) throw new Error('optimized image has no dimensions');
  return { data, width: info.width, height: info.height };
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
