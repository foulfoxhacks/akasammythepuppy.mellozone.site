#!/usr/bin/env node
// The header and the corner buttons on the narrowest screens, in a real browser.
//
// The narrow-screen header rules in src/styles/site-display.css once pointed at the language menu
// as a direct child of .header-inner. It moved into .header-tools with the display button, the
// rules matched nothing, and at 320px the name ran under the language button while every test
// still passed: the responsive check starts at 390px, and the overlap was not overflow.
//
// Checked at 320, 360, 390 and 768px, on the home page and an inner page:
//   - the name and "Creator Page" end before the first header button, with no overlap;
//   - the name takes at most two lines;
//   - every header button is at least 24px square (WCAG 2.5.8);
//   - the page does not scroll sideways.
// And at 375px, after the cookie choice: at the end of the page the Ko-fi and Discord buttons do
// not cover the footer's last row.
//
// Usage: node tools/test-header-fit.mjs [base-url]   (requires npm run preview)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };

const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

try {
  for (const route of ['/', '/about/']) {
    for (const width of [320, 360, 390, 768]) {
      const context = await browser.newContext({ viewport: { width, height: 700 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await page.goto(new URL(route, base).href, { waitUntil: 'load' });
      const result = await page.evaluate(() => {
        const rect = (element) => {
          const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
          return { left, right, top, bottom, width, height };
        };
        const visible = (element) => element && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
        const name = document.querySelector('.site-header .brand-copy strong');
        const tagline = document.querySelector('.site-header .brand-copy small');
        const buttons = [...document.querySelectorAll('.site-header .header-tools > .language-menu > summary, .site-header .header-tools > .display-toggle, .site-header .nav-toggle')]
          .filter(visible).map(rect);
        const lineHeight = parseFloat(getComputedStyle(name).lineHeight);
        return {
          text: [name, tagline].filter(visible).map(rect),
          nameLines: Math.round(name.getBoundingClientRect().height / lineHeight),
          buttons,
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth
        };
      });
      const where = `${route} at ${width}px`;
      ok(result.buttons.length >= 2, `${where}: the header buttons are visible`);
      for (const text of result.text) {
        for (const button of result.buttons) ok(!overlaps(text, button), `${where}: the name overlaps a header button`);
      }
      ok(result.nameLines <= 2, `${where}: the name takes ${result.nameLines} lines`);
      for (const button of result.buttons) ok(button.width >= 24 && button.height >= 24, `${where}: a header button is ${Math.round(button.width)}x${Math.round(button.height)}px`);
      ok(result.sideways <= 0, `${where}: the page scrolls ${result.sideways}px sideways`);
      await context.close();
    }
  }

  // The corner buttons wait for the cookie choice, so answer it, then look at the end of the page.
  for (const route of ['/', '/connect/']) {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(new URL(route, base).href, { waitUntil: 'load' });
    const reject = page.getByRole('button', { name: 'Reject all', exact: true });
    await reject.waitFor();
    await reject.click();
    await page.locator('.site-floater-discord').waitFor({ state: 'visible', timeout: 5000 });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(200);
    const result = await page.evaluate(() => {
      const rect = (element) => element.getBoundingClientRect();
      const inner = document.querySelector('.site-footer .site-footer-inner');
      const children = [...inner.children].filter((child) => child.getClientRects().length);
      const last = children.at(-1);
      // The last row's own text and links, not the row's box, which spans the whole width.
      const parts = [...last.querySelectorAll('a, p, span, small, strong')].filter((element) => element.getClientRects().length && element.textContent.trim()).map(rect);
      const floaters = [...document.querySelectorAll('.site-floater')].filter((element) => element.getClientRects().length).map(rect);
      return { parts: parts.map(({ left, right, top, bottom }) => ({ left, right, top, bottom })), floaters: floaters.map(({ left, right, top, bottom }) => ({ left, right, top, bottom })) };
    });
    ok(result.floaters.length === 2, `${route}: both corner buttons are shown after the cookie choice`);
    ok(result.parts.length > 0, `${route}: the footer's last row has text`);
    for (const part of result.parts) {
      for (const floater of result.floaters) ok(!overlaps(part, floater), `${route}: a corner button covers the footer's last row`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`Header fit: ${checks} checks passed`);
