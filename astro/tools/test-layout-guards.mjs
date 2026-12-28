#!/usr/bin/env node
// Layout faults found by the device-matrix design audit of 2026-12-24 (DESIGN-AUDIT.md), each
// checked where it happened, in a real browser. None of them was sideways overflow, so the
// responsive check passed through all of them.
//
//   - home: a scene's photo and its card do not overlap (1194, 1366, 1920px);
//   - the opened phone menu is opaque, in the dark and light themes (390px);
//   - Display settings: each text-size label fits its box (320, 360px);
//   - /accounts/, /social/, /timeline/: the breadcrumb is below the fixed header and off the
//     screen edge (390, 1366px);
//   - /community/: the "Sometimes…" lines are not cut off on a laptop (1366px);
//   - /schedule/: the calendar label is not at the screen edge on a phone (390px).
// The "DEVELOPMENT" heading split at 1366px is covered by tools/test-text-fit.mjs at that width.
//
// Usage: node tools/test-layout-guards.mjs [base-url]   (requires npm run preview)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };

async function open(route, width, { height = 900, theme } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  if (theme) await context.addInitScript((saved) => localStorage.setItem('sammy-display', saved), JSON.stringify({ theme }));
  const page = await context.newPage();
  await page.goto(new URL(route, base).href, { waitUntil: 'load' });
  await page.addStyleTag({ content: '*{content-visibility:visible!important}#cc-main{display:none!important}' });
  return { context, page };
}

try {
  for (const width of [1194, 1366, 1920]) {
    const { context, page } = await open('/', width);
    const scenes = await page.evaluate(() => [...document.querySelectorAll('.split-scene')].map((scene) => {
      const visual = scene.querySelector('.scene-visual').getBoundingClientRect();
      const copy = scene.querySelector('.scene-copy').getBoundingClientRect();
      return { id: scene.id, overlap: Math.min(visual.right, copy.right) - Math.max(visual.left, copy.left) };
    }));
    ok(scenes.length >= 4, `/ at ${width}px: the split scenes are there`);
    for (const scene of scenes) ok(scene.overlap <= 0, `/ at ${width}px: #${scene.id}'s card covers ${Math.round(scene.overlap)}px of its photo`);
    await context.close();
  }

  for (const theme of ['dark', 'light']) for (const route of ['/', '/about/']) {
    const { context, page } = await open(route, 390, { height: 844, theme });
    await page.click('.nav-toggle');
    await page.waitForTimeout(250);
    const background = await page.evaluate(() => getComputedStyle(document.querySelector('#site-nav')).backgroundColor);
    const alpha = /rgba\([^)]*,\s*([\d.]+)\)/.exec(background)?.[1];
    ok(alpha === undefined || Number(alpha) === 1, `${route} ${theme} at 390px: the open menu is see-through (${background})`);
    await context.close();
  }

  for (const width of [320, 360]) {
    const { context, page } = await open('/', width, { height: 700 });
    await page.click('.display-toggle');
    await page.waitForTimeout(250);
    const labels = await page.evaluate(() => [...document.querySelectorAll('.display-choices-three .display-option')].map((option) => {
      const box = option.getBoundingClientRect();
      const text = option.querySelector('span').getBoundingClientRect();
      return { text: option.textContent.trim(), fits: text.left >= box.left - 0.5 && text.right <= box.right + 0.5 };
    }));
    ok(labels.length === 3, `/ at ${width}px: three text sizes`);
    for (const label of labels) ok(label.fits, `/ at ${width}px: "${label.text}" runs out of its box`);
    await context.close();
  }

  for (const route of ['/accounts/', '/social/', '/timeline/']) for (const width of [390, 1366]) {
    const { context, page } = await open(route, width);
    const result = await page.evaluate(() => {
      const crumb = document.querySelector('main .breadcrumbs').getBoundingClientRect();
      return { top: crumb.top, left: crumb.left, header: document.querySelector('.site-header').getBoundingClientRect().bottom };
    });
    ok(result.top >= result.header, `${route} at ${width}px: the breadcrumb is under the header (${Math.round(result.top)} < ${Math.round(result.header)})`);
    ok(result.left >= 8, `${route} at ${width}px: the breadcrumb starts at x = ${Math.round(result.left)}`);
    await context.close();
  }

  {
    const { context, page } = await open('/community/', 1366);
    const run = await page.evaluate(() => { const element = document.querySelector('.community-moment-run'); return { scroll: element.scrollWidth, client: element.clientWidth }; });
    ok(run.scroll <= run.client + 1, `/community/ at 1366px: the moment lines are cut off (${run.scroll}px in ${run.client}px)`);
    await context.close();
  }

  {
    const { context, page } = await open('/schedule/', 390, { height: 844 });
    const edges = await page.evaluate(() => [...document.querySelectorAll('.schedule-calendar-label span')].map((span) => { const box = span.getBoundingClientRect(); return { left: box.left, right: box.right, width: document.documentElement.clientWidth }; }));
    ok(edges.length > 0, '/schedule/ at 390px: the calendar label is there');
    for (const edge of edges) ok(edge.left >= 4 && edge.right <= edge.width - 4, `/schedule/ at 390px: the calendar label touches the screen edge (${Math.round(edge.left)}..${Math.round(edge.right)})`);
    await context.close();
  }
  // The homepage intro and shared content cards stay readable on smaller viewports.
  for (const width of [320, 390, 768, 1024, 1440, 2560]) {
    const { context, page } = await open('/', width, { height: width <= 390 ? 640 : 900 });
    const metrics = await page.evaluate(() => {
      const size = selector => parseFloat(getComputedStyle(document.querySelector(selector)).fontSize);
      return { lead: size('.hero-lead'), copy: size('.scene-copy > p'), meta: size('.feed-updated'),
        viewport: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth };
    });
    ok(metrics.lead >= 16 && metrics.copy >= 16, '/ at ' + width + 'px: primary copy smaller than 16px');
    ok(metrics.meta >= 14, '/ at ' + width + 'px: feed freshness text smaller than 14px');
    ok(metrics.scroll <= metrics.viewport + 1, '/ at ' + width + 'px: page scrolls sideways');
    if (width <= 390 && await page.locator('.language-menu > summary').count()) {
      await page.locator('.language-menu > summary').click();
      const menu = await page.locator('.language-menu ul').boundingBox();
      ok(menu && menu.x >= -1 && menu.x + menu.width <= metrics.viewport + 1, '/ at ' + width + 'px: language menu exceeds viewport');
    }
    await context.close();
  }
  for (const route of ['/about/', '/social/posts/', '/blog/']) {
    const { context, page } = await open(route, 320, { height: 640 });
    const sizes = await page.locator('.flow-card p').evaluateAll(items => items.map(e => parseFloat(getComputedStyle(e).fontSize)));
    ok(sizes.length > 0 && sizes.every(size => size >= 16), route + ': shared card text smaller than 16px');
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`Layout guards: ${checks} checks passed`);
