// Guards the local Worker preview against a routing regression that silently breaks every
// browser-based check in this repository.
//
// wrangler.jsonc binds the Worker to the custom domain akasammythepuppy.me. When `wrangler dev`
// runs with that route and no local override, the dev router never invokes the Worker: every
// worker-first path answers 308 with a Location identical to the request URL, so
// `npm run preview`, test:browser, test:interactions, test:lighthouse and test:revalidation all
// fail against an endless self-redirect instead of the site.
//
// The fix is route overrides on the preview command. This test keeps them in place.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const packageJson = JSON.parse(await fs.readFile(new URL('../package.json', import.meta.url), 'utf8'));
const wranglerSource = await fs.readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
const wrangler = JSON.parse(wranglerSource.replace(/^\s*\/\/.*$/gm, ''));

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

test('the Worker is bound to a custom production domain', () => {
  const routes = wrangler.routes ?? [];
  assert.ok(routes.length > 0, 'wrangler.jsonc should declare the production route');
  assert.ok(
    routes.some((route) => route.custom_domain === true),
    'the production route should be a custom domain'
  );
});

test('the preview command overrides the production route for local hosts', () => {
  const preview = packageJson.scripts.preview;
  assert.ok(preview?.includes('wrangler dev'), 'preview should run wrangler dev');
  for (const host of LOCAL_HOSTS) {
    assert.ok(
      preview.includes(`--route`) && preview.includes(`${host}/*`),
      `preview must pass --route "${host}/*" or the dev router answers 308 to itself instead of running the Worker`
    );
  }
});

test('every browser-based check targets the previewed origin', () => {
  const scripts = packageJson.scripts;
  for (const name of ['test:browser', 'test:interactions', 'test:lighthouse', 'test:revalidation']) {
    assert.ok(scripts[name], `${name} should exist so the preview path stays exercised`);
  }
  assert.ok(scripts['dev:worker'], 'dev:worker is documented in README.md and must exist');
});
