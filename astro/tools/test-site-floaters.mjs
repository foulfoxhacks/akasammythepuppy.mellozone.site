#!/usr/bin/env node
// The Ko-fi and Discord buttons in the corners of every page, in a real browser, against the real
// Content Security Policy.
//
// Checked: they stay hidden until the cookie choice is made, so they never cover the consent bar;
// they show at once on a later visit, for a browser sending Global Privacy Control, and on pages
// with no consent bar; without JavaScript they are plain links; each opens its own panel and
// ko-fi.com or WidgetBot is only contacted then, once; the Discord panel sits in the bottom-right
// corner; the panels fit the screen, close with their button, Escape and a click outside, and give
// focus back; the home page's back-to-top button sits above the Discord button; and nothing logs
// an error. ko-fi.com and WidgetBot are answered locally, so the test needs no network and still
// exercises the frame-src rule.
//
// Usage: node tools/test-site-floaters.mjs [base-url]   (requires npm run preview)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const KOFI = 'https://ko-fi.com/akasammythepuppy';
const KOFI_EMBED = 'https://ko-fi.com/akasammythepuppy/?hidefeed=true&widget=true&embed=true&preview=true';
const DISCORD = 'https://discord.gg/9F5WjyaArC';
const WIDGETBOT_EMBED = 'https://e.widgetbot.io/channels/1483048984745345099/1483050374616317963';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const same = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };

