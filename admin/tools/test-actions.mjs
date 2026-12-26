// No decorative buttons: every form that posts must reach a route listed for POST in
// src/lib/permissions.js, and every intent it sends (a `do` or `action` field) must be handled by
// the page it posts to. Read from the source, so a new form is checked the day it is written.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROUTES } from '../src/lib/permissions.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = path.join(root, 'src', 'pages');
const files = [];
const walk = (directory) => {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (/\.astro$/.test(entry.name)) files.push(file);
  }
};
walk(PAGES);

const routeOf = (file) => `/${path.relative(PAGES, file).replace(/\\/g, '/').replace(/\.astro$/, '').replace(/(^|\/)index$/, '')}`;
// Sample values for a [parameter], so a pattern written for real addresses can be tried.
const SAMPLES = ['contact', 'a'.repeat(64), 'projects', '1', 'betteryts', '00000000-0000-0000-0000-000000000000', '2027-01-04'];
const variants = (address) => (address.includes('[') ? SAMPLES.map((sample) => address.replace(/\[[^\]]+\]/g, sample)) : [address]);
// The page that answers an address: a file named for it, or one with a [parameter] in its place.
const pageFor = (address) => {
  const wanted = address.replace(/\/$/, '') || '/';
  const exact = files.find((file) => routeOf(file).replace(/\/$/, '') === wanted);
  if (exact) return exact;
  return files.find((file) => new RegExp(`^${routeOf(file).replace(/\/$/, '').replace(/\[[^\]]+\]/g, '[^/]+')}$`).test(wanted));
};
// Addresses the creator site's Worker answers itself (admin-connections.js): sign-in hand-offs.
const SITE_WORKER = /^\/admin\/connect\//;

const posts = [];
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)) {
    const [, attributes, body] = match;
    if (!/method=["']?post/i.test(attributes)) continue;
    const action = attributes.match(/\baction=(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})/);
    let address = action ? (action[1] ?? action[2] ?? action[3]) : routeOf(file);
    // A page linking to itself with its query kept (keep(...) on Platform integrations).
    if (/^\$\{keep\(/.test(address)) address = routeOf(file);
    address = address.replace(/\$\{[^}]*\}/g, '[value]').split(/[?#]/)[0];
    // Literal values only: value="x" or value={'x'}. A value from a variable is checked by the page's tests.
    const intents = [...body.matchAll(/name="(?:do|action)"\s+value=(?:"([\w-]+)"|\{['"`]([\w-]+)['"`]\})/g)].map((found) => found[1] ?? found[2]);
    posts.push({ file: path.relative(root, file), address, intents });
  }
}

test('the console has post forms to check', () => {
  assert.ok(posts.length > 50, `only ${posts.length} post forms found; the scan is broken`);
});

test('every post form reaches a route listed for POST', () => {
  const unlisted = posts.filter(({ address }) => !SITE_WORKER.test(address)
    && !variants(address).some((candidate) => ROUTES.some((route) => route.pattern.test(candidate) && (route.POST || route.token))));
  assert.deepEqual(unlisted.map(({ file, address }) => `${file} → ${address}`), []);
});

test('every intent a form sends is handled by the page it posts to', () => {
  const unhandled = [];
  for (const { file, address, intents } of posts) {
    if (SITE_WORKER.test(address) || !intents.length) continue;
    const target = pageFor(address);
    if (!target) { unhandled.push(`${file} → ${address}: no page answers it`); continue; }
    const frontmatter = fs.readFileSync(target, 'utf8').split(/^---$/m)[1] ?? '';
    for (const intent of intents) {
      if (!new RegExp(`['"\`]${intent}['"\`]`).test(frontmatter)) unhandled.push(`${file} → ${address}: "${intent}"`);
    }
  }
  assert.deepEqual(unhandled, []);
});
