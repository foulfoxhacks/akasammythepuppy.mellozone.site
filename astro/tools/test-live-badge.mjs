#!/usr/bin/env node
// The live badge in the header, shown the only way it is ever shown: by a fresh live snapshot.
//
// The badge is hidden on almost every page load, so no other suite ever sees it. Each page here gets
// a stand-in /api/feeds/live and is compared with the same page without the badge: the badge must
// fit without moving anything, pass colour contrast in every theme, and stay away whenever the
// snapshot cannot be trusted.
//
// Usage: node tools/test-live-badge.mjs [base-url]   (requires npm run preview)

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const axeSource = await fs.readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const base = process.argv[2] || 'http://127.0.0.1:8787';
// The home page styles its header on its own stylesheet, and the longest labels are in Spanish.
const ROUTES = ['/', '/about/', '/es/about/', '/ru/about/', '/ja/live/'];
const WIDTHS = [320, 390, 608, 609, 768, 1024, 1440];
const THEMES = ['dark', 'light', 'contrast'];
const SETTLE_MS = 1900;

const snapshot = (polledAt, live = true) => ({ live, platform: 'twitch', channel: 'akasammythepuppy', updatedAt: polledAt, polledAt });
const fresh = () => snapshot(new Date().toISOString());
const combined = (platforms, polledAt = new Date().toISOString()) => ({
  live: platforms.length > 0,
  platform: platforms[0] ?? 'twitch',
  platforms,
  channel: 'akasammythepuppy',
  updatedAt: polledAt,
  polledAt,
  twitch: { live: platforms.includes('twitch'), polledAt },
  tiktok: { live: platforms.includes('tiktok'), polledAt }
});

async function open(browser, route, { width = 1024, theme = 'dark', reducedMotion = 'reduce', answer }) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion });
  await context.addInitScript((saved) => localStorage.setItem('sammy-display', saved), JSON.stringify({ theme }));
  const page = await context.newPage();
  await page.route('**/api/feeds/live', answer);
  await page.goto(new URL(route, base).href, { waitUntil: 'load' });
  await page.waitForTimeout(SETTLE_MS);
  return { context, page };
}

