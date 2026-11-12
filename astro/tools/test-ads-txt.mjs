// app-ads.txt lives at the root domain, where AdMob's crawler looks for it for the Y2K9 Android
// app, whose store listing names this domain as the developer website. ads.txt authorizes the
// AdSense spaces on this site's blog and changelog pages. Each record names Sammy's Google
// publisher ID as a direct seller. A placeholder must never ship, because Google would then treat
// the real ads as unauthorized.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const GOOGLE_RECORD = /^google\.com, pub-\d{16}, DIRECT, f08c47fec0942fa0$/;
const headers = await fs.readFile(new URL('../public/_headers', import.meta.url), 'utf8');

const FILES = ['ads.txt', 'app-ads.txt'];

for (const file of FILES) {
  test(`${file} authorizes Google with a real publisher ID`, async () => {
    const text = await fs.readFile(new URL(`../public/${file}`, import.meta.url), 'utf8');
    const records = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
    assert.ok(records.length > 0, `${file} has no records`);
    for (const record of records) assert.match(record, GOOGLE_RECORD, `${file}: ${record}`);
  });

  test(`${file} is served as plain text and kept out of search`, () => {
    const block = headers.split(/\r?\n\r?\n/).find((part) => part.startsWith(`/${file}\n`) || part.startsWith(`/${file}\r\n`));
    assert.ok(block, `_headers has no /${file} block`);
    assert.match(block, /Content-Type: text\/plain; charset=utf-8/);
    assert.match(block, /X-Robots-Tag: noindex/);
  });
}