async function open(route, { width = 1280, height = 900, javaScriptEnabled = true, gpc = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', javaScriptEnabled });
  const page = await context.newPage();
  const state = { errors: [], kofi: [], discord: [] };
  page.on('console', (message) => { if (message.type() === 'error') state.errors.push(message.text()); });
  page.on('pageerror', (error) => state.errors.push(String(error)));
  if (gpc) await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
  await context.route('https://ko-fi.com/**', (request) => {
    state.kofi.push(request.request().url());
    return request.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Ko-fi</title><p>Ko-fi widget</p>' });
  });
  await context.route('https://e.widgetbot.io/**', (request) => {
    state.discord.push(request.request().url());
    return request.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Discord</title><p>WidgetBot chat</p>' });
  });
  await page.goto(new URL(route, base).href, { waitUntil: 'load' });
  return { context, page, state };
}

const shown = (page, selector, timeout = 3000) => page.locator(selector).waitFor({ state: 'visible', timeout }).then(() => true, () => false);
const box = (page, selector) => page.locator(selector).boundingBox();
const consent = (page, name) => page.getByRole('button', { name, exact: true });

try {
  // Hidden while the consent bar is up, shown once it's answered, each in its corner.
  for (const [route, width, height] of [['/connect/', 1280, 900], ['/schedule/', 375, 812]]) {
    const { context, page, state } = await open(route, { width, height });
    await consent(page, 'Reject all').waitFor();
    ok(!(await page.locator('.site-floater-kofi').isVisible()), `${route}: Ko-fi waits for the cookie choice`);
    ok(!(await page.locator('.site-floater-discord').isVisible()), `${route}: Discord waits for the cookie choice`);
    await consent(page, 'Reject all').click();
    ok(await shown(page, '.site-floater-kofi'), `${route}: Ko-fi shows once the choice is made`);
    const kofi = await box(page, '.site-floater-kofi');
    const discord = await box(page, '.site-floater-discord');
    ok(kofi.x < 40 && kofi.y + kofi.height > height - 40, `${route}: Ko-fi sits bottom-left (${JSON.stringify(kofi)})`);
    ok(discord.x + discord.width > width - 40 && discord.y + discord.height > height - 40, `${route}: Discord sits bottom-right (${JSON.stringify(discord)})`);
    ok(kofi.width >= 44 && discord.width >= 44, `${route}: both are at least 44px across`);
    same(await page.getAttribute('.site-floater-discord', 'href'), DISCORD);
    same(await page.getByRole('navigation', { name: 'Support and community' }).count(), 1, `${route}: the buttons are a labelled landmark`);
    same(await page.getAttribute('.site-floater-discord', 'aria-label'), 'Join the Mello Zone Discord');
    same(state.kofi, [], `${route}: ko-fi.com is not contacted before the panel opens`);
    same(state.discord, [], `${route}: WidgetBot is not contacted before the panel opens`);
    same(state.errors, [], `${route}: no console errors`);
    await context.close();
  }

  // Answered on an earlier page: shown straight away on the next.
  {
    const { context, page, state } = await open('/about/');
    await consent(page, 'Accept all').click();
    await page.goto(new URL('/work/', base).href, { waitUntil: 'load' });
    ok(await shown(page, '.site-floater-kofi', 1500), 'shown at once once the choice is stored');
    ok(!(await consent(page, 'Reject all').isVisible()), 'no consent bar on the second page');
    same(state.kofi, [], 'accepting cookies does not load Ko-fi');
    await context.close();
  }

  // Previously untracked content now asks for optional Web Vitals measurement too.
  for (const route of ['/blog/', '/changelog/kofi-and-discord-buttons/']) {
    const { context, page, state } = await open(route, { width: 375, height: 812 });
    await consent(page, 'Reject all').waitFor();
    ok(!(await page.locator('.site-floater-kofi').isVisible()), `${route}: waits for the cookie choice`);
    await consent(page, 'Reject all').click();
    ok(await shown(page, '.site-floater-kofi', 1500), `${route}: visible after declining metrics`);
    same(state.errors, [], `${route}: no console errors`);
    await context.close();
  }

  // Global Privacy Control means no consent bar, so the buttons show at once.
  {
    const { context, page, state } = await open('/', { gpc: true });
    ok(await shown(page, '.site-floater-discord', 1500), 'shown at once with Global Privacy Control');
    same(state.errors, [], 'no console errors with Global Privacy Control');
    await context.close();
  }

  // The Ko-fi panel.
  {
    const { context, page, state } = await open('/connect/', { width: 768, height: 1024 });
    await consent(page, 'Reject all').click();
    const kofi = page.getByRole('link', { name: 'Support Sammy on Ko-fi' });
    const panel = page.getByRole('dialog', { name: 'Support Sammy on Ko-fi' });
    await kofi.click();
    await panel.waitFor({ state: 'visible' });
    same(await panel.locator('iframe').getAttribute('src'), KOFI_EMBED, 'the panel loads the embed Sammy supplied');
    same(await panel.locator('iframe').getAttribute('title'), 'Support Sammy on Ko-fi');
    await page.frameLocator('.kofi-panel iframe').getByText('Ko-fi widget').waitFor({ timeout: 3000 });
    same(state.kofi, [KOFI_EMBED], 'ko-fi.com is asked once, for the embed');
    const shape = await box(page, '.kofi-panel');
    ok(shape.width <= 768 - 32 && shape.y >= 0 && shape.y + shape.height <= 1024, `the panel fits a tablet (${JSON.stringify(shape)})`);
    same(await page.getAttribute('.kofi-panel-note a', 'href'), KOFI);

    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    ok(await page.evaluate(() => document.activeElement?.matches('.site-floater-kofi')), 'Escape gives focus back to the Ko-fi button');

    await kofi.click();
    await panel.waitFor({ state: 'visible' });
    same(await panel.locator('iframe').count(), 1, 'reopening keeps the one frame');
    await panel.getByRole('button', { name: 'Close' }).click();
    await panel.waitFor({ state: 'hidden' });
    checks += 1;

    await kofi.click();
    await panel.waitFor({ state: 'visible' });
    await page.mouse.click(5, 5);
    await panel.waitFor({ state: 'hidden' });
    checks += 1;
    same(state.kofi.length, 1, 'the embed is not reloaded on each opening');
    same(state.errors, [], 'no console errors, including a blocked frame');
    await context.close();
  }

  // The Discord panel, in the bottom-right corner where its button is.
  {
    const { context, page, state } = await open('/connect/', { width: 768, height: 1024 });
    await consent(page, 'Reject all').click();
    const discord = page.locator('.site-floater-discord');
    const panel = page.getByRole('dialog', { name: 'Discord' });
    await discord.click();
    await panel.waitFor({ state: 'visible' });
    same(await panel.locator('iframe').getAttribute('src'), WIDGETBOT_EMBED, 'the panel loads the Mello Zone channel');
    same(await panel.locator('iframe').getAttribute('title'), 'Discord');
    await page.frameLocator('.discord-panel iframe').getByText('WidgetBot chat').waitFor({ timeout: 3000 });
    same(state.discord, [WIDGETBOT_EMBED], 'WidgetBot is asked once, for the embed');
    const shape = await box(page, '.discord-panel');
    ok(shape.x + shape.width > 768 - 40 && shape.y + shape.height > 1024 - 40, `the panel sits in the bottom-right corner (${JSON.stringify(shape)})`);
    ok(shape.x >= 0 && shape.y >= 0, `the panel stays on screen (${JSON.stringify(shape)})`);
    same(await page.getAttribute('.discord-panel-note a', 'href'), DISCORD);

    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    ok(await page.evaluate(() => document.activeElement?.matches('.site-floater-discord')), 'Escape gives focus back to the Discord button');

    await discord.click();
    await panel.waitFor({ state: 'visible' });
    same(await panel.locator('iframe').count(), 1, 'reopening keeps the one frame');
    await panel.getByRole('button', { name: 'Close' }).click();
    await panel.waitFor({ state: 'hidden' });
    same(state.discord.length, 1, 'the embed is not reloaded on each opening');
    same(state.errors, [], 'no console errors in the Discord panel');
    await context.close();
  }

  // On a phone the panel stays on screen, and the home page's back-to-top button clears Discord.
  {
    const { context, page, state } = await open('/', { width: 320, height: 640 });
    await consent(page, 'Reject all').click();
    await page.getByRole('link', { name: 'Support Sammy on Ko-fi' }).click();
    await page.locator('.kofi-panel').waitFor({ state: 'visible' });
    const shape = await box(page, '.kofi-panel');
    ok(shape.x >= 0 && shape.x + shape.width <= 320 && shape.y >= 0 && shape.y + shape.height <= 640, `the panel fits a 320px phone (${JSON.stringify(shape)})`);
    await page.keyboard.press('Escape');

    await page.locator('.site-floater-discord').click();
    await page.locator('.discord-panel').waitFor({ state: 'visible' });
    const discordShape = await box(page, '.discord-panel');
    ok(discordShape.x >= 0 && discordShape.x + discordShape.width <= 320 && discordShape.y >= 0 && discordShape.y + discordShape.height <= 640, `the Discord panel fits a 320px phone (${JSON.stringify(discordShape)})`);
    await page.keyboard.press('Escape');

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    ok(await shown(page, '.back-to-top'), 'the home page shows back-to-top near the end');
    // Compare resting positions: back-to-top slides up as it fades in, and the Discord button lifts
    // 2px on hover and keyboard focus, which the panel steps above leave it with.
    await page.mouse.move(160, 200);
    await page.evaluate(() => document.activeElement?.blur());
    await page.waitForFunction(() => {
      const button = document.querySelector('.back-to-top');
      const style = getComputedStyle(button);
      return style.opacity === '1' && (style.transform === 'none' || style.transform === 'matrix(1, 0, 0, 1, 0, 0)');
    }, null, { timeout: 3000 });
    const top = await box(page, '.back-to-top');
    const discord = await box(page, '.site-floater-discord');
    ok(top.y + top.height <= discord.y, `back-to-top (bottom ${top.y + top.height}) clears the Discord button (top ${discord.y})`);
    same(state.errors, [], 'no console errors on a phone');
    await context.close();
  }

  // Without JavaScript they are ordinary links to the same places.
  {
    const { context, page } = await open('/connect/', { javaScriptEnabled: false });
    ok(await page.locator('.site-floater-kofi').isVisible(), 'Ko-fi shows without JavaScript');
    same(await page.getAttribute('.site-floater-kofi', 'href'), KOFI);
    ok(!(await page.locator('.kofi-panel').isVisible()), 'the closed panel stays hidden');
    await context.close();
  }

  // Ko-fi is on /connect, with Sammy's other profiles.
  {
    const { context, page } = await open('/connect/');
    const card = page.locator('.connect-v20-directory a[href="https://ko-fi.com/akasammythepuppy"]');
    same(await card.count(), 1, 'Ko-fi is in the Elsewhere list');
    same(await card.getAttribute('rel'), 'me');
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(`[site-floaters] ${checks} checks passed`);

