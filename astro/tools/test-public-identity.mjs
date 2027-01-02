// What the site may say about who Sammy is and how to reach him.
//
// Public pages name the creator persona only. These checks are allowlists on purpose: a list of
// what must not appear would itself publish it. A new alias or address has to be added here
// deliberately, after Sammy has agreed to it.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '../..');
const ROOTS = ['astro/src', 'astro/public', 'dev/src', 'dev/public', 'gumroad/pages', 'retro-static/site'];
const TEXT = /\.(?:astro|css|html|js|json|md|mjs|svelte|ts|txt|xml)$/;
const ALIASES = new Set(['AKASammyThePuppy', 'Sammy The Puppy', 'Sammy The Foxxo']);
const MAILBOXES = new Set(['contact@akasammythepuppy.me', 'contactus@mellozone.site']);

async function* textFiles(directory) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true }).catch(() => [])) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* textFiles(file);
    else if (TEXT.test(entry.name)) yield file;
  }
}

const files = [];
for (const root of ROOTS) {
  for await (const file of textFiles(path.join(repo, root))) {
    files.push({ name: path.relative(repo, file).replaceAll('\\', '/'), text: await fs.readFile(file, 'utf8') });
  }
}

// Failures name the file only, so a private detail is not repeated in a public CI log.
const report = (found, message) => assert.deepEqual([...new Set(found)], [], message);

test('the Person is described only by agreed public aliases', () => {
  const found = [];
  let people = 0;
  for (const { name, text } of files) {
    for (const [, , list] of text.matchAll(/(["']?)name\1\s*:\s*["']Sammy The Femboy Puppy["']\s*,\s*["']?alternateName["']?\s*:\s*\[([^\]]*)\]/g)) {
      people += 1;
      if ([...list.matchAll(/["']([^"']+)["']/g)].some(([, alias]) => !ALIASES.has(alias))) found.push(name);
    }
  }
  assert.ok(people > 20, `only ${people} Person aliases were read`);
  report(found, 'an alias outside the agreed list');
});

test('the copyright line names the company and the creator persona', () => {
  const lines = files.flatMap(({ name, text }) => [...text.matchAll(/LLC \/\/ ([^.<]+)\./g)].map(([, who]) => ({ name, who })));
  assert.ok(lines.length > 0);
  report(lines.filter(({ who }) => who !== 'Sammy The Femboy Puppy').map(({ name }) => name), 'another name in the copyright line');
});

test('only the public mailboxes are published', () => {
  const found = [];
  for (const { name, text } of files) {
    for (const [, mailbox] of text.matchAll(/([a-z0-9._+-]+@(?:[a-z0-9-]+\.)?(?:mellozone\.site|akasammythepuppy\.me|foulfoxhacks\.dev))/gi)) {
      if (!MAILBOXES.has(mailbox.toLowerCase())) found.push(name);
    }
  }
  report(found, 'a mailbox outside the public list');
});

test('the contact pages carry no phone number or postal address', () => {
  const contact = files.filter(({ name }) => /^astro\/(?:public\/[^/]+\.(?:md|txt)|src\/page-source\/(?:connect|about|work|press)\.html)$/.test(name));
  assert.ok(contact.length >= 6);
  // Icon outlines are long runs of digits that can look like a phone number.
  const prose = (text) => text.replace(/\sd="[^"]*"/g, '');
  report(contact.filter(({ text }) => /tel:\+?\d|(?:\+1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b|"(?:telephone|streetAddress|postalCode)"|, [A-Z][a-z]+ \d{5}\b/.test(prose(text))).map(({ name }) => name), 'a phone number or postal address');
});
