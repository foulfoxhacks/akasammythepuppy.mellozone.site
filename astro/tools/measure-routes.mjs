#!/usr/bin/env node
// Measures what each route costs a visitor, against a running site (npm run preview, or the live
// origin), so performance work starts from numbers rather than guesses.
//
//   node tools/measure-routes.mjs [base] [label] [route,route,...]
//
// For each route, on a phone (Moto G-class viewport, 4x CPU slowdown) and a desktop, with an
// empty cache and again with a warm one: bytes transferred by resource type (as the network
// delivered them, compressed), request counts, third-party hosts, Largest Contentful Paint and its
// element, Cumulative Layout Shift, the long tasks over 50 ms (the lab stand-in for Total Blocking
// Time), DOM size, and Time to First Byte. Writes .astro/perf/<label>/routes.json and prints a table.
//
// Numbers from a local preview have no real network latency: compare runs with each other, and
// with Lighthouse and field data, never with a promise.

import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://127.0.0.1:8787';
const label = process.argv[3] || 'local';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Use a simple label');
export const DEFAULT_ROUTES = ['/', '/about/', '/work/', '/community/', '/schedule/', '/live/', '/connect/', '/blog/', '/changelog/', '/projects/', '/media-kit/', '/social/', '/avatars/', '/press/', '/accounts/', '/timeline/', '/guestbook/', '/privacy/', '/es/', '/blog/back-to-streaming/', '/social/videos/wee-woo-literally-get-out-the-way/'];
const routes = process.argv[4] ? process.argv[4].split(',') : DEFAULT_ROUTES;
const PROFILES = {
  mobile: { viewport: { width: 412, height: 823 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, cpu: 4 },
  desktop: { viewport: { width: 1350, height: 940 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, cpu: 1 }
};

const OBSERVE = () => {
  window.__perf = { lcp: null, lcpElement: null, cls: 0, longTasks: [] };
  new PerformanceObserver((list) => { for (const entry of list.getEntries()) { window.__perf.lcp = entry.startTime; const el = entry.element; window.__perf.lcpElement = el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}${el.currentSrc ? ` ${new URL(el.currentSrc).pathname}` : ''}` : null; } }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__perf.cls += entry.value; }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => { for (const entry of list.getEntries()) window.__perf.longTasks.push(entry.duration); }).observe({ type: 'longtask', buffered: true });
};

async function measure(browser, profileName, route, warm) {
  const profile = PROFILES[profileName];
  const context = await browser.newContext({ viewport: profile.viewport, deviceScaleFactor: profile.deviceScaleFactor, isMobile: profile.isMobile, hasTouch: profile.hasTouch, colorScheme: 'dark', serviceWorkers: 'block' });
  await context.addInitScript(OBSERVE);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
  const requests = new Map();
  cdp.on('Network.responseReceived', ({ requestId, response, type }) => requests.set(requestId, { url: response.url, type: String(type || 'Other').toLowerCase(), status: response.status, fromCache: response.fromDiskCache || response.fromServiceWorker || false, bytes: 0 }));
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => { const entry = requests.get(requestId); if (entry) entry.bytes = encodedDataLength; });
  const origin = new URL(base).origin;
  if (warm) { await page.goto(base + route, { waitUntil: 'load' }); requests.clear(); }
  const response = await page.goto(base + route, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  // Interaction ends LCP observation, as it does for a real visitor; then read the results.
  const result = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    return { ...window.__perf, ttfb: nav ? nav.responseStart - nav.requestStart : null, domNodes: document.getElementsByTagName('*').length, overflow: document.documentElement.scrollWidth - innerWidth };
  });
  const byType = {};
  const thirdParty = {};
  let total = 0;
  for (const entry of requests.values()) {
    if (entry.url.startsWith('data:')) continue;
    const kind = { script: 'js', stylesheet: 'css', image: 'image', font: 'font', document: 'html', fetch: 'fetch', xhr: 'fetch' }[entry.type] ?? 'other';
    byType[kind] ??= { requests: 0, bytes: 0 };
    byType[kind].requests += 1;
    byType[kind].bytes += entry.bytes;
    total += entry.bytes;
    const host = new URL(entry.url).origin;
    if (host !== origin) { thirdParty[new URL(entry.url).host] ??= { requests: 0, bytes: 0 }; thirdParty[new URL(entry.url).host].requests += 1; thirdParty[new URL(entry.url).host].bytes += entry.bytes; }
  }
  await context.close();
  const longTasks = result.longTasks;
  return {
    route, profile: profileName, cache: warm ? 'warm' : 'cold', status: response?.status() ?? null,
    requests: [...requests.values()].length, bytes: total, byType, thirdParty,
    ttfbMs: round(result.ttfb), lcpMs: round(result.lcp), lcpElement: result.lcpElement, cls: Number(result.cls.toFixed(4)),
    longTasks: longTasks.length, blockingMs: round(longTasks.reduce((sum, duration) => sum + Math.max(0, duration - 50), 0)),
    domNodes: result.domNodes, overflowPx: result.overflow
  };
}
const round = (value) => (value == null ? null : Math.round(value));

const browser = await chromium.launch();
const results = [];
try {
  for (const route of routes) for (const profileName of Object.keys(PROFILES)) for (const warm of [false, true]) {
    const entry = await measure(browser, profileName, route, warm);
    results.push(entry);
    if (!warm) console.log(`${route.padEnd(42)} ${profileName.padEnd(8)} ${(entry.bytes / 1024).toFixed(0).padStart(5)} KB  js ${((entry.byType.js?.bytes ?? 0) / 1024).toFixed(1).padStart(5)} KB  css ${((entry.byType.css?.bytes ?? 0) / 1024).toFixed(1).padStart(5)} KB  img ${((entry.byType.image?.bytes ?? 0) / 1024).toFixed(0).padStart(4)} KB  req ${String(entry.requests).padStart(3)}  LCP ${String(entry.lcpMs).padStart(5)} ms  CLS ${entry.cls}  TBT~ ${entry.blockingMs} ms  DOM ${entry.domNodes}${Object.keys(entry.thirdParty).length ? `  3p ${Object.keys(entry.thirdParty).join(',')}` : ''}`);
  }
} finally {
  await browser.close();
}
const output = path.resolve('.astro/perf', label);
await fs.mkdir(output, { recursive: true });
await fs.writeFile(path.join(output, 'routes.json'), `${JSON.stringify({ base, label, measuredAt: new Date().toISOString(), profiles: PROFILES, results }, null, 2)}\n`);
console.log(`Wrote ${path.join(output, 'routes.json')}`);
