import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the About page identifies its subject and author in one profile', () => {
  const html = readFileSync(new URL('../site/about.html', import.meta.url), 'utf8');
  const profiles = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(([, json]) => JSON.parse(json))
    .filter(node => node['@type'] === 'ProfilePage');
  assert.equal(profiles.length, 1);
  const [profile] = profiles;
  assert.equal(profile.mainEntity?.['@type'], 'Person');
  assert.equal(profile.mainEntity['@id'], 'https://akasammythepuppy.me/#sammy');
  assert.equal(profile.mainEntity.name, 'Sammy The Femboy Puppy');
  assert.equal(profile.author['@id'], profile.mainEntity['@id']);
  assert.doesNotMatch(html, /itemtype="https:\/\/schema\.org\/ProfilePage"/);
});
