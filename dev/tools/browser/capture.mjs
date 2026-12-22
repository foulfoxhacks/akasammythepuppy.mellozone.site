// Captures screenshots of the built site for design review and measures load metrics in Chrome.
// Usage: node tools/browser/capture.mjs <out-dir> [base-url]
// Needs a running preview of dist/ (npm run build, then astro preview).
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? 'test-results/capture';
const base = process.argv[3] ?? 'http://localhost:4322';
mkdirSync(out, { recursive: true });

const PAGES = ['/', '/tools/', '/tools/pearconnect/', '/tools/tikcord/', '/tools/sdrnova-t25/', '/releases/', '/changelog/', '/changelog/the-fox-manual/', '/case-studies/furry-con-archives/', '/about/', '/contribute/', '/blog/', '/no-such-page/'];
const SIZES = [
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
  { name: 'phone', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
];

const browser = await chromium.launch({ channel: 'chrome' });
const metrics = [];

for (const size of SIZES) {
  for (const path of PAGES) {
    // A fresh context per page, so every measurement is a cold cache.
    const context = await browser.newContext({ viewport: size.viewport, isMobile: size.isMobile, hasTouch: size.hasTouch, deviceScaleFactor: size.deviceScaleFactor ?? 1, colorScheme: 'dark' });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__lcp = 0;
      window.__cls = 0;
      new PerformanceObserver((list) => list.getEntries().forEach((entry) => { window.__lcp = entry.startTime; window.__lcpEl = entry.element ? entry.element.tagName + '.' + String(entry.element.className).split(' ')[0] : ''; })).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => list.getEntries().forEach((entry) => { if (!entry.hadRecentInput) window.__cls += entry.value; })).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    const m = await page.evaluate(() => {
      const resources = performance.getEntriesByType('resource');
      const nav = performance.getEntriesByType('navigation')[0];
      const bytes = (filter) => resources.filter(filter).reduce((sum, entry) => sum + (entry.transferSize || 0), 0);
      return {
        lcp: Math.round(window.__lcp),
        lcpElement: window.__lcpEl,
        cls: Number(window.__cls.toFixed(4)),
        domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
        htmlBytes: nav.transferSize,
        jsBytes: bytes((entry) => entry.name.endsWith('.js')),
        cssBytes: bytes((entry) => entry.name.endsWith('.css')),
        fontBytes: bytes((entry) => /\.woff2?$/.test(entry.name)),
        totalBytes: nav.transferSize + bytes(() => true),
        requests: resources.length + 1,
      };
    });
    metrics.push({ path, size: size.name, ...m });
    // Screenshots last: a full-page capture resizes the viewport and would add layout and paint entries.
    const slug = (path.replace(/\//g, '_').replace(/^_|_$/g, '') || 'home') + '-' + size.name;
    await page.screenshot({ path: join(out, `${slug}-top.png`) });
    // Walk down the page so lazy images load, then back to the top for the full capture.
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) {
        scrollTo({ top: y, behavior: 'instant' });
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      scrollTo({ top: 0, behavior: 'instant' });
    });
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: join(out, `${slug}-full.png`), fullPage: true });
    await context.close();
  }
}

// States a static capture misses: the assembly mid-explode, the light theme, the phone menu.
const states = [
  { name: 'explode-desktop', size: SIZES[0], scroll: 450 },
  { name: 'explode-phone', size: SIZES[1], scroll: 450 },
  { name: 'light-desktop', size: SIZES[0], scroll: 300, theme: 'light' },
  { name: 'menu-phone', size: SIZES[1], scroll: 0, menu: true },
];
for (const state of states) {
  const { size } = state;
  const context = await browser.newContext({ viewport: size.viewport, isMobile: size.isMobile, hasTouch: size.hasTouch, deviceScaleFactor: size.deviceScaleFactor ?? 1, colorScheme: 'dark' });
  if (state.theme) await context.addInitScript((theme) => localStorage.setItem('sammy-display', JSON.stringify({ theme })), state.theme);
  const page = await context.newPage();
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.locator('[data-scene][data-state="live"]').waitFor({ timeout: 15_000 }).catch(() => {});
  // Wheel scrolling, so the scroll-linked scrub runs as it does for a visitor.
  for (let y = 0; y < state.scroll; y += 150) await page.mouse.wheel(0, 150);
  await page.waitForTimeout(1600);
  if (state.menu) await page.locator('[data-menu-toggle]').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, `state-${state.name}.png`) });
  await context.close();
}

await browser.close();
writeFileSync(join(out, 'metrics.json'), JSON.stringify(metrics, null, 2));
console.table(metrics);
