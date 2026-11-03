#!/usr/bin/env node
// Builds the browser error reporter that site-analytics.js loads once a visitor allows analytics.
//
// @sentry/browser no longer ships prebuilt bundles in its npm package, so this bundles only what
// the site uses (init and browser tracing) from the pinned devDependency into a folder named for
// its version, like the other vendored code: public/assets/vendor/sentry/<version>/sentry.min.js,
// with the package's license beside it. Release folders are served immutable (public/_headers),
// so a new version always gets a new folder. Run this after changing the @sentry/browser version,
// and update SENTRY_LIBRARY in site-analytics.js to match; tools/test-sentry.mjs checks both.

import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const packageFile = require.resolve('@sentry/browser/package.json');
const { version } = JSON.parse(await fs.readFile(packageFile, 'utf8'));
const folder = path.join(root, 'public/assets/vendor/sentry', version);

await fs.mkdir(folder, { recursive: true });
await build({
  stdin: {
    contents: "import { init, browserTracingIntegration } from '@sentry/browser';\nwindow.Sentry = { init, browserTracingIntegration };\n",
    resolveDir: root,
    loader: 'js'
  },
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  legalComments: 'none',
  outfile: path.join(folder, 'sentry.min.js')
});
await fs.copyFile(path.join(path.dirname(packageFile), 'LICENSE'), path.join(folder, 'LICENSE'));
const size = (await fs.stat(path.join(folder, 'sentry.min.js'))).size;
console.log(`[sentry] @sentry/browser ${version} -> public/assets/vendor/sentry/${version}/sentry.min.js (${size} bytes)`);
