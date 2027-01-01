// The addresses tools/submit-indexnow.mjs announces, against the entries and the sitemap.
//
// It once built a blog or changelog address from the file name, date included, while pages are built
// at the entry's slug, so search engines were sent addresses that answered 404. The script runs here
// as the workflow runs it, in its dry-run mode, which lists addresses and sends nothing.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { entryRoute } from './lib/entry-route.mjs';
import { archiveNoindex } from '../src/lib/search-inventory.mjs';
import { MOVED_PATHS, datedEntryTarget } from '../worker/src/site-paths.js';

const root = path.resolve(import.meta.dirname, '..');
const SITE = 'https://akasammythepuppy.me';
// The last day entries were announced at their file names; later ones never had a dated address.
const LAST_DATED = '2026-12-29';

const entries = [];
for (const section of ['blog', 'changelog']) {
  const directory = path.join(root, 'src/content', section);
  for (const name of (await fs.readdir(directory)).filter((file) => file.endsWith('.md'))) {
    entries.push({section, name, route: entryRoute(section, name, await fs.readFile(path.join(directory, name), 'utf8'))});
  }
}
const published = entries.filter((entry) => entry.route);

function announced(files) {
  const output = execFileSync(process.execPath, [path.join(root, 'tools/submit-indexnow.mjs')], {
    encoding: 'utf8',
    env: {...process.env, INDEXNOW_DRY_RUN: '1', INDEXNOW_BYPASS_PAUSE: '1', INDEXNOW_FORCE_BASELINE: '0', INDEXNOW_CHANGED_FILES: files.join('\n')}
  });
  return output.split(/\r?\n/).filter((line) => line.startsWith(`${SITE}/`));
}
const source = ({section, name}) => `astro/src/content/${section}/${name}`;

test('every changed entry is announced at its own page, and only if search may list it', () => {
  assert.ok(published.length > 100, `only ${published.length} published entries were read`);
  const expected = new Set(published.map((entry) => entry.route).filter((route) => !archiveNoindex(route)));
  for (const section of new Set(published.map((entry) => entry.section))) expected.add(`/${section}/`);
  assert.deepEqual(announced(entries.map(source)).sort(), [...expected].map((route) => SITE + route).sort());
});

test('every announced entry address is in the sitemap', async () => {
  const sitemap = await fs.readFile(path.join(root, 'public/sitemap.xml'), 'utf8');
  for (const address of announced(entries.map(source))) assert.ok(sitemap.includes(`<loc>${address}</loc>`), `${address} is not in the sitemap`);
});

test('a draft or a deleted entry announces no page of its own', () => {
  assert.equal(entryRoute('blog', '2026-12-29-later.md', '---\ntitle: Later\nslug: later\ndraft: true\n---\n'), null);
  assert.deepEqual(announced(['astro/src/content/blog/2026-01-01-never-existed.md']), [`${SITE}/blog/`]);
});

test('every address announced with its date leads to the right page', () => {
  for (const {section, name, route} of published) {
    const [, date] = name.match(/^(\d{4}-\d{2}-\d{2})-/) ?? [];
    if (!date || date > LAST_DATED) continue;
    const dated = `/${section}/${name.replace(/\.md$/, '')}/`;
    if (dated === route) continue;
    const target = MOVED_PATHS.get(dated) ?? datedEntryTarget(new URL(dated, SITE))?.pathname;
    assert.equal(target, route, `${dated} must lead to ${route}; add it to MOVED_PATHS`);
  }
});
