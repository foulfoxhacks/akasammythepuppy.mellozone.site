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
const ROUTES = ['/', '/about/', '/blog/life-update-after-streaming/', '/projects/', '/media-kit/', '/missing-page-for-privacy-signal/'];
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


// Isolated synthetic origin: all requests are fulfilled locally, including a mock vitals
// module and GA tag. No analytics consent, traffic, or tracking cookies are sent to production.
const { readFile } = await import('node:fs/promises');
const analyticsSource = await readFile(new URL('../public/assets/js/site-analytics.js', import.meta.url), 'utf8');
const cwvBrowser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const scenario of ['denied', 'gpc', 'dnt', 'marketing-only', 'analytics-only', 'all-vitals-only', 'all-standard']) {
    const context = await cwvBrowser.newContext();
    const allowed = ['analytics-only', 'all-vitals-only', 'all-standard'].includes(scenario);
    const standard = scenario === 'all-standard';
    const categories = scenario === 'marketing-only' ? ['necessary','marketing']
      : ['analytics-only'].includes(scenario) ? ['necessary','analytics']
      : scenario === 'denied' ? ['necessary'] : ['necessary','analytics','marketing'];
    if (scenario === 'gpc') await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {get: () => true}));
    if (scenario === 'dnt') await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'doNotTrack', {get: () => '1'}));
    await context.addCookies([{ name:'cc_cookie', value:encodeURIComponent(JSON.stringify({ revision:4, categories })), url:'https://cwv-test.invalid/' }]);
    const requests = [];
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      requests.push(url.hostname + url.pathname);
      if (url.pathname === '/page/') return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title><script defer src="/analytics.js"' + (standard ? '' : ' data-vitals-only="true"') + '></script><main>Fixture</main>'});
      if (url.pathname === '/analytics.js') return route.fulfill({contentType:'application/javascript',body:analyticsSource});
      if (url.pathname.includes('/web-vitals.js')) return route.fulfill({contentType:'application/javascript',body:
        'const emit=(name,value)=>cb=>cb({name,value,delta:value,id:"synthetic-"+name,rating:"good"});export const onCLS=emit("CLS",0.01),onINP=emit("INP",123),onLCP=emit("LCP",456);'});
      return route.fulfill({status:200,contentType:'application/javascript',body:''});
    });
    const page = await context.newPage();
    await page.goto('https://cwv-test.invalid/page/?secret=do-not-send');
    await page.locator('main').click();
    if (allowed) {
      await page.waitForFunction(() => window.dataLayer?.filter(a=>a[0]==='event'&&['CLS','INP','LCP'].includes(a[1])).length===3);
      const events = await page.evaluate(() => window.dataLayer.filter(a=>a[0]==='event').map(a=>Array.from(a)));
      for (const event of events) {
        assert.equal(event[2].page_location, 'https://cwv-test.invalid/page/');
        assert.ok(event[2].metric_id.startsWith('synthetic-'));
        assert.ok(Number.isFinite(event[2].metric_value));
        assert.equal(event[2].non_interaction,true);
      }
      assert.equal(requests.filter(r=>r.includes('/web-vitals.js')).length,1);
      assert.ok(requests.some(r=>r.startsWith('www.googletagmanager.com/')));
      if (!standard) assert.ok(!requests.some(r=>/metricool|clarity|sentry|facebook|googlesyndication|\/api\/meta/.test(r)),scenario+': unexpected non-GA tracker');
    } else {
      await page.waitForTimeout(100);
      assert.ok(!requests.some(r=>/web-vitals|googletagmanager|metricool|clarity|sentry|facebook|googlesyndication|\/api\/meta/.test(r)),scenario+': optional network request');
    }
    await context.close();
  }
} finally { await cwvBrowser.close(); }
console.log('[web-vitals] consent, opt-out, local import, GA payload and metrics-only coverage passed');

