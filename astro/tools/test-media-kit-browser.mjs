import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {audience} from '../src/data/media-kit.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const label = process.argv[3] || 'media-kit-local';
if (!/^[a-z0-9-]+$/.test(label)) throw Error('Invalid report label');
const output = path.resolve('.astro/regression',label);
await fs.mkdir(output,{recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:true});
const checks = [];
try {
  const context = await browser.newContext({viewport:{width:1440,height:1000}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  let payload = null, requests = 0;
  await page.route('**/api/social-poller/media-kit',route=>{requests++;return payload ? route.fulfill({contentType:'application/json',body:JSON.stringify(payload)}) : route.abort();});
  await page.goto(new URL('/media-kit/',base).href,{waitUntil:'networkidle'});
  for (const image of await page.locator('.mk-post img').all()) {
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(img=>img.decode());
    assert.ok(await image.evaluate(img=>img.naturalWidth>0 && getComputedStyle(img).opacity!=='0'));
  }
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:path.join(output,'media-kit-decoded-1440.png'),fullPage:true});
  await page.locator('#recent-work').screenshot({path:path.join(output,'media-kit-posts.png')});
  checks.push('All cached recent-post previews decode and render visibly');
  const initial = await page.locator('#mk-snapshot').textContent();
  const initialData = JSON.parse(initial);
  assert.equal(await page.locator('[data-history-frame] iframe').count(),0);
  checks.push('No visual widget iframe or chart request on initial page load');
  assert.match(await page.locator('[data-refresh-note]').textContent(),/could not be reached/);
  assert.equal(await page.locator('[data-platform="bluesky"] [data-metric="followers"] [data-value]').textContent(),String(initialData.platforms.bluesky.metrics.followers.value));
  checks.push('Fetch outage retains dated static metrics');
  payload = structuredClone(initialData);
  payload.generatedAt = new Date().toISOString();
  payload.platforms.bluesky.metrics.followers = {value:999,sampledAt:payload.generatedAt,current:true};
  payload.platforms.instagram.demographics={gender:{rows:[{key:'M',label:'Male',percent:75},{key:'F',label:'Female',percent:25}],sampledAt:payload.generatedAt,current:true,window:'last_30_days'}};
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(()=>document.querySelector('[data-platform="bluesky"] [data-metric="followers"] [data-value]').textContent==='999');
  assert.equal(await page.locator('[data-audience-total]').textContent(),new Intl.NumberFormat('en-US').format(audience(payload).value));
  checks.push('A newer published snapshot updates values and coverage without reload');
  assert.equal(await page.locator('[data-demographic="gender"] meter').count(),2);
  assert.equal(await page.locator('[data-demographic="gender"] meter').first().getAttribute('aria-label'),'Male: 75% of returned groups');
  checks.push('Authorized aggregate charts update with accessible numeric labels');
  payload.generatedAt = initialData.generatedAt;
  payload.platforms.bluesky.metrics.followers.value = 123;
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-platform="bluesky"] [data-metric="followers"] [data-value]').textContent(),'999');
  checks.push('Older CDN response cannot replace a newer snapshot');
  payload = {version:9,platforms:{}};
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-platform="bluesky"] [data-metric="followers"] [data-value]').textContent(),'999');
  checks.push('Malformed JSON shape leaves prior valid metrics intact');
  const before = requests;
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForTimeout(250);
  assert.equal(requests,before);
  checks.push('Hidden tabs do not start refresh requests');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});});
  // CSS zoom supplements the four real viewport/reflow checks in test-browser.
  for (const zoom of [0.8,1.25,2,4]) {
    await page.evaluate(z=>{document.documentElement.style.zoom=String(z);},zoom);
    const bounds = await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
    assert.ok(bounds.scroll<=bounds.client+1,`Overflow at zoom ${zoom}`);
  }
  await page.evaluate(()=>document.documentElement.style.zoom='1');
  await page.route('https://social-poller.kc3wca.workers.dev/widget?**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>Isolated widget fixture</title></head><body>Widget integration fixture</body></html>'}));
  await page.selectOption('#history-platform','facebook');await page.locator('[data-kit-display="graph"]').click();
  const widgetUrl=new URL(await page.locator('[data-history-frame] iframe').getAttribute('src'));
  assert.equal(widgetUrl.hostname,'social-poller.kc3wca.workers.dev');assert.equal(widgetUrl.searchParams.get('platform'),'facebook');assert.equal(widgetUrl.searchParams.get('username'),'akasammythepuppy');
  await page.locator('[data-kit-display="ticker"]').click();assert.equal(await page.locator('[data-history-frame] iframe').count(),1);
  checks.push('Visual displays load on request only, with fixed service origin and bounded single-frame replacement');
  checks.push('80%, 125%, 200%, 400% CSS-zoom reflow without horizontal overflow');
  await page.emulateMedia({media:'print'});
  assert.equal(await page.locator('.site-header').isVisible(),false);
  assert.equal(await page.locator('#platform-instagram').isVisible(),true);
  checks.push('Print view keeps platform metrics and hides navigation');
  assert.deepEqual(errors,[]);
  checks.push('No JavaScript exceptions');
  await context.close();
} finally {await browser.close();}
await fs.writeFile(path.join(output,'media-kit-behavior.json'),JSON.stringify({date:new Date().toISOString(),checks},null,2));
console.log(`${checks.length} media kit behavior checks passed.`);
