// The platform links registry (src/data/links.json): what the console's Platform links page edits
// and what tools/apply-links.mjs rewrites across the built site.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyLinks, bareAddress, changedLinks } from '../worker/src/link-registry.js';
import { applyRecordChange, readRecordForm, recordProblems } from '../worker/src/records.js';
import { applyLinksToBuild } from './apply-links.mjs';

const registry = JSON.parse(await fs.readFile(new URL('../src/data/links.json', import.meta.url), 'utf8'));

test('the committed registry passes the records checks', () => {
  assert.deepEqual(recordProblems('links', registry), []);
  assert.ok(registry.some((entry) => entry.id === 'discord-invite'));
});

test('every original address is still written somewhere in the sources, so the registry can reach it', async () => {
  const roots = ['src', 'public'].map((name) => new URL(`../${name}/`, import.meta.url));
  const texts = [];
  const walk = async (directory) => {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) { if (!['social-cache', 'video-thumbs', 'images', 'fonts', 'responsive-media'].includes(entry.name)) await walk(full); }
      else if (/\.(?:html|md|txt|json|ts|js|astro|xml)$/.test(entry.name) && !full.endsWith('links.json')) texts.push(await fs.readFile(full, 'utf8'));
    }
  };
  for (const root of roots) await walk(fileURLToPath(root));
  const all = texts.join('\n');
  for (const entry of registry) assert.ok(all.includes(bareAddress(entry.original)), `${entry.id}: ${entry.original} appears nowhere in src/ or public/; update or remove its entry`);
});

test('a changed address is rewritten in every form, and nothing that merely starts with it', () => {
  const changed = changedLinks([
    { id: 'x', original: 'https://x.com/akasammythepup', current: 'https://x.com/newname' },
    { id: 't', original: 'https://www.tiktok.com/@akasammythepuppy', current: 'https://www.tiktok.com/@renamed' },
    { id: 'same', original: 'https://kick.com/akasammythepuppy', current: 'https://kick.com/akasammythepuppy/' }
  ]);
  assert.equal(changed.length, 2, 'a trailing slash alone is no change');
  const { text, count } = applyLinks('<a href="https://x.com/akasammythepup">x.com/akasammythepup</a> https://x.com/akasammythepuppy https://max.com/akasammythepup "https://www.tiktok.com/@akasammythepuppy/video/1" www.tiktok.com/@akasammythepuppy.', changed);
  assert.equal(text, '<a href="https://x.com/newname">x.com/newname</a> https://x.com/akasammythepuppy https://max.com/akasammythepup "https://www.tiktok.com/@renamed/video/1" tiktok.com/@renamed.');
  assert.equal(count, 4);
});

test('the console changes only the current address, and refuses one another link uses', () => {
  const data = [{ id: 'a', label: 'A', original: 'https://a.example/x', current: 'https://a.example/x' }, { id: 'b', label: 'B', original: 'https://b.example/y', current: 'https://b.example/y' }];
  const { value } = readRecordForm('links', (name) => ({ current: 'https://a.example/new/' })[name] ?? '');
  const saved = applyRecordChange('links', data, { action: 'save', id: 'a', value });
  assert.equal(saved.data[0].current, 'https://a.example/new');
  assert.equal(saved.data[0].original, 'https://a.example/x');
  assert.ok(applyRecordChange('links', data, { action: 'save', id: 'a', value: { current: 'https://b.example/y' } }).errors);
  assert.ok(applyRecordChange('links', data, { action: 'delete', id: 'a' }).error);
  assert.ok(applyRecordChange('links', data, { action: 'save', id: '', value }).error, 'no new links from the console');
  assert.ok(readRecordForm('links', () => 'http://insecure.example').errors);
});

test('the build step rewrites the built files and leaves them alone when nothing changed', async () => {
  const dist = await fs.mkdtemp(path.join(os.tmpdir(), 'links-'));
  await fs.mkdir(path.join(dist, 'about'));
  await fs.writeFile(path.join(dist, 'about', 'index.html'), '<a href="https://discord.gg/9F5WjyaArC">Join</a>');
  await fs.writeFile(path.join(dist, 'llms.txt'), 'Discord: https://discord.gg/9F5WjyaArC');
  await fs.writeFile(path.join(dist, 'image.png'), 'https://discord.gg/9F5WjyaArC');
  const unchanged = await applyLinksToBuild({ dist, registry });
  assert.equal(unchanged.files, 0);
  const moved = registry.map((entry) => entry.id === 'discord-invite' ? { ...entry, current: 'https://discord.gg/newinvite' } : entry);
  const result = await applyLinksToBuild({ dist, registry: moved });
  assert.deepEqual([result.files, result.replacements], [2, 2]);
  assert.match(await fs.readFile(path.join(dist, 'llms.txt'), 'utf8'), /discord\.gg\/newinvite/);
  assert.match(await fs.readFile(path.join(dist, 'image.png'), 'utf8'), /9F5WjyaArC/, 'binary files are not touched');
});
