// Generate only the explicitly selected homepage assets from tracked originals, after Astro
// has copied them to dist. No external image service and no changes to the source images.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const root = path.resolve(import.meta.dirname, '..');
const images = path.join(root, 'dist/assets/images');
const specs = [
  ['scene-hero-portrait', 'scene-hero-portrait.webp', [450, 520, 600], []],
  ['sammy-hero', 'sammy-hero-1920.webp', [768, 1280, 1536, 1800], []],
  ['scene-about', 'scene-about.webp', [420, 480, 600, 756, 900], []],
  ['scene-live', 'scene-live.webp', [420, 600, 720], [420, 600]],
  ['scene-community', 'scene-community.webp', [420, 600, 900], [420, 600]]
];
for (const [name, filename, avifWidths, webpWidths] of specs) {
  const input = path.join(images, filename);
  const metadata = await sharp(input).metadata();
  for (const [format, widths, quality] of [['avif', avifWidths, ['scene-hero-portrait', 'sammy-hero', 'scene-about'].includes(name) ? 48 : 52], ['webp', webpWidths, 78]]) {
    for (const width of widths) {
      if (width > metadata.width || metadata.pages > 1) throw new Error('Unexpected source dimensions: ' + filename);
      const dest = path.join(images, name + '-cwv-' + width + '.' + format);
      await sharp(input).resize({ width, withoutEnlargement: true })[format]({ quality, effort: 5 }).toFile(dest);
      console.log('[cwv-image]', path.basename(dest), (await fs.stat(dest)).size);
    }
  }
}
const version = '6.2.3';
const require = createRequire(import.meta.url);
const libRoot = path.resolve(path.dirname(require.resolve('web-vitals')), '..');
const manifest = JSON.parse(await fs.readFile(path.join(libRoot, 'package.json'), 'utf8'));
if (manifest.version !== version) throw new Error('Unexpected web-vitals version');
const vendor = path.join(root, 'dist/assets/vendor/web-vitals', version);
await fs.mkdir(vendor, { recursive: true });
await build({
  absWorkingDir: root,
  stdin: { contents: "export { onCLS, onINP, onLCP } from 'web-vitals';", resolveDir: root },
  bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'inline',
  outfile: path.join(vendor, 'web-vitals.js')
});
await fs.copyFile(path.join(libRoot, 'LICENSE'), path.join(vendor, 'LICENSE'));

