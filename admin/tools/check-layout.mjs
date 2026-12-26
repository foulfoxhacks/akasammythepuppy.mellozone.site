#!/usr/bin/env node
// Measures every console page at phone, tablet, laptop and wide-screen sizes and fails when a page
// is wider than the window. A table may scroll inside its own .table-wrap; the page itself may not.
//
// It needs the console running locally, signed in with a test identity the way the creator
// site's Worker would sign it in:
//   npm run build && npm run preview     (wrangler dev on port 8796)
//   npm run test:layout                  (in another terminal)
// Playwright comes from ../astro, which already depends on it.

import { createRequire } from 'node:module';
import { encodeIdentity } from '../src/lib/identity.js';
import { GROUPS } from '../src/lib/navigation.js';

const require = createRequire(new URL('../../astro/package.json', import.meta.url));
const { chromium } = require('playwright');

const ORIGIN = process.env.CONSOLE_ORIGIN ?? 'http://127.0.0.1:8796';
const SIZES = [[320, 640], [375, 812], [390, 844], [768, 1024], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1600, 900], [1920, 1080], [2560, 1440]];

const now = Math.floor(Date.now() / 1000);
const identity = encodeIdentity({ login: 'layout-check', via: 'github', sid: 'layout-check', csrf: 'layout-check', authAt: now, exp: now + 3600 });

// Every page in the navigation, plus the forms its actions open.
const FORMS = ['/admin/content/new?collection=blog', '/admin/forms/new', '/admin/status/monitors/new', '/admin/webhooks/channels/new', '/admin/content/tags', '/admin/content/taxonomy', '/admin/media/orphans', '/admin/media/settings', '/admin/inbox/settings', '/admin/forms/blocklists', '/admin/records/identity', '/admin/records/projects', '/admin/autopost/2027-01-04'];
const routes = [...new Set([...GROUPS.flatMap((group) => group.items.map((item) => item.href)), ...FORMS])];

const browser = await chromium.launch();
const failures = [];
for (const [width, height] of SIZES) {
  const context = await browser.newContext({ viewport: { width, height }, extraHTTPHeaders: { 'x-admin-identity': identity } });
  const page = await context.newPage();
  for (const route of routes) {
    await page.goto(ORIGIN + route, { waitUntil: 'load' });
    const found = await page.evaluate(() => {
      const viewport = document.documentElement.clientWidth;
      const page = document.documentElement.scrollWidth;
      if (page <= viewport + 1) return null;
      // Name the innermost elements past the right edge, so the failure says what to fix.
      const past = [...document.querySelectorAll('body *')].filter((element) => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && box.right > viewport + 1 && ![...element.children].some((child) => child.getBoundingClientRect().right > viewport + 1);
      }).slice(0, 3).map((element) => `${element.tagName.toLowerCase()}${element.className && typeof element.className === 'string' ? '.' + element.className.trim().split(/\s+/).join('.') : ''}`);
      return { viewport, page, past };
    });
    if (found) failures.push(`${width}x${height} ${route}: page ${found.page}px wide in a ${found.viewport}px window (${found.past.join(', ')})`);
  }
  await context.close();
}
await browser.close();

if (failures.length) {
  console.error(failures.join('\n'));
  console.error(`\n${failures.length} page and size combinations are wider than the window.`);
  process.exit(1);
}
console.log(`Layout check passed: ${routes.length} console pages at ${SIZES.length} sizes, none wider than the window.`);
