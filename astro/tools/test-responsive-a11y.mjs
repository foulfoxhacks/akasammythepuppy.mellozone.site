#!/usr/bin/env node
// Accessibility and layout checks in the states tools/test-browser.mjs does not reach.
//
// test-browser.mjs runs axe once per route at 1440x900 with the page in its initial state. Three
// things were therefore never checked:
//   - narrow viewports, where the layout and the collapsed navigation are different UI
//   - the open mobile navigation, which is the state a keyboard or screen-reader user lands in
//   - print, where five malformed `@mediaprint` at-rules meant every print rule in
//     site-v18.css was silently inert
//
// Usage: node tools/test-responsive-a11y.mjs [base] [label]
// Requires the local preview (npm run preview) and a Chrome that playwright can launch.

import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { servedTranslations } from './served-translations.mjs';
import { sampleVideoRoutes } from './lib/route-sample.mjs';

const require = createRequire(import.meta.url);
const base = process.argv[2] || 'http://127.0.0.1:8787';
const label = process.argv[3] || 'responsive';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Use a simple report label');

const output = path.resolve('.astro/regression', label);
await fs.mkdir(output, { recursive: true });

const sitemap = await (await fetch(new URL('/sitemap.xml', base))).text();
const routes = sampleVideoRoutes([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]).pathname));
if (!routes.length) throw new Error(`No routes found in ${new URL('/sitemap.xml', base).href}`);
routes.push(...await servedTranslations(base));

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 }
];

// Print is checked on one route per stylesheet combination, because the defect this catches comes
// from a later stylesheet overriding the shared print ink rules with !important. /work/ loads
// flow-work.css, /connect/ loads connect-v20.css, /media-kit/ loads media-kit.css,
// /blog/ loads content-v1.css, /projects/ loads projects-v1.css, and / is the only page that does
// not load site-v18.css at all.
const PRINT_ROUTES = ['/', '/about/', '/community/', '/schedule/', '/work/', '/connect/', '/media-kit/', '/projects/', '/blog/', '/press/'];

const axeSource = await fs.readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
// The site sends a strict CSP with per-hash inline script allowances and no 'unsafe-inline', so
// axe has to arrive through the debugger rather than a script tag.
const runAxe = async (page) => {
  await page.evaluate(axeSource);
  return page.evaluate(() => axe.run(document, { resultTypes: ['violations'] }));
};

