import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { assertIndexable } from './check-canonical-delivery.mjs';

const require = createRequire(import.meta.url);
const base = process.argv[2] || 'http://127.0.0.1:8787';
const label = process.argv[3] || 'local';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Use a simple report label');
const output = path.resolve('.astro/regression', label);
await fs.mkdir(output, { recursive: true });
const sitemap = await (await fetch(new URL('/sitemap.xml', base))).text();
const routes = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname);
const builtSitemap = await fs.readFile(new URL('../dist/sitemap.xml',import.meta.url),'utf8');
const expectedRoutes = [...builtSitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]).pathname);
if (routes.length !== expectedRoutes.length || new Set(routes).size !== routes.length || expectedRoutes.some(route=>!routes.includes(route))) throw new Error('Served canonical route inventory differs from the audited build');
if (!routes.includes('/press/')) throw new Error('Press route missing from canonical inventory');
const axeSource = await fs.readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
// Schema.org vocabulary is read from the pinned snapshot in tools/schema-vocabulary.json so the
// regression suite is deterministic and runnable offline. Refresh it with tools/update-schema-vocabulary.mjs.
const vocabularySnapshot = JSON.parse(await fs.readFile(new URL('./schema-vocabulary.json', import.meta.url), 'utf8'));
if (!Array.isArray(vocabularySnapshot.terms) || vocabularySnapshot.terms.length < 2000) {
  throw new Error('tools/schema-vocabulary.json is missing or truncated; run node tools/update-schema-vocabulary.mjs');
}
const terms = new Set(vocabularySnapshot.terms);
const vocabularyRelease = vocabularySnapshot.release;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const report = { base, date: new Date().toISOString(), browser: browser.version(), axe: require('axe-core/package.json').version, schemaVocabulary: vocabularyRelease, checks: [], failures: [], limitations: ['Automated accessibility checks do not replace manual assistive-technology review.', `Schema terms are checked against the pinned schema.org ${vocabularyRelease} snapshot, not a live vocabulary fetch.`, 'Schema vocabulary and graph checks do not guarantee Google rich-result eligibility.', 'Third-party frame contents are reported separately.'] };
const fail = (route, check, detail) => report.failures.push({ route, check, detail });
const context = await browser.newContext({ colorScheme: 'dark', viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { DNT: '1', 'Sec-GPC': '1' } });
await context.addInitScript(() => {
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', e => window.__csp.push({ directive: e.effectiveDirective, blocked: e.blockedURI, disposition: e.disposition }));
});
try {
  for (const route of routes) {
    const page = await context.newPage();
    const errors = [], network = [];
    const cdp = await context.newCDPSession(page);
    const documentRequests = new Set(), cacheResponses = [];
    await cdp.send('Network.enable');
    cdp.on('Network.requestWillBeSent', e => { if (e.type === 'Document') documentRequests.add(e.requestId); });
    cdp.on('Network.responseReceivedExtraInfo', e => {
      if (documentRequests.has(e.requestId)) cacheResponses.push({status:e.statusCode,headers:e.headers});
    });
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', r => { if (r.status() >= 400) network.push({ url: r.url(), status: r.status() }); });
    const response = await page.goto(new URL(route, base).href, { waitUntil: 'load', timeout: 30000 });
    const entry = { route, status: response.status(), csp: response.headers()['content-security-policy'] || null, widths: [], errors, network };
    if (entry.status !== 200) fail(route, 'HTTP', entry.status);
    try {
      assertIndexable(route, {status:response.status(),headers:new Headers(response.headers())}, await response.text());
    } catch (error) { fail(route, 'indexability', error.message); }
    const startup = await page.evaluate(() => ({
      loader: Boolean(document.querySelector('[data-site-loader],.site-loader,.loader-running,.loader-lock')),
      // Nothing a visitor reads may animate in. Decorative layers marked aria-hidden (the hero
      // portal and backdrop) may move: Sammy approved their slow ambient motion on 2026-10-27.
      // The Keep Android Open ticker scrolls by request (Sammy, 2026-10-28); it can be paused and
      // holds still for reduced motion, and nothing waits on it. The live badge's ring and dot
      // pulse are a status signal, not an entrance animation, and only run while the badge is
      // shown, so they are not counted here.
      animations: document.getAnimations().filter(a => a.effect?.target?.closest('.site-header,.hero-scene') && !a.effect.target.closest('[aria-hidden="true"],[data-android-ticker],[data-live-badge]')).length,
      titleHidden: [...document.querySelectorAll('h1,h1 span')].some(e => getComputedStyle(e).opacity === '0')
    }));
    entry.startup = startup;
    if (startup.loader || startup.animations || startup.titleHidden) fail(route, 'immediate primary content', startup);
    // A browser merges 304 metadata into its cached 200 document. Check both
    // that merged response and the actual network status/headers through CDP.
    const cachedResponse = await page.reload({waitUntil:'load'});
    try {
      assertIndexable(route, {status:cachedResponse.status(),headers:new Headers(cachedResponse.headers())}, await page.content());
    } catch (error) { fail(route, 'cached browser indexability', error.message); }
    entry.revalidation = cacheResponses.filter(r=>r.status===304).map(r=>({status:r.status,robots:new Headers(r.headers).get('x-robots-tag')}));
    if (!entry.revalidation.length) fail(route, 'browser did not exercise 304 revalidation', cacheResponses.map(r=>r.status));
    for (const cached of entry.revalidation) {
      if (cached.robots !== response.headers()['x-robots-tag']) fail(route, 'cached network robots conflict', cached);
    }
    // Exercise lazy sections before auditing, without waiting on long-lived connections.
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 800) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 35)); } window.scrollTo(0, 0); });
    await page.waitForTimeout(800);
    if (route === '/press/') {
      // Full-page screenshots do not scroll lazy images into view. Exercise
      // the real reading path and await decode before declaring media healthy.
      for (const image of await page.locator('.press-media img').all()) {
        await image.scrollIntoViewIfNeeded();
        try {
          await image.evaluate(element => element.decode());
        } catch (error) {
          fail(route, 'press media decode', error.message);
        }
        const visible = await image.evaluate(element => {
          const box = element.getBoundingClientRect(), style = getComputedStyle(element);
          return element.naturalWidth > 0 && box.width > 0 && box.height > 0 &&
            style.opacity !== '0' && style.visibility === 'visible' && style.display !== 'none';
        });
        if (!visible) fail(route, 'press media visible', await image.getAttribute('src'));
      }
      await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
    }
    entry.dom = await page.evaluate(() => ({
      title: document.title, h1: [...document.querySelectorAll('h1')].map(e => e.textContent.trim()),
      canonical: document.querySelector('link[rel="canonical"]')?.href,
      robots: document.querySelector('meta[name="robots"]')?.content,
      schemas: [...document.querySelectorAll('script[type="application/ld+json"]')].map(e => e.textContent),
      duplicateIds: [...document.querySelectorAll('[id]')].map(e => e.id).filter((id,i,a) => a.indexOf(id) !== i),
      brokenImages: [...document.images].filter(i => !i.closest('noscript') && i.complete && !i.naturalWidth).map(i => i.src),
      scripts: [...document.scripts].map(s => s.src).filter(Boolean),
      cspViolations: window.__csp,
      headings: [...document.querySelectorAll('main h1,main h2')].map(e => e.textContent.trim())
    }));
    if (entry.dom.h1.length !== 1) fail(route, 'H1 count', entry.dom.h1);
    if (entry.dom.canonical !== `https://akasammythepuppy.me${route}`) fail(route, 'canonical', entry.dom.canonical);
    if (!/^index, follow/.test(entry.dom.robots)) fail(route, 'robots', entry.dom.robots);
    if (entry.dom.duplicateIds.length) fail(route, 'duplicate IDs', entry.dom.duplicateIds);
    if (entry.dom.brokenImages.length) fail(route, 'broken images', entry.dom.brokenImages);
    if (label !== 'baseline') {
      if (!entry.csp) fail(route,'HTML CSP absent',null);
      for (const src of entry.dom.scripts.filter(src=>new URL(src).origin===new URL(base).origin)) {
        const scriptPath = new URL(src).pathname;
        const legacyHash = /^\/assets\/js\/versioned\/(?:site-(?:v18|motion|analytics)|report-form|guestbook|live-alerts)\.min\.[a-f0-9]{20}\.js$/.test(scriptPath);
        const astroHash = /^\/_astro\/[\w.-]+\.[\w-]{8}\.js$/.test(scriptPath);
        // A third-party library kept in the site is versioned by its release folder, which is
        // never reused for different code (public/assets/vendor/cookieconsent/3.1.0/).
        const vendorRelease = /^\/assets\/vendor\/[\w-]+\/\d+\.\d+\.\d+\/[\w.-]+\.js$/.test(scriptPath);
        if (!legacyHash && !astroHash && !vendorRelease) fail(route,'unversioned script',src);
        if (astroHash) {
          const expected = await fs.readFile(new URL('../dist'+scriptPath,import.meta.url));
          const delivered = Buffer.from(await (await fetch(src)).arrayBuffer());
          if (!expected.equals(delivered)) fail(route,'Astro script differs from audited build',src);
        }
      }
      const identity = await page.locator('meta[name="twitter:creator"]').getAttribute('content');
      if (identity !== '@akasammythepup') fail(route,'X identity',identity);
    }
    if (!entry.dom.schemas.length) fail(route, 'JSON-LD absent', null);
    entry.schemaTypes = [];
    for (const raw of entry.dom.schemas) {
      try {
        const schema = JSON.parse(raw);
        if (schema['@context'] !== 'https://schema.org') fail(route, 'schema context', schema['@context']);
        const walk = node => {
          if (!node || typeof node !== 'object') return;
          if (Array.isArray(node)) return node.forEach(walk);
          for (const [key,value] of Object.entries(node)) {
            if (!key.startsWith('@') && !terms.has(key)) fail(route, 'unknown schema property', key);
            if (key === '@type') for (const type of [value].flat()) {
              entry.schemaTypes.push(type); if (!terms.has(type)) fail(route, 'unknown schema type', type);
            }
            if (/^date(Published|Modified)$/.test(key) && !Number.isFinite(Date.parse(value))) fail(route, 'schema date', value);
            walk(value);
          }
          if (node['@type'] === 'BreadcrumbList') {
            const items = node.itemListElement || [];
            if (!items.length || items.some((x,i) => x.position !== i+1 || !x.name || !/^https:\/\//.test(x.item))) fail(route, 'breadcrumbs', items);
          }
        };
        walk(schema);
        const graph = schema['@graph'] || [schema];
        if (!graph.some(n => n['@type'] === 'Person' && n.name && n.url)) fail(route, 'creator identity', null);
        if (!graph.some(n => n.publisher)) fail(route, 'publisher', null);
      } catch (e) { fail(route, 'schema parsing', e.message); }
    }
    delete entry.dom.schemas;
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      const layout = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, bodyWidth: document.body.scrollWidth }));
      entry.widths.push(layout);
      if (Math.max(layout.scrollWidth, layout.bodyWidth) > width + 1) fail(route, 'horizontal overflow', layout);
      if (width === 390 || width === 1440) {
        if (route === '/media-kit/') {
          // Full-page capture does not itself trigger lazy preview requests.
          for (const image of await page.locator('.mk-post img').all()) {
            await image.scrollIntoViewIfNeeded();
            try { await image.evaluate(img=>img.decode()); }
            catch { fail(route, `media kit preview decode ${width}`, await image.getAttribute('src')); }
            if (!(await image.evaluate(img=>img.naturalWidth>0&&getComputedStyle(img).opacity!=='0'))) fail(route, `media kit preview visibility ${width}`, await image.getAttribute('src'));
          }
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
        }
        await page.evaluate(axeSource);
        const result = await page.evaluate(async () => await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice'] } }));
        entry[`axe${width}`] = { violations: result.violations.map(v => ({ id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary})) })), incomplete: result.incomplete.map(v=>({id:v.id,count:v.nodes.length,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary,checks:[...n.any,...n.all,...n.none].map(c=>({id:c.id,message:c.message,data:c.data}))}))})) };
        for (const v of entry[`axe${width}`].violations) fail(route, `axe ${width}`, v);
        if (['/','/work/','/connect/','/community/','/schedule/','/press/','/media-kit/'].includes(route) || route.startsWith('/projects/')) await page.screenshot({ path: path.join(output, `${route.replaceAll('/','') || 'home'}-${width}.png`), fullPage: true });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    // Deliver resize before pressing the menu control; otherwise a pending
    // desktop-to-mobile resize can legitimately close the just-opened menu.
    await page.waitForTimeout(200);
    const toggle = page.locator('.nav-toggle');
    if (await toggle.isVisible()) {
      await toggle.focus(); await page.keyboard.press('Enter');
      if (await toggle.getAttribute('aria-expanded') !== 'true') fail(route, 'menu keyboard open', null);
      await page.keyboard.press('Escape');
      if (await toggle.getAttribute('aria-expanded') !== 'false') fail(route, 'menu Escape close', null);
      if (!(await toggle.evaluate(el => el === document.activeElement))) fail(route, 'menu focus restoration', null);
    }
    for (const mode of ['no-js','failed-external-js']) {
      const fallback = await browser.newContext({ colorScheme: 'dark', javaScriptEnabled: mode !== 'no-js', viewport: { width: 390,height:844 }, extraHTTPHeaders:{DNT:'1'} });
      if (mode === 'failed-external-js') await fallback.route('**/*', r => r.request().resourceType() === 'script' ? r.abort() : r.continue());
      const p = await fallback.newPage();
      await p.goto(new URL(route,base).href, {waitUntil:'load'});
      // An unavailable-data placeholder must disappear when static chart rows exist.
      // Exempt only that populated empty state, and check the actual meters too.
      const state = await p.evaluate(() => ({h1:[...document.querySelectorAll('h1')].map(e=>e.textContent.trim()),hidden:[...document.querySelectorAll('main h1,main h2,main p,main [data-demographic-rows] meter')].filter(e=>{if(e.matches('[data-demographic-empty][hidden]')&&e.closest('.mk-demographic')?.querySelector('[data-demographic-rows] meter'))return false;for(let n=e;n&&n!==document.body;n=n.parentElement){const s=getComputedStyle(n);if(s.opacity==='0'||s.visibility==='hidden'||s.display==='none')return !e.closest('[aria-hidden="true"],details:not([open]),.project-gallery-slide');}return false;}).map(e=>e.textContent.trim()).filter(Boolean)}));
      entry[mode] = state;
      if (state.h1.join() !== entry.dom.h1.join() || state.hidden.length) fail(route,mode,state);
      await fallback.close();
    }
    if (errors.length) fail(route,'JavaScript exceptions',errors);
    for (const r of network.filter(r=>new URL(r.url).origin===new URL(base).origin)) fail(route,'first-party HTTP failure',r);
    entry.dom.cspViolations = await page.evaluate(() => window.__csp);
    if (entry.dom.cspViolations.length) fail(route,'CSP',entry.dom.cspViolations);
    report.checks.push(entry);
    await fs.writeFile(path.join(output,'browser.json'), JSON.stringify(report,null,2));
    console.log(`${route}: ${report.failures.filter(f=>f.route===route).length} failures; ${entry.schemaTypes.length} schema types; external HTTP issues: ${network.filter(r=>new URL(r.url).origin!==new URL(base).origin).length}`);
    await page.close();
  }
} finally { await browser.close(); }
console.log(`Report: ${output}; ${report.failures.length} failures across ${report.checks.length} routes`);
process.exitCode = report.failures.length ? 1 : 0;

