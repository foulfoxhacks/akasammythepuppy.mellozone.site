#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const outputDirectory = path.join(dist, 'assets/responsive-media');
const cacheDirectory = path.join(root, '.astro/media-cache');
const options = { failOn: 'error', limitInputPixels: 40_000_000 };
const encoding = { quality: 85, alphaQuality: 100, effort: 5, smartSubsample: true };

export function requestedWidths(value) {
  const widths = [...new Set(String(value).split(',').map(Number))].sort((a, b) => a - b);
  if (!widths.length || widths.length > 4 || widths.some(w => !Number.isInteger(w) || w < 32 || w > 4096)) throw new Error('Choose 1–4 integer media widths between 32 and 4096');
  return widths;
}

export function localImage(src, directory) {
  if (!/^\/assets\/images\/[A-Za-z0-9_./-]+\.(?:png|jpe?g|webp)$/i.test(src) || src.split('/').includes('..')) throw new Error(`Responsive media must be a local raster image: ${src}`);
  const resolved = path.resolve(directory, `.${src}`);
  if (!resolved.startsWith(`${path.resolve(directory)}${path.sep}`)) throw new Error('Media path outside build');
  return resolved;
}

export function canResize(metadata) {
  return ['jpeg', 'png', 'webp'].includes(metadata.format) && metadata.width > 0 && metadata.height > 0 && !(metadata.pages > 1) && !(metadata.orientation > 1);
}

export async function variant(buffer, width) {
  const metadata = await sharp(buffer, options).metadata();
  if (!canResize(metadata) || width >= metadata.width) return null;
  const { data, info } = await sharp(buffer, options).resize({ width, withoutEnlargement: true }).webp(encoding).toBuffer({ resolveWithObject: true });
  return data.length < buffer.length ? { data, width: info.width, height: info.height } : null;
}

const attr = (tag, name) => tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1];
async function files(directory) {
  const result = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await files(full));
    else if (entry.name.endsWith('.html')) result.push(full);
  }
  return result;
}

async function main() {
  await fs.mkdir(outputDirectory, { recursive: true });
  await fs.mkdir(cacheDirectory, { recursive: true });
  const report = [];
  for (const file of await files(dist)) {
    let html = await fs.readFile(file, 'utf8');
    for (const [tag] of html.matchAll(/<img\b[^>]*\bdata-media-widths=["'][^"']+["'][^>]*>/gi)) {
      const src = attr(tag, 'src');
      if (!attr(tag, 'sizes') || attr(tag, 'srcset')) throw new Error(`Opt-in image needs sizes and must not already have srcset: ${src}`);
      const buffer = await fs.readFile(localImage(src, dist));
      const metadata = await sharp(buffer, options).metadata();
      if (!canResize(metadata)) { report.push({ src, skipped: 'animated, oriented, or unsupported source' }); continue; }
      const candidates = [];
      for (const width of requestedWidths(attr(tag, 'data-media-widths'))) {
        if (width >= metadata.width) continue;
        const hash = createHash('sha256').update(buffer).update(JSON.stringify({ width, encoding, versions: sharp.versions })).digest('hex').slice(0, 20);
        const name = `${hash}-${width}.webp`;
        const cached = path.join(cacheDirectory, name);
        let data;
        try { data = await fs.readFile(cached); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        if (!data) {
          const resized = await variant(buffer, width);
          if (!resized) continue;
          data = resized.data;
          await fs.writeFile(cached, data);
        }
        if (data.length >= buffer.length) continue;
        await fs.writeFile(path.join(outputDirectory, name), data);
        candidates.push({ src: `/assets/responsive-media/${name}`, width, bytes: data.length });
      }
      if (candidates.length) {
        const srcset = [...candidates.map(c => `${c.src} ${c.width}w`), `${src} ${metadata.width}w`].join(', ');
        html = html.replace(tag, tag.replace(/\sdata-media-widths=["'][^"']+["']/, '').replace(/\s*\/?>(?=$)/, ` srcset="${srcset}"/>`));
      }
      report.push({ page: path.relative(dist, file), src, originalBytes: buffer.length, candidates });
    }
    await fs.writeFile(file, html);
  }
  await fs.writeFile(path.join(root, '.astro/media-report.json'), JSON.stringify(report, null, 2));
  console.log(`[responsive-media] ${report.length} opted-in image(s); originals retained, no browser handler`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
