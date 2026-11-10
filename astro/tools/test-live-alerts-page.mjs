#!/usr/bin/env node
// The live alerts switch on /live/ in a real browser, against the real Content Security Policy.
//
// A headless browser can't reach a push service, so the browser's notification and push APIs are
// stood in for, and so are the site's two alert routes. What's tested is the page: the right words
// in each state and language, the right requests, and no console errors.
//
// Usage: node tools/test-live-alerts-page.mjs [base-url]   (requires npm run preview)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const PUBLIC_KEY = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url');

// A stand-in for the service worker, push and notification APIs. `answer` is what the permission
// prompt returns; `supported: false` takes push away entirely.
const fakeBrowser = ({answer = 'granted', supported = true} = {}) => `
  (() => {
    if (!${supported}) { delete window.PushManager; return; }
    let subscription = null;
    let registered = false;
    let permission = 'default';
    window.__alerts = { registered: null, options: null };
    const registration = { pushManager: {
      getSubscription: async () => subscription,
      subscribe: async (options) => {
        window.__alerts.options = { userVisibleOnly: options.userVisibleOnly, keyLength: options.applicationServerKey.length };
        subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/test-device', unsubscribe: async () => { subscription = null; return true; } };
        return subscription;
      }
    } };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
      register: async (url, options) => { registered = true; window.__alerts.registered = [url, options && options.scope]; return registration; },
      getRegistration: async () => (registered ? registration : undefined),
      ready: Promise.resolve(registration)
    } });
    window.PushManager = window.PushManager || function PushManager() {};
    window.Notification = class Notification {
      static get permission() { return permission; }
      static async requestPermission() { permission = ${JSON.stringify(answer)}; return permission; }
    };
  })();
`;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let checks = 0;

async function open(route, {answer, supported, javaScriptEnabled = true} = {}) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 900 }, reducedMotion: 'reduce', javaScriptEnabled });
  const page = await context.newPage();
  const state = { requests: [], errors: [] };
  page.on('console', (message) => { if (message.type() === 'error') state.errors.push(message.text()); });
  page.on('pageerror', (error) => state.errors.push(String(error)));
  if (javaScriptEnabled) await page.addInitScript(fakeBrowser({ answer, supported }));
  await page.route('**/api/alerts/key', (request) => request.fulfill({ json: { publicKey: PUBLIC_KEY } }));
  await page.route('**/api/alerts', (request) => {
    state.requests.push({ method: request.request().method(), body: request.request().postDataJSON() });
    return request.fulfill({ json: { ok: true } });
  });
  await page.goto(new URL(route, base).href, { waitUntil: 'load' });
  if (javaScriptEnabled) await page.getByRole('button', { name: 'Reject all' }).click().catch(() => {});
  return { context, page, state };
}

const status = (page) => page.textContent('[data-alerts-status]').then((text) => text.trim());
const toggle = '[data-alerts-toggle]';

try {
  {
    const { context, page, state } = await open('/live/');
    await page.waitForFunction(() => !document.querySelector('[data-alerts-toggle]').disabled);
    assert.equal(await status(page), 'Live alerts are off for this device.');
    assert.equal((await page.textContent(toggle)).trim().startsWith('Turn on live alerts'), true);
    assert.equal(await page.evaluate(() => window.__alerts.registered), null, 'nothing is registered until the button is pressed');

    await page.click(toggle);
    await page.waitForFunction(() => document.querySelector('[data-alerts-toggle]').getAttribute('aria-pressed') === 'true');
    assert.equal(await status(page), 'Live alerts are on for this device.');
    assert.match(await page.textContent(toggle), /Turn off live alerts/);
    assert.deepEqual(await page.evaluate(() => window.__alerts.registered), ['/alerts-sw.js', '/']);
    assert.deepEqual(await page.evaluate(() => window.__alerts.options), { userVisibleOnly: true, keyLength: 65 });
    assert.deepEqual(state.requests, [{ method: 'POST', body: { endpoint: 'https://fcm.googleapis.com/fcm/send/test-device' } }], 'only the address is sent');

    await page.click(toggle);
    await page.waitForFunction(() => document.querySelector('[data-alerts-toggle]').getAttribute('aria-pressed') === 'false');
    assert.equal(await status(page), 'Live alerts are off. This device won’t get any more.');
    assert.equal(state.requests[1].method, 'DELETE');
    assert.deepEqual(state.errors, [], 'no console errors, which includes CSP violations');
    await context.close();
    checks += 1;
  }

  {
    const { context, page, state } = await open('/live/', { answer: 'denied' });
    await page.waitForFunction(() => !document.querySelector('[data-alerts-toggle]').disabled);
    await page.click(toggle);
    await page.waitForFunction(() => /blocked/.test(document.querySelector('[data-alerts-status]').textContent));
    assert.equal(await page.$eval(toggle, (button) => button.disabled), true, 'a blocked site can’t be retried from the page');
    assert.deepEqual(state.requests, []);
    await context.close();
    checks += 1;
  }

  {
    const { context, page } = await open('/live/', { supported: false });
    await page.waitForTimeout(200);
    assert.match(await status(page), /can’t show notifications from websites\. On an iPhone or iPad/);
    assert.equal(await page.isVisible(toggle), false);
    await context.close();
    checks += 1;
  }

  {
    const { context, page } = await open('/live/', { javaScriptEnabled: false });
    assert.equal(await status(page), 'Live alerts need JavaScript.');
    assert.equal(await page.isVisible(toggle), false, 'a button that can’t work isn’t shown');
    await context.close();
    checks += 1;
  }

  {
    const { context, page } = await open('/es/live/');
    await page.waitForFunction(() => !document.querySelector('[data-alerts-toggle]').disabled);
    assert.equal(await status(page), 'Los avisos en vivo están desactivados en este dispositivo.');
    await page.click(toggle);
    await page.waitForFunction(() => document.querySelector('[data-alerts-toggle]').getAttribute('aria-pressed') === 'true');
    assert.match(await page.textContent(toggle), /Desactivar avisos en vivo/, 'the button speaks the page’s language');
    await context.close();
    checks += 1;
  }

  {
    const response = await fetch(new URL('/alerts-sw.js', base));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /javascript/);
    const source = await response.text();
    assert.match(source, /addEventListener\('push'/);
    assert.doesNotMatch(source, /addEventListener\('fetch'/, 'the service worker never touches page loads');
    checks += 1;
  }

  console.log(`[live-alerts] ${checks} checks passed`);
} finally {
  await browser.close();
}
