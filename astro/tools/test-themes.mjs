#!/usr/bin/env node
// The light and high-contrast themes must be readable on every page.
//
// Both themes are generated from the dark design by tools/derive-theme-css.mjs, which maps every
// colour by its role. A mapping can only be judged on the rendered page, where a colour meets the
// background actually behind it, so this loads every sitemap route plus the error page in each
// theme, saved the way the Display settings panel saves it, and runs axe's colour-contrast and
// link-distinction rules. Any violation fails.
//
// It also checks that the saved theme is in place before any script of the page's own runs, which
// is what keeps the page from flashing dark first.
//
// Usage: node tools/test-themes.mjs [base] [width...]   (requires npm run preview)
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { servedTranslations } from './served-translations.mjs';
import { sampleVideoRoutes } from './lib/route-sample.mjs';

const require = createRequire(import.meta.url);
const axeSource = await fs.readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const [base = 'http://127.0.0.1:8787', ...widthArgs] = process.argv.slice(2);
const WIDTHS = widthArgs.length ? widthArgs.map(Number) : [1280, 390];
const THEMES = ['light', 'contrast'];
const sitemap = await (await fetch(new URL('/sitemap.xml', base))).text();
const routes = sampleVideoRoutes([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]).pathname));
if (!routes.length) throw new Error(`No routes in ${new URL('/sitemap.xml', base).href}`);
routes.push(...await servedTranslations(base), '/missing-page-for-theme-check/');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const failures = [];
let checked = 0;
try {
  for (const theme of THEMES) for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', colorScheme: 'dark' });
    await context.addInitScript((saved) => {
      localStorage.setItem('sammy-display', saved);
      // Record the theme as the page's own scripts first see it.
      document.addEventListener('DOMContentLoaded', () => { window.__themeAtLoad = document.documentElement.dataset.theme; }, { once: true });
    }, JSON.stringify({ theme }));
    const page = await context.newPage();
    for (const route of routes) {
      await page.goto(new URL(route, base).href, { waitUntil: 'load' });
      await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
      await page.waitForTimeout(150);
      const atLoad = await page.evaluate(() => window.__themeAtLoad);
      if (atLoad !== theme) failures.push(`${route} ${theme} ${width}px: theme at DOMContentLoaded was ${atLoad}`);
      await page.evaluate(axeSource);
      const result = await page.evaluate(async () => axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast', 'link-in-text-block'] } }));
      for (const violation of result.violations) {
        for (const node of violation.nodes) {
          const data = node.any.find((check) => check.data?.contrastRatio)?.data;
          const detail = data ? ` ${data.contrastRatio}:1 (${data.fgColor} on ${data.bgColor}, needs ${data.expectedContrastRatio})` : '';
          failures.push(`${route} ${theme} ${width}px: ${violation.id} ${node.target.join(' ')}${detail}`);
        }
      }
      checked += 1;
    }
    await context.close();
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(failures.join('\n'));
  console.error(`\n[themes] ${failures.length} problem(s) across ${checked} page loads`);
  process.exit(1);
}
console.log(`[themes] light and high contrast pass colour contrast on ${routes.length} routes at ${WIDTHS.join(', ')}px`);
