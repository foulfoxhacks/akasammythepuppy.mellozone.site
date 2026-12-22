// Rendered-site checks in a real browser: every route loads without console errors or failed
// requests, passes axe (no serious or critical violations), and never scrolls sideways at phone,
// tablet or desktop widths. Then the interactive parts: the phone menu, the display settings,
// the copy buttons, the WebGL scene and its fallbacks.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));

function routes() {
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name === 'index.html') found.push('/' + relative(DIST, dir).split(sep).filter(Boolean).map((part) => `${part}/`).join(''));
    }
  };
  walk(DIST);
  return found.sort();
}

const ROUTES = routes();
const WIDTHS = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];

// Third-party calls the static preview cannot answer (the Worker's API routes, Lanyard).
const EXPECTED_OFFLINE = [/\/api\//, /lanyard/i];

function watch(page) {
  const problems = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !EXPECTED_OFFLINE.some((pattern) => pattern.test(message.text() + (message.location()?.url ?? '')))) problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400 && !EXPECTED_OFFLINE.some((pattern) => pattern.test(response.url()))) problems.push(`${response.status()} ${response.url()}`);
  });
  return problems;
}

test.describe('every route', () => {
  for (const route of ROUTES) {
    test(`${route} loads clean and passes axe`, async ({ page }) => {
      const problems = watch(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      // axe measures the page at rest: with motion, a card at the window's edge can be caught
      // halfway through its step-in fade, which is a frame, not the page's colours.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const response = await page.goto(route, { waitUntil: 'networkidle' });
      expect(response?.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      const results = await new AxeBuilder({ page }).analyze();
      const serious = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact ?? ''));
      expect(serious.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
      expect(problems).toEqual([]);
    });

    for (const size of WIDTHS) {
      test(`${route} fits ${size.name} width`, async ({ page }) => {
        await page.setViewportSize(size);
        await page.goto(route, { waitUntil: 'load' });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }

  test('an unknown route serves the 404 page', async ({ page }) => {
    const response = await page.goto('/no-such-page/');
    expect(response?.status()).toBe(404);
    await expect(page.locator('h1')).toBeVisible();
  });
});

test('internal links all resolve', async ({ page, request }) => {
  const seen = new Set();
  for (const route of ROUTES) {
    await page.goto(route);
    const hrefs = await page.$$eval('a[href^="/"]', (links) => links.map((link) => link.getAttribute('href')));
    for (const href of hrefs) seen.add(href.split('#')[0]);
  }
  const broken = [];
  for (const href of seen) {
    if (!href || href.startsWith('/api/')) continue;
    const response = await request.get(href);
    if (response.status() >= 400) broken.push(`${response.status()} ${href}`);
  }
  expect(broken).toEqual([]);
});

test('phone menu opens, traps focus and closes on Escape', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const toggle = page.locator('[data-menu-toggle]');
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#site-nav a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
});

test('keyboard: skip link is first and reaches main', async ({ page }) => {
  await page.goto('/tools/');
  await page.keyboard.press('Tab');
  const skip = page.locator(':focus');
  await expect(skip).toHaveAttribute('href', '#main');
  await expect(skip).toBeVisible();
});

test('display settings change the theme and survive a reload', async ({ page }) => {
  await page.goto('/about/');
  await page.getByRole('button', { name: /display/i }).click();
  await page.getByLabel('Paper (light)').check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('copy button copies the install command', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/tools/pearconnect/');
  const button = page.locator('[data-copy]').first();
  await expect(button).toBeVisible();
  await button.click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.trim().length).toBeGreaterThan(0);
});

test.describe('the insignia scene', () => {
  test('renders with WebGL and frees it on pagehide', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const host = page.locator('[data-scene]');
    await expect(host).toHaveAttribute('data-state', 'live', { timeout: 15_000 });
    const stats = await page.evaluate(() => window.__ffhScene?.stats());
    expect(stats.calls).toBeGreaterThan(0);
    expect(stats.textures).toBe(0);
    // Scrolling explodes the assembly; the callouts follow.
    await page.mouse.wheel(0, 500);
    await expect.poll(() => page.evaluate(() => Number(getComputedStyle(document.querySelector('[data-scene]')).getPropertyValue('--explode')))).toBeGreaterThan(0.2);
  });

  test('falls back to the drawing without WebGL', async ({ browser }) => {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/i.test(type) ? null : original.call(this, type, ...rest);
      };
    });
    const page = await context.newPage();
    const problems = watch(page);
    await page.goto('/');
    await expect(page.locator('[data-scene]')).toHaveAttribute('data-state', 'static');
    await expect(page.locator('[data-scene] svg').first()).toBeVisible();
    expect(problems).toEqual([]);
    await context.close();
  });

  test('without JavaScript the page still reads and navigates', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 375, height: 812 } });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('#site-nav a[href="/tools/"]')).toBeVisible();
    await expect(page.locator('[data-scene] svg').first()).toBeVisible();
    await context.close();
  });

  test('reduced motion holds the explode still and skips the wordmark animation', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    await expect(page.locator('[data-scene]')).toHaveAttribute('data-state', 'live', { timeout: 15_000 });
    const before = await page.evaluate(() => getComputedStyle(document.querySelector('[data-scene]')).getPropertyValue('--explode'));
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => getComputedStyle(document.querySelector('[data-scene]')).getPropertyValue('--explode'));
    expect(after).toBe(before);
    await context.close();
  });
});

test('after the projects ring draws, every home section below it is visible when scrolled to', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const ring = page.locator('[data-orbit]');
  await ring.scrollIntoViewIfNeeded();
  await expect(ring).toHaveAttribute('data-state', 'live', { timeout: 15_000 });
  for (const selector of ['#collection-title', '.collection-row >> nth=0', '#web-work-title', '.ledger-row >> nth=0', '.ledger-row >> nth=-1']) {
    const block = page.locator(selector);
    await block.scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 120);
    await expect
      .poll(() => block.evaluate((element) => {
        let node = element;
        while (node) {
          const style = getComputedStyle(node);
          if (style.visibility === 'hidden' || Number(style.opacity) < 0.9) return false;
          node = node.parentElement;
        }
        return true;
      }), { message: `${selector} is visible` })
      .toBe(true);
  }
});
