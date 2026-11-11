#!/usr/bin/env node
// The Twitch player and chat on /live/, in a real browser, against the real Content Security Policy.
//
// Checked: nothing is asked of Twitch until the button is pressed; pressing it loads the player and
// the chat for Sammy's channel, told this page's address and theme, with titles in the page's
// language; the player sits beside the chat on a wide screen and above it on a narrow one, with no
// sideways scrolling; without JavaScript the button is a link to Twitch; and nothing logs an
// error, so the security policy lets both frames load. Twitch is answered locally.
//
// Usage: node tools/test-live-watch.mjs [base-url]   (requires npm run preview)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const host = new URL(base).hostname;
const CHANNEL = 'https://www.twitch.tv/akasammythepuppy';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const same = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };

async function open(route, { width = 1440, height = 900, javaScriptEnabled = true, theme } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', javaScriptEnabled, colorScheme: theme });
  const page = await context.newPage();
  const state = { errors: [], twitch: [] };
  page.on('console', (message) => { if (message.type() === 'error') state.errors.push(message.text()); });
  page.on('pageerror', (error) => state.errors.push(String(error)));
  await context.route(/^https:\/\/(player|www)\.twitch\.tv\//, (request) => {
    state.twitch.push(request.request().url());
    return request.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Twitch</title><p>Twitch embed</p>' });
  });
  await page.goto(new URL(route, base).href, { waitUntil: 'load' });
  if (javaScriptEnabled) await page.getByRole('button', { name: 'Reject all' }).click().catch(() => {});
  return { context, page, state };
}

const box = (page, selector) => page.locator(selector).boundingBox();
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

try {
  // Wide screen: player beside chat.
  {
    const { context, page, state } = await open('/live/', { theme: 'dark' });
    const load = page.getByRole('link', { name: 'Load the stream and chat' });
    ok(await load.isVisible(), 'the load button is shown');
    same(state.twitch, [], 'nothing is asked of Twitch before the button is pressed');
    ok(!(await page.locator('[data-live-watch-chat]').isVisible()), 'the chat column waits for the stream');

    await load.click();
    const player = page.locator('[data-live-watch-player] iframe');
    const chat = page.locator('[data-live-watch-chat] iframe');
    await page.frameLocator('[data-live-watch-player] iframe').getByText('Twitch embed').waitFor({ timeout: 3000 });
    await page.frameLocator('[data-live-watch-chat] iframe').getByText('Twitch embed').waitFor({ timeout: 3000 });
    same(await player.getAttribute('src'), `https://player.twitch.tv/?channel=akasammythepuppy&parent=${host}&autoplay=true`);
    same(await chat.getAttribute('src'), `https://www.twitch.tv/embed/akasammythepuppy/chat?parent=${host}&darkpopout`, 'dark theme, dark chat');
    same(await player.getAttribute('title'), 'Sammy’s Twitch stream');
    same(await chat.getAttribute('title'), 'Twitch chat');
    ok(/fullscreen/.test(await player.getAttribute('allow')), 'the player may go full screen');
    same(state.twitch.length, 2, 'one request each for the player and the chat');

    const p = await box(page, '[data-live-watch-player]');
    const c = await box(page, '[data-live-watch-chat]');
    ok(c.x >= p.x + p.width && Math.abs(c.y - p.y) < 2, `chat beside the player (${JSON.stringify({ p, c })})`);
    ok(Math.abs(p.width / p.height - 16 / 9) < 0.02, 'the player is 16:9');
    ok(Math.abs(c.height - p.height) < 2, 'the chat is as tall as the player');
    ok(!(await sideways(page)), 'no sideways scrolling at 1440px');
    same(state.errors, [], 'no console errors, including a blocked frame');
    await context.close();
  }

  // Narrow screens: chat below the player, light theme, no sideways scrolling.
  for (const [width, height] of [[768, 1024], [375, 812], [320, 640]]) {
    const { context, page, state } = await open('/live/', { width, height, theme: 'light' });
    await page.getByRole('link', { name: 'Load the stream and chat' }).click();
    await page.locator('[data-live-watch-chat] iframe').waitFor();
    same(await page.getAttribute('[data-live-watch-chat] iframe', 'src'), `https://www.twitch.tv/embed/akasammythepuppy/chat?parent=${host}`, `${width}px: light theme, light chat`);
    const p = await box(page, '[data-live-watch-player]');
    const c = await box(page, '[data-live-watch-chat]');
    ok(c.y >= p.y + p.height && Math.abs(c.width - p.width) < 2, `${width}px: chat below the player, as wide`);
    ok(c.height >= 300, `${width}px: the chat has room (${c.height}px)`);
    ok(!(await sideways(page)), `${width}px: no sideways scrolling`);
    same(state.errors, [], `${width}px: no console errors`);
    await context.close();
  }

  // In Spanish the frames are titled in Spanish, and the page may still frame Twitch.
  {
    const { context, page, state } = await open('/es/live/');
    await page.locator('[data-live-watch-load]').click();
    await page.locator('[data-live-watch-chat] iframe').waitFor();
    ok((await page.getAttribute('[data-live-watch-chat] iframe', 'title')) !== 'Twitch chat', 'the chat title is translated');
    ok((await page.getAttribute('[data-live-watch-player] iframe', 'title')) !== 'Sammy’s Twitch stream', 'the player title is translated');
    await page.frameLocator('[data-live-watch-player] iframe').getByText('Twitch embed').waitFor({ timeout: 3000 });
    same(state.errors, [], '/es/live/: no console errors');
    await context.close();
  }

  // Without JavaScript the button is a link to the channel.
  {
    const { context, page } = await open('/live/', { javaScriptEnabled: false });
    same(await page.getAttribute('[data-live-watch-load]', 'href'), CHANNEL);
    ok(await page.locator('[data-live-watch-load]').isVisible(), 'the link shows without JavaScript');
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(`[live-watch] ${checks} checks passed`);
