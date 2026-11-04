#!/usr/bin/env node
// Builds the favicon, app icons and social cards from Sammy's character art.
//
// Everything here comes from one master image, src/assets/brand/sammy-art.webp, which Sammy drew.
// A 16px icon cannot show the whole bust, so tab icons crop tightly to the face, while app icons
// have room for the head and ears. The social cards use only names the site already shows, so
// there is no copy to approve here. Output is committed; run this after changing the art or a card.
//
// Usage: node tools/build-brand-images.mjs   (needs Chrome, for the card layout)

import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const master = path.join(root, 'src/assets/brand/sammy-art.webp');
const images = path.join(root, 'public/assets/images');
const CREAM = '#f9f1e8';
const FACE = { left: 120, top: 170, width: 560, height: 560 };
const HEAD = { left: 60, top: 10, width: 860, height: 860 };

// The cards: file suffix and the label the page already goes by.
const CARDS = [
  ['', 'Sammy The Femboy Puppy'],
  ['about', 'About'],
  ['work', 'Work'],
  ['projects', 'Projects'],
  ['community', 'Community'],
  ['schedule', 'Schedule'],
  ['live', 'Live'],
  ['connect', 'Connect'],
  ['press', 'Press'],
  ['media-kit', 'Media kit'],
  ['blog', 'Blog'],
  ['changelog', 'Changelog']
];

const crop = (area, size) => sharp(master).extract(area).resize(size, size, { kernel: 'lanczos3' });
const roundMask = (size) => Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`);
const tabIcon = async (size) => crop(FACE, size).composite([{ input: roundMask(size), blend: 'dest-in' }]).png({ compressionLevel: 9 }).toBuffer();

// An .ico file is a directory of images, and every current browser accepts PNG entries in one.
function icoFrom(pngs) {
  const header = Buffer.alloc(6 + pngs.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, index) => {
    const entry = 6 + index * 16;
    header[entry] = size % 256;
    header[entry + 1] = size % 256;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map(({ data }) => data)]);
}

async function buildIcons() {
  await fs.writeFile(path.join(images, 'favicon-v9.png'), await tabIcon(96));
  const sizes = [16, 32, 48];
  const pngs = await Promise.all(sizes.map(async (size) => ({ size, data: await tabIcon(size) })));
  await fs.writeFile(path.join(root, 'public/favicon.ico'), icoFrom(pngs));
  // Home screens mask icons themselves and show transparency as black, so these are full squares.
  for (const [file, size] of [['icon-v9-192.png', 192], ['icon-v9-512.png', 512], ['apple-touch-icon-v9.png', 180]]) {
    await crop(HEAD, size).flatten({ background: CREAM }).png({ compressionLevel: 9 }).toFile(path.join(images, file));
  }
  await fs.copyFile(path.join(images, 'apple-touch-icon-v9.png'), path.join(root, 'public/apple-touch-icon.png'));
}

const paw = (x, y, size, rotate, opacity) => `<svg style="position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${size}px;transform:rotate(${rotate}deg);opacity:${opacity}" viewBox="0 0 100 100" fill="#894d3a"><ellipse cx="50" cy="66" rx="25" ry="21"/><ellipse cx="19" cy="42" rx="10.5" ry="14" transform="rotate(-22 19 42)"/><ellipse cx="40" cy="24" rx="10.5" ry="15" transform="rotate(-7 40 24)"/><ellipse cx="62" cy="24" rx="10.5" ry="15" transform="rotate(7 62 24)"/><ellipse cx="82" cy="42" rx="10.5" ry="14" transform="rotate(22 82 42)"/></svg>`;

function cardHtml(art, label) {
  const home = label === 'Sammy The Femboy Puppy';
  const size = home ? 80 : label.length > 8 ? 104 : 124;
  return `<!doctype html><meta charset="utf-8"><style>
  *{box-sizing:border-box}html,body{margin:0}
  body{position:relative;width:1200px;height:630px;overflow:hidden;background:${CREAM};font-family:"Segoe UI",Arial,sans-serif;color:#3a1a10}
  .art{position:absolute;right:-80px;top:-30px;width:690px;-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 9%);mask-image:linear-gradient(90deg,transparent 0,#000 9%)}
  .copy{position:absolute;left:68px;top:0;bottom:0;width:640px;display:flex;flex-direction:column;justify-content:center}
  .kicker{margin:0 0 18px;font-size:27px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#a4502f}
  h1{margin:0;font-size:${size}px;line-height:.98;font-weight:900;letter-spacing:-.035em}
  .name{margin:20px 0 0;font-size:35px;font-weight:800;color:#894d3a}
  .site{align-self:flex-start;margin:34px 0 0;padding:13px 26px;border-radius:999px;background:#c4622d;color:#fff8ef;font-size:27px;font-weight:800;transform:rotate(-2deg)}
  </style>
  ${paw(30, 476, 62, -16, .3)}${paw(112, 548, 48, 12, .24)}${paw(560, 40, 54, 18, .3)}${paw(486, 84, 42, -12, .22)}
  <img class="art" src="${art}" alt="">
  <div class="copy">
    <p class="kicker">AKASammyThePuppy</p>
    <h1>${label}</h1>
    ${home ? '<p class="name">Creator · Streamer · Developer</p>' : '<p class="name">Sammy The Femboy Puppy</p>'}
    <p class="site">akasammythepuppy.me</p>
  </div>`;
}

async function buildCards() {
  const folder = path.join(images, 'social');
  await fs.mkdir(folder, { recursive: true });
  const art = `data:image/webp;base64,${(await fs.readFile(master)).toString('base64')}`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  for (const [suffix, label] of CARDS) {
    await page.setContent(cardHtml(art, label), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const png = await page.screenshot({ type: 'png' });
    const file = path.join(folder, suffix ? `card-v9-${suffix}.jpg` : 'card-v9.jpg');
    const { size } = await sharp(png).jpeg({ quality: 84, mozjpeg: true }).toFile(file);
    console.log(`[brand] ${path.basename(file)} ${Math.round(size / 1024)} KB`);
  }
  await browser.close();
}

await buildIcons();
await buildCards();
console.log('[brand] icons and cards written');
