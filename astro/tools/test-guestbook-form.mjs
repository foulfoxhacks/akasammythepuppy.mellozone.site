#!/usr/bin/env node
// The guestbook and the boop in a real browser, against the real Content Security Policy.
//
// Turnstile and the two APIs are stood in for, so this needs no network and writes nothing. What
// matters most is that a visitor's words are only ever shown as text.
//
// Usage: node tools/test-guestbook-form.mjs [base-url]   (requires npm run preview)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js*';
const FAKE_TURNSTILE = `
  window.__turnstile = { rendered: [] };
  window.turnstile = {
    render(element, options) { window.__turnstile.rendered.push(options); setTimeout(() => options.callback('browser-token'), 0); return 'widget'; },
    reset() {}
  };
  window.onGuestbookTurnstile();
`;
const ATTACK = '<img src=x onerror="window.__ran=true"><script>window.__ran=true</script>';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let checks = 0;

async function open(route, routes = {}) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const state = { turnstile: 0, posts: [], errors: [] };
  page.on('console', (message) => { if (message.type() === 'error') state.errors.push(message.text()); });
  page.on('pageerror', (error) => state.errors.push(String(error)));
  await page.route(TURNSTILE, (request) => {
    state.turnstile += 1;
    return request.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE });
  });
  await page.route('**/api/guestbook', (request) => {
    if (request.request().method() === 'GET') return request.fulfill({ json: { entries: routes.entries ?? [] } });
    state.posts.push(request.request().postDataJSON());
    return routes.answer ? routes.answer(request) : request.fulfill({ json: { ok: true } });
  });
  let boops = routes.boops ?? 41;
  await page.route('**/api/boop', (request) => {
    if (request.request().method() === 'POST') boops += 1;
    return request.fulfill({ json: { boops } });
  });
  await page.goto(new URL(route, base).href, { waitUntil: 'load' });
  await page.getByRole('button', { name: 'Reject all' }).click();
  return { context, page, state };
}

try {
  {
    const { context, page, state } = await open('/guestbook/', {
      entries: [{ name: ATTACK, message: ATTACK, date: '2026-11-04T20:00:00.000Z' }]
    });
    await page.waitForFunction(() => document.querySelector('[data-guestbook-list] .guestbook-meta'));
    assert.equal(await page.evaluate(() => window.__ran), undefined, 'a message must not run');
    assert.equal(await page.locator('[data-guestbook-list] img, [data-guestbook-list] script').count(), 0);
    assert.match(await page.textContent('[data-guestbook-list]'), /onerror/, 'it shows as text');
    assert.equal(state.turnstile, 0, 'Turnstile waits until the form is used');
    await context.close();
    checks += 1;
  }

  {
    const { context, page } = await open('/guestbook/');
    await page.waitForTimeout(400);
    assert.match(await page.textContent('[data-guestbook-list]'), /No messages yet/);
    await context.close();
    checks += 1;
  }

  {
    const { context, page, state } = await open('/guestbook/');
    await page.focus('#guestbook-name');
    await page.click('.report-submit');
    assert.equal(state.posts.length, 0, 'an empty form never reaches the server');
    assert.deepEqual(await page.$$eval('[aria-invalid="true"]', (fields) => fields.map((field) => field.name)), ['name', 'message', 'ageConfirmed']);

    await page.fill('#guestbook-name', 'Rusty');
    await page.fill('#guestbook-message', 'Lovely site, thanks for making it!');
    await page.check('#guestbook-age');
    await page.waitForFunction(() => window.__turnstile?.rendered.length > 0);
    await page.waitForTimeout(50);
    const [options] = await page.evaluate(() => window.__turnstile.rendered);
    assert.equal(options.action, 'guestbook');
    await page.click('.report-submit');
    await page.waitForSelector('.report-done');
    assert.equal(await page.locator('[data-guestbook-form]').count(), 0, 'the form goes away');
    assert.deepEqual(state.posts, [{ name: 'Rusty', message: 'Lovely site, thanks for making it!', ageConfirmed: true, token: 'browser-token' }]);
    assert.deepEqual(state.errors, [], 'no console errors, which includes CSP violations');
    await context.close();
    checks += 1;
  }

  {
    const { context, page } = await open('/guestbook/', { answer: (request) => request.fulfill({ status: 429, json: { error: 'too_many_messages' } }) });
    await page.fill('#guestbook-name', 'Rusty');
    await page.fill('#guestbook-message', 'Lovely site.');
    await page.check('#guestbook-age');
    await page.waitForFunction(() => window.__turnstile?.rendered.length > 0);
    await page.waitForTimeout(50);
    await page.click('.report-submit');
    await page.waitForFunction(() => document.querySelector('[data-guestbook-status]').textContent.length > 0);
    assert.match(await page.textContent('[data-guestbook-status]'), /wait a minute/);
    assert.equal(await page.inputValue('#guestbook-message'), 'Lovely site.', 'what was written is kept');
    await context.close();
    checks += 1;
  }

  // The button must sit on the nose, wherever the art ends up.
  for (const width of [320, 1024]) {
    const { context, page, state } = await open('/now/');
    await page.setViewportSize({ width, height: 900 });
    await page.waitForSelector('.boop-button');
    await page.waitForFunction(() => /41/.test(document.querySelector('.boop-tally')?.textContent ?? ''));
    const box = await page.$eval('.boop-button', (button) => { const rect = button.getBoundingClientRect(); return { width: rect.width, height: rect.height }; });
    assert.ok(box.width >= 24 && box.height >= 24, `the snoot is too small to tap at ${width}px`);
    await page.click('.boop-button');
    await page.waitForFunction(() => /42/.test(document.querySelector('.boop-tally').textContent));
    assert.deepEqual(state.errors, []);
    await context.close();
    checks += 1;
  }

  console.log(`[guestbook] ${checks} checks passed`);
} finally {
  await browser.close();
}
