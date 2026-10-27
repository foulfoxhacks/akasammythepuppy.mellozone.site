// The footer's privacy signal must describe the visitor's own browser, on every kind of page.
//
// Runs against a served site (npm run preview), because the sentence is chosen in the browser from
// navigator.globalPrivacyControl and navigator.doNotTrack: the values site-analytics.js reads
// before it loads any analytics. Chrome has no setting for Global Privacy Control, so each signal
// is put in place with an init script before the page's own scripts run.
//
//   node tools/test-privacy-signal.mjs [base-url]

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8787';
// One page of each kind: the home page, a page-source page, an article, a project guide, the
// media kit and the error page each assemble their footer differently.
const ROUTES = ['/', '/about/', '/blog/life-update-after-streaming/', '/projects/tikcord/', '/media-kit/', '/missing-page-for-privacy-signal/'];
const SIGNALS = {
  gpc: { signal: () => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }), expect: /Global Privacy Control, so analytics are off/ },
  dnt: { signal: () => Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' }), expect: /Do Not Track, so analytics are off/ },
  none: { signal: () => Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => null }), expect: /no privacy signal/ }
};

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let checks = 0;
try {
  for (const [state, { signal, expect }] of Object.entries(SIGNALS)) {
    const context = await browser.newContext({ colorScheme: 'dark', viewport: { width: 1280, height: 900 } });
    await context.addInitScript(signal);
    const page = await context.newPage();
    for (const route of ROUTES) {
      await page.goto(new URL(route, base).href);
      const badge = page.locator('[data-privacy-signal]');
      await badge.waitFor({ state: 'attached' });
      await page.waitForFunction(() => document.querySelector('[data-privacy-signal]')?.dataset.state);
      assert.equal(await badge.getAttribute('data-state'), state, `${route}: data-state with ${state}`);
      assert.match(await badge.innerText(), expect, `${route}: sentence with ${state}`);
      assert.equal(await badge.locator('a').getAttribute('href'), '/privacy/#choices');
      checks += 1;
    }
    await context.close();
  }

  // Without JavaScript the general sentence remains.
  const context = await browser.newContext({ colorScheme: 'dark', javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(new URL('/about/', base).href);
  assert.match(await page.locator('[data-privacy-signal]').innerText(), /respects Global Privacy Control and Do Not Track/);
  assert.equal(await page.locator('[data-privacy-signal]').getAttribute('data-state'), null);
  checks += 1;
  await context.close();
} finally {
  await browser.close();
}
console.log(`[privacy-signal] ${checks} checks passed across ${ROUTES.length} routes`);
