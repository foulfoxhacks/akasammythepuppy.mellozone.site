#!/usr/bin/env node
// The report form in a real browser, against the real Content Security Policy.
//
// Turnstile and /api/report are stood in for, so this needs no network and sends nothing. The
// stand-in script still goes through the page's CSP, which is the point: a policy that blocks
// Turnstile would leave the form unable to send, with nothing else to show for it.
//
// Usage: node tools/test-report-form.mjs [base-url]   (requires npm run preview)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js*';
const FAKE_TURNSTILE = `
  window.__turnstile = { rendered: [], resets: 0 };
  window.turnstile = {
    render(element, options) { window.__turnstile.rendered.push(options); setTimeout(() => options.callback('browser-token-' + window.__turnstile.rendered.length), 0); return 'widget'; },
    reset() { window.__turnstile.resets += 1; const options = window.__turnstile.rendered[0]; setTimeout(() => options.callback('browser-token-again'), 0); }
  };
  window.onReportTurnstile();
`;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let checks = 0;

async function open({ answer, width = 1024, silentTurnstile = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const state = { turnstileRequests: 0, posts: [], errors: [] };
  page.on('console', (message) => { if (message.type() === 'error') state.errors.push(message.text()); });
  page.on('pageerror', (error) => state.errors.push(String(error)));
  await page.route(TURNSTILE, (route) => {
    state.turnstileRequests += 1;
    const body = silentTurnstile ? FAKE_TURNSTILE.replace("setTimeout(() => options.callback('browser-token-' + window.__turnstile.rendered.length), 0); ", '') : FAKE_TURNSTILE;
    return route.fulfill({ contentType: 'text/javascript', body });
  });
  await page.route('**/api/report', (route) => {
    state.posts.push(route.request().postDataJSON());
    return answer ? answer(route) : route.fulfill({ json: { ok: true } });
  });
  await page.goto(new URL('/report/', base).href, { waitUntil: 'load' });
  // The cookie banner takes focus when it opens, so it has to be answered first, as a visitor would.
  await page.getByRole('button', { name: 'Reject all' }).click();
  return { context, page, state };
}

async function fill(page) {
  await page.selectOption('#report-topic', 'scam');
  await page.selectOption('#report-place', 'discord');
  await page.fill('#report-link', 'someone#1234');
  await page.fill('#report-details', 'An account using my art asked people for gift cards.');
  await page.fill('#report-email', 'person@example.com');
  await page.check('#report-age');
  await page.waitForFunction(() => window.__turnstile?.rendered.length > 0);
  await page.waitForTimeout(50);
}

const send = (page) => page.click('.report-submit');
const statusText = (page) => page.textContent('[data-report-status]');

try {
  {
    const { context, page, state } = await open();
    await page.waitForTimeout(800);
    assert.equal(state.turnstileRequests, 0, 'Turnstile must wait until the form is used');
    assert.equal(await page.locator('h1').count(), 1);

    await fill(page);
    assert.equal(state.turnstileRequests, 1, 'Turnstile loads once, on first use');
    const [options] = await page.evaluate(() => window.__turnstile.rendered);
    assert.equal(options.action, 'report');
    assert.equal(options.sitekey, '0x4AAAAAAFzwQzs8EIYK1Uoq');

    await send(page);
    await page.waitForSelector('[data-report-done]:not([hidden])');
    assert.equal(await page.isVisible('[data-report-form]'), false, 'the form goes away');
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-report-done')), true, 'focus moves to the thanks');
    assert.deepEqual(state.posts, [{
      topic: 'scam',
      place: 'discord',
      link: 'someone#1234',
      when: '',
      details: 'An account using my art asked people for gift cards.',
      email: 'person@example.com',
      ageConfirmed: true,
      token: 'browser-token-1'
    }]);
    assert.deepEqual(state.errors, [], 'no console errors, which includes CSP violations');
    await context.close();
    checks += 1;
  }

  {
    const { context, page, state } = await open();
    await page.focus('#report-topic');
    await send(page);
    assert.equal(state.posts.length, 0, 'an empty form never reaches the server');
    assert.match(await statusText(page), /highlighted fields/);
    const invalid = await page.$$eval('[aria-invalid="true"]', (fields) => fields.map((field) => field.name));
    assert.deepEqual(invalid, ['topic', 'place', 'details', 'ageConfirmed']);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'report-topic', 'focus goes to the first mistake');

    await fill(page);
    await send(page);
    await page.waitForSelector('[data-report-done]:not([hidden])');
    assert.equal(await page.$$eval('[aria-invalid="true"]', (fields) => fields.length), 0);
    await context.close();
    checks += 1;
  }

  // Every way the server can say no leaves the form usable, with a new token.
  const refusals = [
    ['verification_failed', 403, /bot check/],
    ['too_many_reports', 429, /wait a minute/],
    ['unavailable', 503, /contact@akasammythepuppy\.me/]
  ];
  for (const [error, status, expected] of refusals) {
    const { context, page, state } = await open({ answer: (route) => route.fulfill({ status, json: { error } }) });
    await fill(page);
    await send(page);
    await page.waitForFunction(() => document.querySelector('[data-report-status]').textContent.length > 0);
    assert.match(await statusText(page), expected, error);
    assert.equal(await page.isVisible('[data-report-form]'), true, `${error} keeps what was written`);
    assert.equal(await page.inputValue('#report-details'), 'An account using my art asked people for gift cards.');
    assert.equal(await page.isDisabled('.report-submit'), false, `${error} lets the visitor try again`);
    assert.equal(await page.evaluate(() => window.__turnstile.resets), 1, 'a used token is replaced');

    await page.waitForTimeout(50);
    await page.unroute('**/api/report');
    await page.route('**/api/report', (route) => {
      state.posts.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true } });
    });
    await send(page);
    await page.waitForSelector('[data-report-done]:not([hidden])');
    assert.equal(state.posts.at(-1).token, 'browser-token-again', 'the retry uses the new token');
    await context.close();
    checks += 1;
  }

  {
    const { context, page } = await open({ answer: (route) => route.fulfill({ status: 400, json: { error: 'invalid', fields: ['email'] } }) });
    await fill(page);
    await send(page);
    await page.waitForSelector('#report-email[aria-invalid="true"]');
    await context.close();
    checks += 1;
  }

  {
    const { context, page } = await open({ answer: (route) => route.abort() });
    await fill(page);
    await send(page);
    await page.waitForFunction(() => document.querySelector('[data-report-status]').textContent.length > 0);
    assert.match(await statusText(page), /contact@akasammythepuppy\.me/, 'a dropped connection offers the email address');
    await context.close();
    checks += 1;
  }

  // Pressing Send before the bot check finishes sends nothing, and says why.
  {
    const { context, page, state } = await open({ silentTurnstile: true });
    await page.focus('#report-topic');
    await page.selectOption('#report-topic', 'bug');
    await page.selectOption('#report-place', 'website');
    await page.fill('#report-details', 'The page did not load for me today.');
    await page.check('#report-age');
    await page.waitForFunction(() => window.__turnstile?.rendered.length > 0);
    await send(page);
    assert.match(await statusText(page), /still running/);
    assert.equal(state.posts.length, 0);
    assert.equal(await page.isDisabled('.report-submit'), false);
    await context.close();
    checks += 1;
  }

  // The GDPR table has five columns, which a phone cannot show side by side.
  for (const width of [320, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 800 } });
    const page = await context.newPage();
    await page.goto(new URL('/trust/gdpr/', base).href, { waitUntil: 'load' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(overflow, 0, `/trust/gdpr/ overflows at ${width}px`);
    const label = await page.evaluate(() => getComputedStyle(document.querySelector('.trust-table td'), ':before').content);
    assert.match(label, /Data: /, 'each stacked cell keeps its column name');
    await context.close();
    checks += 1;
  }

  console.log(`[report-form] ${checks} checks passed`);
} finally {
  await browser.close();
}
