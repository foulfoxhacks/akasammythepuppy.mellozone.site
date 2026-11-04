import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

const read = file => fs.readFile(new URL('../' + file, import.meta.url), 'utf8');
const SITE = 'https://akasammythepuppy.me';
const PERSON = SITE + '/#sammy';
const USER = 'https://en.wikifur.com/wiki/User:Akasammythepuppy';
const DRAFT = USER + '/Sammy_The_Femboy_Puppy';
const graph = html => JSON.parse(html.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)[1])['@graph'];
const section = (html, id) => html.match(new RegExp('<section\\b[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)</section>'))?.[1];
const links = html => [...html.matchAll(/<a\b[^>]*>/g)].map(([tag]) => ({
  href: tag.match(/href="([^"]+)"/)?.[1],
  rel: (tag.match(/rel="([^"]+)"/)?.[1] || '').split(/\s+/),
}));
const official = [
  'https://github.com/foulfoxhacks', 'https://www.tiktok.com/@akasammythepuppy',
  'https://www.youtube.com/@akasammythepuppy', 'https://www.twitch.tv/akasammythepuppy',
  'https://bsky.app/profile/akasammythepuppy.me', 'https://x.com/akasammythepup',
  'https://vrchat.com/home/user/usr_bd9e07ff-9706-42ca-9715-1cb5a76e3c72', USER,
].sort();

test('press and about reference the same Person from their ProfilePage', async () => {
  for (const route of ['press', 'about']) {
    const html = await read(`dist/${route}/index.html`), nodes = graph(html);
    const page = nodes.find(n => n.url === `${SITE}/${route}/` && n['@type'] === 'ProfilePage');
    const person = nodes.find(n => n['@id'] === PERSON);
    assert.equal(page['@type'], 'ProfilePage');
    assert.equal(page.mainEntity['@id'], PERSON);
    assert.equal(person['@type'], 'Person');
    assert.equal(person.name, 'Sammy The Femboy Puppy');
    for (const alias of ['AKASammyThePuppy', 'Sammy The Puppy', 'Sammy The Foxxo']) assert.ok(person.alternateName.includes(alias));
    if (route === 'press') assert.match(html, /<body\b[^>]*itemtype="https:\/\/schema.org\/ProfilePage"/);
  }
});

test('press sameAs matches only the visible confirmed official profiles', async () => {
  const html = await read('dist/press/index.html'), person = graph(html).find(n => n['@id'] === PERSON);
  const visible = links(section(html, 'official-profiles')).filter(a => a.rel.includes('me')).map(a => a.href).sort();
  assert.deepEqual([...person.sameAs].sort(), official);
  assert.deepEqual(visible, official);
  assert.equal(new Set(person.sameAs).size, official.length);
});

test('WikiFur draft remains a labeled work about Sammy, not identity or independent coverage', async () => {
  const html = await read('dist/press/index.html'), person = graph(html).find(n => n['@id'] === PERSON);
  const source = section(html, 'source-references');
  assert.equal(person.subjectOf.url, DRAFT);
  assert.equal(person.subjectOf.creativeWorkStatus, 'Draft');
  assert.equal(person.subjectOf.about['@id'], PERSON);
  assert.ok(!person.sameAs.includes(DRAFT));
  assert.ok(links(source).some(a => a.href === DRAFT && !a.rel.includes('me')));
  assert.match(source, /self-published draft material, not independent press coverage or a mainspace encyclopedia article/);
  assert.match(source, /affiliated community/);
  assert.ok(links(source).some(a => a.href === 'https://mellozone.site/about'));
  const markdown = await read('dist/press.md');
  for (const url of [USER, DRAFT, 'https://mellozone.site/about']) assert.ok(markdown.includes(url));
  assert.match(markdown, /self-published draft material, not independent press coverage or a mainspace encyclopedia article/);
});

test('press retains the approved bios and exact original media downloads', async () => {
  const html = await read('dist/press/index.html');
  for (const [id, tag, hash] of [
    ['quick-bio-copy', 'p', '2595f4b51db860550858d5ed5b412de18acd4a9ead32a2ca86ca8d84c155dfbc'],
    ['full-bio-copy', 'div', '10825c040cb4797f5beac9d034af3f1e9d979da0b6203dd50e92ff54760e2178'],
  ]) {
    const copy = html.match(new RegExp('<' + tag + '[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)</' + tag + '>'))[1]
      .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    assert.equal(createHash('sha256').update(copy).digest('hex'), hash, id);
    assert.ok((await read('dist/press.md')).replace(/\s+/g, ' ').includes(copy));
  }
  const downloads = [...html.matchAll(/<a\b[^>]*\bdownload(?:="[^"]*")?[^>]*>/g)].map(([tag]) => tag.match(/href="([^"]+)"/)[1]).sort();
  assert.deepEqual(downloads, ['/assets/images/portfolio/marshmello-masc-01.webp', '/assets/images/profile-sammy-4x3.jpg', '/assets/images/site-logo-512.webp', '/assets/images/profile-sammy-16x9.jpg'].sort());
});

test('all five press project references retain guide and repository destinations', async () => {
  const html = section(await read('dist/press/index.html'), 'projects');
  // The press kit lists these five on purpose; a new project joins it only when its copy is written.
  const listed = ['seo-index-variscripts', 'pearconnect', 'tikcord', 'unitycord', 'rank-math-nextjs'];
  const projects = JSON.parse(await read('src/data/projects.json')).filter(project => listed.includes(project.slug));
  assert.equal(projects.length, listed.length);
  const destinations = new Set(links(html).map(a => a.href));
  assert.ok(destinations.has('/projects/'));
  const markdown = await read('dist/press.md');
  for (const project of projects) {
    assert.ok(destinations.has(`https://foulfoxhacks.dev/tools/${project.slug}/`));
    assert.ok(destinations.has(project.repository));
    assert.ok(markdown.includes(`https://foulfoxhacks.dev/tools/${project.slug}/`));
    assert.ok(markdown.includes(project.repository));
  }
});
