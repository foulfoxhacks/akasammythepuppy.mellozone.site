// Refreshes tools/schema-vocabulary.json, the pinned schema.org term list that
// tools/test-browser.mjs validates structured data against.
//
// The regression suite must not depend on a live vocabulary fetch, so this is a
// deliberate, separately run maintenance step rather than part of a test.
//
//   node tools/update-schema-vocabulary.mjs            # latest release
//   node tools/update-schema-vocabulary.mjs 30.0       # a specific release
//
// Sources, in order of preference:
//   1. https://schema.org/version/<release>/schemaorg-current-https.jsonld
//   2. https://raw.githubusercontent.com/schemaorg/schemaorg/main/data/releases/<release>/schemaorg-current-https.jsonld

import fs from 'node:fs/promises';
import { createToolFetch } from './lib/http.mjs';

// The full schema.org vocabulary is a few megabytes of JSON-LD; leave it room.
const toolFetch = createToolFetch({ maxResponseBytes: 64 * 1024 * 1024, timeoutMs: 60_000 });

const target = new URL('./schema-vocabulary.json', import.meta.url);
const requested = process.argv[2] || null;

const candidates = (release) => [
  `https://schema.org/version/${release}/schemaorg-current-https.jsonld`,
  `https://raw.githubusercontent.com/schemaorg/schemaorg/main/data/releases/${release}/schemaorg-current-https.jsonld`
];

async function fetchJson(url) {
  const response = await toolFetch(url, { redirect: 'follow' });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

async function resolveLatestRelease() {
  const current = JSON.parse(await fs.readFile(target, 'utf8')).release;
  const [major, minor] = current.split('.').map(Number);
  let best = current;
  // Probe forward from the pinned release rather than trusting a mutable "latest" alias.
  for (const probe of [`${major}.${minor + 1}`, `${major}.${minor + 2}`, `${major + 1}.0`]) {
    for (const url of candidates(probe)) {
      try {
        const response = await toolFetch(url, { method: 'HEAD', redirect: 'follow' });
        if (response.ok) { best = probe; break; }
      } catch { /* probe failures are expected for releases that do not exist */ }
    }
  }
  return best;
}

const release = requested || await resolveLatestRelease();

let vocabulary = null;
const errors = [];
for (const url of candidates(release)) {
  try { vocabulary = await fetchJson(url); break; }
  catch (error) { errors.push(error.message); }
}
if (!vocabulary) throw new Error(`Could not fetch schema.org ${release}:\n  ${errors.join('\n  ')}`);

const terms = [...new Set(
  vocabulary['@graph']
    .map((node) => node['@id'])
    .filter(Boolean)
    .map((id) => id.replace(/^schema:|^https?:\/\/schema\.org\//, ''))
)].sort();

if (terms.length < 2000) throw new Error(`schema.org ${release} produced only ${terms.length} terms; refusing to write a truncated snapshot`);

await fs.writeFile(target, JSON.stringify({
  release,
  source: `https://schema.org/version/${release}/schemaorg-current-https.jsonld`,
  retrieved: new Date().toISOString().slice(0, 10),
  terms
}));

console.log(`[schema-vocabulary] pinned release ${release} with ${terms.length} terms`);
