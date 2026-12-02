// The GitHub sync keeps release data as published: no file is listed without its download
// address, a checksum is GitHub's own digest or nothing, drafts and pull requests are left out,
// and a repository GitHub does not answer for is recorded as unavailable.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { issue, release, repoPath } from './sync-github-projects.mjs';

const digest = 'a'.repeat(64);

test('repository URLs become owner/name, anything else is refused', () => {
  assert.equal(repoPath('https://github.com/foulfoxhacks/SDRNova-T25'), 'foulfoxhacks/SDRNova-T25');
  assert.equal(repoPath('https://github.com/foulfoxhacks/x.git'), 'foulfoxhacks/x');
  assert.equal(repoPath('https://example.com/foulfoxhacks/x'), null);
});

test('a release keeps its channel, assets and checksums as published', () => {
  const result = release({
    tag_name: 'v1.0.0',
    name: '  ',
    html_url: 'https://github.com/o/r/releases/tag/v1.0.0',
    prerelease: true,
    published_at: '2026-11-03T14:25:02Z',
    body: `Notes\r\nSHA-256: ${digest}`,
    assets: [
      { name: 'app.apk', size: 10, state: 'uploaded', browser_download_url: 'https://github.com/o/r/releases/download/v1.0.0/app.apk', digest: `sha256:${digest}` },
      { name: 'other.zip', size: 5, browser_download_url: 'https://github.com/o/r/releases/download/v1.0.0/other.zip', digest: null },
      { name: 'pending.zip', size: 5, state: 'starter', browser_download_url: 'https://github.com/o/r/releases/download/v1.0.0/pending.zip' },
      { name: 'elsewhere.zip', size: 5, browser_download_url: 'https://example.com/elsewhere.zip' },
      { name: 'nourl.zip', size: 5 }
    ]
  });
  assert.equal(result.name, 'v1.0.0', 'an empty name falls back to the tag');
  assert.equal(result.prerelease, true);
  assert.equal(result.body, `Notes\nSHA-256: ${digest}`);
  assert.deepEqual(result.assets.map((asset) => asset.name), ['app.apk', 'other.zip']);
  assert.equal(result.assets[0].sha256, digest);
  assert.equal(result.assets[0].sha256InNotes, true);
  assert.equal(result.assets[1].sha256, null, 'no digest, no checksum');
  assert.equal(result.assets[1].sha256InNotes, false);
});

test('a release without assets lists none', () => {
  const result = release({ tag_name: 'release', name: 'v1.0.0', html_url: 'https://github.com/o/r/releases/tag/release', prerelease: false, published_at: '2026-05-02T07:55:17Z', body: null });
  assert.deepEqual(result.assets, []);
  assert.equal(result.body, '');
  assert.equal(result.prerelease, false);
});

test('issues keep their number, title, address and label names', () => {
  assert.deepEqual(issue({ number: 3, title: 'Fix', html_url: 'https://github.com/o/r/issues/3', created_at: '2026-01-01T00:00:00Z', labels: [{ name: 'good first issue' }, 'help wanted'] }), {
    number: 3,
    title: 'Fix',
    url: 'https://github.com/o/r/issues/3',
    createdAt: '2026-01-01T00:00:00Z',
    labels: ['good first issue', 'help wanted']
  });
});