const measure = (page) => page.evaluate(() => {
  const box = (selector) => {
    const rect = document.querySelector(selector).getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
  };
  const badge = document.querySelector('[data-live-badge]');
  return {
    shown: !badge.hidden && badge.getBoundingClientRect().width > 0,
    badge: box('[data-live-badge]'),
    brandName: box('.brand-copy strong'),
    toggle: box('.nav-toggle'),
    header: box('.header-inner'),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});

const answerWith = (body) => (route) => route.fulfill({ json: body });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let checks = 0;
try {
  for (const route of ROUTES) for (const width of WIDTHS) {
    const label = `${route} at ${width}px`;
    const without = await open(browser, route, { width, answer: answerWith(snapshot(new Date().toISOString(), false)) });
    const before = await measure(without.page);
    await without.context.close();
    const withBadge = await open(browser, route, { width, answer: answerWith(fresh()) });
    const after = await measure(withBadge.page);
    await withBadge.context.close();

    assert.equal(before.shown, false, `${label}: badge shown while offline`);
    assert.equal(after.shown, true, `${label}: badge missing while live`);
    assert.equal(after.overflow, 0, `${label}: page overflows`);
    assert.equal(after.brandName.height, before.brandName.height, `${label}: the name wraps further with the badge`);
    assert.equal(after.toggle.width, before.toggle.width, `${label}: the menu button shrank`);
    assert.equal(after.header.height, before.header.height, `${label}: the header grew`);
    assert.ok(after.badge.width >= 24 && after.badge.height >= 24, `${label}: the badge is too small to tap`);
    checks += 1;
  }

  for (const theme of THEMES) for (const width of [390, 1024]) {
    const { context, page } = await open(browser, '/about/', { width, theme, answer: answerWith(fresh()) });
    await page.evaluate(axeSource);
    const { violations } = await page.evaluate(() => axe.run('.site-header .live-badge', {
      runOnly: { type: 'rule', values: ['color-contrast', 'link-name', 'target-size'] }
    }));
    assert.deepEqual(violations.map(({ id }) => id), [], `${theme} at ${width}px`);
    await context.close();
    checks += 1;
  }

  const untrusted = {
    'a snapshot polled eleven minutes ago': answerWith(snapshot(new Date(Date.now() - 11 * 60000).toISOString())),
    'a snapshot with no polledAt': answerWith({ live: true, platform: 'twitch', updatedAt: new Date().toISOString() }),
    'a failing feed': (route) => route.fulfill({ status: 500, body: 'unavailable' }),
    'an unreachable feed': (route) => route.abort()
  };
  for (const [name, answer] of Object.entries(untrusted)) {
    const { context, page } = await open(browser, '/about/', { answer });
    assert.equal((await measure(page)).shown, false, `badge shown for ${name}`);
    await context.close();
    checks += 1;
  }

  // TikTok and both platforms: the badge names what it can see, in the page's language.
  for (const [route, platforms, label] of [
    ['/about/', ['tiktok'], 'LIVE now on TikTok'],
    ['/about/', ['twitch', 'tiktok'], 'LIVE now on Twitch and TikTok'],
    ['/es/about/', ['tiktok'], 'EN VIVO ahora en TikTok'],
    ['/ja/about/', ['twitch', 'tiktok'], 'TwitchとTikTokでライブ配信中'],
    // Twitch alone was the label that stayed in English on translated pages (2026-11-12).
    ['/es/about/', ['twitch'], 'EN VIVO ahora en Twitch'],
    ['/ru/about/', ['twitch'], 'Сейчас в эфире на Twitch'],
    ['/pt-br/about/', ['tiktok'], 'AO VIVO agora no TikTok']
  ]) {
    const { context, page } = await open(browser, route, { answer: answerWith(combined(platforms)) });
    assert.equal((await measure(page)).shown, true, `${route} with ${platforms.join('+')}: badge missing`);
    assert.equal(await page.getAttribute('[data-live-badge]', 'aria-label'), label, `${route} with ${platforms.join('+')}: label`);
    assert.equal(await page.getAttribute('[data-live-badge]', 'data-platforms'), platforms.join(' '));
    await context.close();
    checks += 1;
  }

  // Each platform ages on its own: a stale TikTok check does not hide a fresh Twitch one.
  {
    const stale = new Date(Date.now() - 11 * 60000).toISOString();
    const now = new Date().toISOString();
    const { context, page } = await open(browser, '/about/', {
      answer: answerWith({
        live: true,
        platform: 'twitch',
        platforms: ['twitch', 'tiktok'],
        updatedAt: now,
        polledAt: now,
        twitch: { live: true, polledAt: now },
        tiktok: { live: true, polledAt: stale }
      })
    });
    assert.equal(await page.getAttribute('[data-live-badge]', 'aria-label'), 'LIVE now on Twitch', 'a stale TikTok hid a fresh Twitch');
    await context.close();
    checks += 1;
  }

  // The outline is a static green signal. Only the red dot pulses via transform/opacity,
  // and reduced-motion visitors must not receive ongoing motion.
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const { context, page } = await open(browser, '/about/', { reducedMotion, answer: answerWith(fresh()) });
    const ring = await page.evaluate(() => {
      const badge = document.querySelector('[data-live-badge]');
      const style = getComputedStyle(badge);
      const dot = getComputedStyle(badge, '::before');
      const pulse = badge.getAnimations({ subtree: true }).find(animation => animation.animationName === 'live-pulse');
      const properties = pulse?.effect?.getKeyframes().flatMap(frame =>
        Object.keys(frame).filter(key => !['offset', 'computedOffset', 'easing', 'composite'].includes(key))) ?? [];
      return { name: style.animationName, line: style.outlineStyle, color: style.outlineColor,
        width: style.outlineWidth, dotColor: dot.backgroundColor, pulse: dot.animationName,
        duration: parseFloat(dot.animationDuration), iterations: dot.animationIterationCount, properties };
    });
    assert.equal(ring.name, 'none', 'the outline must not animate and repaint');
    assert.equal(ring.line, 'solid');
    assert.equal(ring.width, '2px');
    assert.equal(ring.color, 'rgb(61, 220, 151)');
    assert.equal(ring.dotColor, 'rgb(255, 59, 92)');
    if (reducedMotion === 'no-preference') {
      assert.equal(ring.pulse, 'live-pulse');
      assert.equal(ring.iterations, 'infinite');
      assert.deepEqual([...new Set(ring.properties)].sort(), ['opacity', 'transform']);
    } else {
      assert.ok(ring.pulse === 'none' || (ring.iterations === '1' && ring.duration <= 0.001),
        'reduced motion must not keep the dot pulsing');
    }
    await context.close();
    checks += 1;
  }

  // The badge links to the live page, so that page must not disagree with it.
  const statusLine = (page) => page.evaluate(() => {
    const label = document.querySelector('.live-state-label');
    const deck = document.querySelector('.live-state-deck');
    return { text: label.textContent.trim(), state: label.dataset.liveState, deckShown: deck.getBoundingClientRect().height > 0, badge: document.querySelector('[data-live-badge]').getAttribute('aria-label') };
  });
  for (const route of ['/live/', '/es/live/', '/ja/live/']) {
    const offline = await open(browser, route, { answer: answerWith(snapshot(new Date().toISOString(), false)) });
    const before = await statusLine(offline.page);
    await offline.context.close();
    assert.equal(before.state, 'offline', `${route} while offline`);
    assert.equal(before.deckShown, true, `${route} keeps its offline text while offline`);

    const live = await open(browser, route, { answer: answerWith(fresh()) });
    const during = await statusLine(live.page);
    assert.equal(during.state, 'live', `${route} while live`);
    assert.equal(during.text, during.badge, `${route} says what the badge says`);
    assert.equal(during.deckShown, false, `${route} hides "no active stream" while live`);

    // And back again when the stream ends, in the same tab.
    await live.page.unroute('**/api/feeds/live');
    await live.page.route('**/api/feeds/live', answerWith(snapshot(new Date().toISOString(), false)));
    await live.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await live.page.waitForTimeout(300);
    const after = await statusLine(live.page);
    assert.deepEqual({ text: after.text, state: after.state, deckShown: after.deckShown }, { text: before.text, state: 'offline', deckShown: true }, `${route} after the stream`);
    await live.context.close();
    checks += 1;
  }

  // Coming back to a tab re-checks, so a stream that ended while it was hidden clears the badge.
  const { context, page } = await open(browser, '/about/', { answer: answerWith(fresh()) });
  await page.unroute('**/api/feeds/live');
  await page.route('**/api/feeds/live', answerWith(snapshot(new Date().toISOString(), false)));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  assert.equal((await measure(page)).shown, false, 'badge stayed after the stream ended');
  await context.close();
  checks += 1;

  console.log(`[live-badge] ${checks} checks passed`);
} finally {
  await browser.close();
}
