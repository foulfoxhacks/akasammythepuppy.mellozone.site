#!/usr/bin/env node
// Wide crops of the home page's portrait scene photos, for tablets and phones.
//
// Below 64rem each split section shows its photo as a band about twice as wide as it is tall
// (src/styles/site-home-v19.css), cropped with object-fit: cover around the section's --focus-y.
// The browser was downloading the whole 900 x 1600 portrait to show its middle strip. These are
// the same photos, cut to that strip ahead of time, at the same focus, so a phone downloads a
// fraction of the bytes and sees the same picture. home.html offers them in a <picture> source for
// (max-width: 64rem); wider screens keep the full portrait.
//
// Run after changing a scene photo or a section's --focus-y:
//   node tools/build-scene-bands.mjs
// The output is committed under public/assets/images/, like the other scene images.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const images = path.join(root, 'public/assets/images');

// Source photo, and the vertical focus of its 2:1 strip. Usually the section's --focus-y in
// site-home-v19.css; the live photo's 38% suits the near-portrait desktop frame but cut through
// the face in a 2:1 strip, so its strip starts higher.
export const SCENE_BANDS = [
  { name: 'scene-about', focus: 0.22 },
  { name: 'scene-live', focus: 0.18 },
  { name: 'scene-community', focus: 0.45 }
];
export const BAND_WIDTHS = [640, 900];
const RATIO = 2; // width : height

for (const { name, focus } of SCENE_BANDS) {
  const source = path.join(images, `${name}.webp`);
  const { width, height } = await sharp(source).metadata();
  const bandHeight = Math.round(width / RATIO);
  // object-position: center <focus>% puts that fraction of the spare height above the crop.
  const top = Math.round((height - bandHeight) * focus);
  for (const target of BAND_WIDTHS) {
    const outWidth = Math.min(target, width);
    const output = path.join(images, `${name}-band-${outWidth}.webp`);
    const info = await sharp(source)
      .extract({ left: 0, top, width, height: bandHeight })
      .resize({ width: outWidth, withoutEnlargement: true })
      .webp({ quality: 82, effort: 6, smartSubsample: true })
      .toFile(output);
    console.log(`[scene-bands] ${path.relative(root, output)} ${info.width}x${info.height} ${info.size} bytes`);
  }
}
