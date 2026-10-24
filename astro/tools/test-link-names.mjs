// Every link and image in the build must have an accessible name.
//
// This replaces the older rule that required a `title` attribute on every anchor and image. That
// rule was satisfied by post-build injection which copied the visible link text into `title`:
// 1,316 of 1,360 anchor titles were exact duplicates of their own link text. A title is not an
// accessible name — it is a tooltip no keyboard or touch user can reach — so this test checks the
// name itself: the link's text, an aria-label, or the alt text of an image inside it.
//
// It also holds the line against the injection coming back, by failing when a title merely repeats
// the name it sits on.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { htmlFiles } from './optimize-delivery.mjs';

const dist = path.resolve(import.meta.dirname, '..', 'dist');

const attribute = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'))?.[1] ?? '';
// A link deliberately removed from the accessibility tree does not need a name. The media-kit
// social cards wrap their whole body in one named link and mark the inner duplicate link
// aria-hidden with tabindex="-1", which is correct.
const isHiddenFromAssistiveTech = (attrs) => /\baria-hidden="true"/i.test(attrs);
const plain = (html) => html
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/[↗←→↓]+$/u, '')
  .trim();

const documents = [];
for (const file of await htmlFiles(dist)) {
  documents.push({ file: path.relative(dist, file), html: await fs.readFile(file, 'utf8') });
}

test('the build produced documents to check', () => {
  assert.ok(documents.length > 0, 'run npm run build first');
});

for (const { file, html } of documents) {
  test(`${file}: every link has an accessible name`, () => {
    const unnamed = [];
    for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const [, attrs, inner] = match;
      if (isHiddenFromAssistiveTech(attrs)) continue;
      const image = inner.match(/<img\b[^>]*>/i)?.[0] ?? '';
      const name = attribute(attrs, 'aria-label').trim() || plain(inner) || attribute(image, 'alt').trim();
      if (!name) unnamed.push(attribute(attrs, 'href') || match[0].slice(0, 80));
    }
    assert.deepEqual(unnamed, [], `links with no accessible name in ${file}`);
  });

  test(`${file}: every meaningful image has alt text`, () => {
    const missing = [];
    for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
      if (/\baria-hidden="true"/i.test(tag) || /\brole="presentation"/i.test(tag)) continue;
      if (!/\balt="/i.test(tag)) missing.push(attribute(tag, 'src'));
    }
    assert.deepEqual(missing, [], `images without an alt attribute in ${file}`);
  });

  test(`${file}: no image title merely repeats its own alt text`, () => {
    const redundant = [];
    for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
      const title = attribute(tag, 'title').trim();
      const alt = attribute(tag, 'alt').trim();
      if (title && alt && title === alt) redundant.push(attribute(tag, 'src'));
    }
    assert.deepEqual(redundant, [], `image title(s) in ${file} repeat their own alt text and only add a tooltip`);
  });

  test(`${file}: no title attribute merely repeats its own accessible name`, () => {
    const redundant = [];
    for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const [, attrs, inner] = match;
      const title = attribute(attrs, 'title').trim();
      if (!title || isHiddenFromAssistiveTech(attrs)) continue;
      const image = inner.match(/<img\b[^>]*>/i)?.[0] ?? '';
      const name = attribute(attrs, 'aria-label').trim() || plain(inner) || attribute(image, 'alt').trim();
      if (name && title === name) redundant.push({ href: attribute(attrs, 'href'), title });
    }
    assert.deepEqual(
      redundant,
      [],
      `${redundant.length} anchor title(s) in ${file} duplicate their own accessible name; ` +
      'an accessible name belongs in the text or aria-label, not in a tooltip'
    );
  });
}