const report = { base, date: new Date().toISOString(), checks: [], failures: [] };
const fail = (route, check, detail) => report.failures.push({ route, check, detail });
const summarize = (violations) => violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help }));

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({ colorScheme: 'dark', 
      viewport: { width: viewport.width, height: viewport.height },
      extraHTTPHeaders: { DNT: '1', 'Sec-GPC': '1' }
    });
    for (const route of routes) {
      const page = await context.newPage();
      await page.goto(new URL(route, base).href, { waitUntil: 'load' });

      const closed = await runAxe(page);
      if (closed.violations.length) fail(route, `axe ${viewport.name}`, summarize(closed.violations));

      // No content past the right edge.
      //
      // This used to compare document.documentElement.scrollWidth against clientWidth, which could
      // never fail: the site sets `body { overflow-x: hidden }`, so scrollWidth is clamped to the
      // viewport and overflowing content is silently clipped rather than scrolled. Content can be
      // cut off while that check reports a clean page.
      //
      // So measure element edges instead, and exclude the two legitimate cases: decorative
      // elements deliberately bled off-canvas (the home page's portal glow, the About watermark
      // number — absolutely positioned, pointer-events:none, behind the content), and anything
      // inside an ancestor that clips or scrolls on its own.
      const overflow = await page.evaluate(() => {
        const viewportWidth = document.documentElement.clientWidth;
        const isDecorative = (element, style) => style.pointerEvents === 'none'
          || element.getAttribute('aria-hidden') === 'true'
          || Number.parseInt(style.zIndex, 10) < 0;
        // Only a SCROLLING ancestor excuses overflow, because the reader can still reach the
        // content. An ancestor with overflow:hidden or clip does not: there the content is cut off,
        // which is the failure this check exists to catch.
        const isInsideScroller = (element) => {
          for (let parent = element.parentElement; parent; parent = parent.parentElement) {
            if (parent === document.body || parent === document.documentElement) continue;
            const { overflowX, overflowY } = getComputedStyle(parent);
            if (['auto', 'scroll'].includes(overflowX) || ['auto', 'scroll'].includes(overflowY)) return true;
          }
          return false;
        };
        const carriesContent = (element) => [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim().length > 1)
          || element.matches('a,button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])');

        const offenders = new Map();
        for (const element of document.querySelectorAll('body *')) {
          const style = getComputedStyle(element);
          if (style.display === 'none' || style.visibility === 'hidden' || style.position === 'fixed') continue;
          const rect = element.getBoundingClientRect();
          if (!rect.width || !rect.height) continue;
          if (rect.right <= viewportWidth + 1) continue;
          // The Keep Android Open ticker moves its whole message past the reader, with a pause
          // button; held still for reduced motion it scrolls instead, which isInsideScroller covers.
          if (element.closest('[data-android-ticker][data-moving]')) continue;
          // The community logos move past the reader the same way, and stop on hover or focus. On a
          // touch screen or with reduced motion they scroll instead, which isInsideScroller covers.
          if (element.closest('[data-marquee]')) continue;
          if (!carriesContent(element) || isDecorative(element, style) || isInsideScroller(element)) continue;
          const selector = element.tagName.toLowerCase()
            + (typeof element.className === 'string' && element.className ? `.${element.className.trim().split(/\s+/)[0]}` : '');
          if (!offenders.has(selector) || offenders.get(selector).right < rect.right) {
            offenders.set(selector, { selector, right: Math.round(rect.right), text: (element.textContent || '').trim().slice(0, 50) });
          }
        }
        return { viewportWidth, offenders: [...offenders.values()].sort((a, b) => b.right - a.right).slice(0, 8) };
      });
      if (overflow.offenders.length) {
        fail(route, `content past the right edge ${viewport.name}`, overflow);
      }

      const toggle = page.locator('.nav-toggle');
      let openState = null;
      if (await toggle.count() && await toggle.isVisible()) {
        await toggle.focus();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(350);
        const expanded = await toggle.getAttribute('aria-expanded');
        if (expanded !== 'true') fail(route, `nav aria-expanded ${viewport.name}`, expanded);

        const open = await runAxe(page);
        if (open.violations.length) fail(route, `axe ${viewport.name} nav open`, summarize(open.violations));

        // Every entry in the open menu has to be reachable and visible, not just present.
        const hiddenEntries = await page.evaluate(() => [...document.querySelectorAll('.site-nav a')]
          .filter((link) => link.offsetParent === null)
          .map((link) => link.getAttribute('href')));
        if (hiddenEntries.length) fail(route, `nav entries not visible when open ${viewport.name}`, hiddenEntries);

        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
        const afterEscape = await toggle.getAttribute('aria-expanded');
        if (afterEscape !== 'false') fail(route, `Escape should close the navigation ${viewport.name}`, afterEscape);
        openState = { expanded, afterEscape, violations: open.violations.length };
      }

      report.checks.push({ route, viewport: viewport.name, violations: closed.violations.length, overflowing: overflow.offenders.length, openState });
      await page.close();
    }
    await context.close();
  }

  // Print: the header is hidden and the document prints on a light background.
  const printContext = await browser.newContext({ colorScheme: 'dark', viewport: { width: 1280, height: 900 } });
  for (const route of PRINT_ROUTES) {
    if (!routes.includes(route)) continue;
    const page = await printContext.newPage();
    await page.goto(new URL(route, base).href, { waitUntil: 'load' });
    await page.emulateMedia({ media: 'print' });
    const printed = await page.evaluate(() => {
      // Browsers drop background colours when printing, so every piece of text has to be dark
      // enough to read on white paper. A transparent fill colour means a gradient heading that
      // prints as nothing at all.
      const luminance = (value) => {
        const parts = value.match(/[\d.]+/g)?.map(Number) ?? [];
        if (parts.length < 3) return null;
        if (parts.length > 3 && parts[3] === 0) return 'transparent';
        return Math.round(0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]);
      };
      const header = document.querySelector('.site-header');
      const sampled = [...document.querySelectorAll('h1, h2, main p, main li, main a, .content-body p')]
        .slice(0, 60)
        .map((element) => {
          const style = getComputedStyle(element);
          const ink = style.webkitTextFillColor && style.webkitTextFillColor !== 'currentcolor'
            ? style.webkitTextFillColor
            : style.color;
          return { tag: element.tagName.toLowerCase(), ink, brightness: luminance(ink) };
        });
      return {
        headerDisplay: header ? getComputedStyle(header).display : 'absent',
        bodyBackground: getComputedStyle(document.body).backgroundColor,
        bodyColor: getComputedStyle(document.body).color,
        tooLight: sampled.filter((s) => s.brightness === 'transparent' || (typeof s.brightness === 'number' && s.brightness > 140)),
        sampled: sampled.length
      };
    });
    if (printed.headerDisplay !== 'none') {
      fail(route, 'print stylesheet inert', { headerDisplay: printed.headerDisplay, hint: 'site-header should be hidden when printing' });
    }
    if (printed.tooLight.length) {
      fail(route, 'print text too light for white paper', printed.tooLight.slice(0, 6));
    }
    report.checks.push({ route, viewport: 'print', printed: { ...printed, tooLight: printed.tooLight.length } });
    await page.close();
  }
  await printContext.close();
} finally {
  await browser.close();
}

await fs.writeFile(path.join(output, 'responsive-a11y.json'), JSON.stringify(report, null, 2));
for (const check of report.checks) {
  const detail = check.viewport === 'print'
    ? `print header ${check.printed.headerDisplay}, ${check.printed.sampled} text samples, ${check.printed.tooLight} too light`
    : `${check.violations} violation(s), ${check.overflowing} overflowing${check.openState ? `, nav open ${check.openState.violations} violation(s)` : ', no collapsed nav'}`;
  console.log(`${check.viewport.padEnd(7)} ${check.route}: ${detail}`);
}
console.log(`\nReport: ${output}; ${report.failures.length} failure(s) across ${report.checks.length} checks`);
if (report.failures.length) {
  for (const failure of report.failures) console.error(`FAIL ${failure.route} [${failure.check}] ${JSON.stringify(failure.detail)}`);
  process.exitCode = 1;
}
