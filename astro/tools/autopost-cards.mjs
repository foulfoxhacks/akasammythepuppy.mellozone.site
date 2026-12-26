#!/usr/bin/env node
// Photo cards for Autopost's TikTok posts. TikTok has no text posts, so each post that lists
// "tiktok" is sent as a one-photo post: this card (the post's words, large, on Sammy's colours)
// with the full text and hashtags as the caption.
//
// Writes public/autopost/<post id>.jpg, 1080×1920, for every TikTok post that has no card yet. An
// existing card is never redrawn, so a machine with other fonts (Workers Builds, CI) can't change
// what was reviewed; delete a card to redraw it. `--check` fails when a TikTok post has no card.
// TikTok pulls the card from akasammythepuppy.me/autopost/, a URL prefix verified in the TikTok
// developer portal (worker/src/autopost.js).

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWeeks } from './autopost-queue.mjs';
import { TEST_POST, cardName, forPlatform } from '../worker/src/autopost-rules.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CARDS_DIR = path.join(ROOT, 'public', 'autopost');
const WIDTH = 1080;
const HEIGHT = 1920;
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const tiktokPosts = (weeks) => weeks.flatMap((week) => week.posts.filter((post) => (post.platforms ?? week.platforms ?? ['bluesky']).includes('tiktok')).map((post) => forPlatform(post, 'tiktok')));
export const cardFile = (post) => path.join(CARDS_DIR, cardName(post));

/** Draws one card: the post's text centred on a dark purple-to-pink gradient, handle at the foot. */
export async function drawCard(post) {
  const { default: sharp } = await import('sharp');
  const text = post.text.replace(/https:\/\/\S+/g, '').trim();
  const size = text.length > 180 ? 52 : text.length > 110 ? 62 : 74;
  const words = await sharp({text: {text: `<span foreground="#ffffff" font_weight="bold">${escape(text)}</span>`, font: `Inter ${size}`, width: WIDTH - 200, align: 'centre', rgba: true, dpi: 72, spacing: Math.round(size * 0.35)}}).png().toBuffer();
  const handle = await sharp({text: {text: '<span foreground="#ffd6f0">@akasammythepuppy 🐾</span>', font: 'Inter 44', rgba: true, dpi: 72}}).png().toBuffer();
  const [wordsMeta, handleMeta] = await Promise.all([sharp(words).metadata(), sharp(handle).metadata()]);
  const background = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b1036"/><stop offset="0.6" stop-color="#3a1452"/><stop offset="1" stop-color="#7a1f5c"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <rect x="60" y="60" width="${WIDTH - 120}" height="${HEIGHT - 120}" rx="48" fill="none" stroke="#ff8fd1" stroke-opacity="0.35" stroke-width="4"/>
  </svg>`);
  return sharp(background).composite([
    {input: words, left: Math.round((WIDTH - wordsMeta.width) / 2), top: Math.max(160, Math.round((HEIGHT - wordsMeta.height) / 2) - 60)},
    {input: handle, left: Math.round((WIDTH - handleMeta.width) / 2), top: HEIGHT - 220}
  ]).jpeg({quality: 88, mozjpeg: true}).toBuffer();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {weeks, problems} = await readWeeks();
  if (problems.length) { for (const problem of problems) console.error(`[autopost-cards] ${problem}`); process.exit(1); }
  // The console's test post goes to TikTok too, so its card is always drawn.
  const posts = [...tiktokPosts(weeks), TEST_POST];
  const missing = [];
  for (const post of posts) {
    try { await fs.access(cardFile(post)); } catch { missing.push(post); }
  }
  if (process.argv.includes('--check')) {
    // A week changed in the console has no card for a new or edited TikTok post: the build draws it
    // (prebuild) before the site deploys, so this only reports it. Run the tool and commit the card
    // to review it first.
    if (missing.length) console.log(`[autopost-cards] the build will draw ${missing.length} card${missing.length === 1 ? '' : 's'}: ${missing.map((post) => post.id).join(', ')}`);
    else console.log(`[autopost-cards] ${posts.length} TikTok card${posts.length === 1 ? '' : 's'} present`);
  } else {
    await fs.mkdir(CARDS_DIR, {recursive: true});
    for (const post of missing) await fs.writeFile(cardFile(post), await drawCard(post));
    console.log(`[autopost-cards] ${posts.length} TikTok cards, ${missing.length} drawn`);
  }
}
