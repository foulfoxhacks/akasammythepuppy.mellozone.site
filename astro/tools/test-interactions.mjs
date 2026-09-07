import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const label = process.argv[3] || 'interactions';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Use a simple report label');
const output = path.resolve('.astro/regression',label);
await fs.mkdir(output,{recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:true});
const report = {date:new Date().toISOString(),base,checks:[],externalResponses:[]};
try {
  const context = await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',extraHTTPHeaders:{DNT:'1'}});
  await context.addInitScript(()=>{window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push({directive:e.effectiveDirective,blocked:e.blockedURI}));});
  for (const [route,selectors] of [['/work/',['.photo-carousel-track']],['/community/',['.community-photo-mosaic','.community-moment-run']]]) {
    const page=await context.newPage(); await page.goto(new URL(route,base).href);
    for(const selector of selectors) {
      const region=page.locator(selector); await region.scrollIntoViewIfNeeded(); await region.focus();
      const before=await region.evaluate(e=>({x:e.scrollLeft,range:e.scrollWidth-e.clientWidth}));
      await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400);
      const after=await region.evaluate(e=>({x:e.scrollLeft,outline:getComputedStyle(e).outlineStyle}));
      assert.ok(before.range<=1||after.x>before.x,`${route} ${selector}: ArrowRight must scroll`);
      assert.notEqual(after.outline,'none',`${selector}: visible keyboard focus`);
      report.checks.push({route,selector,before,after});
    }
    await page.close();
  }
  for(const route of ['/community/','/schedule/']) {
    const page=await context.newPage(); const frameRequests=[];
    page.on('request',r=>{if(r.isNavigationRequest()&&r.frame()!==page.mainFrame())frameRequests.push(r.url());});
    page.on('response',r=>{if(r.status()>=400)report.externalResponses.push({url:r.url(),status:r.status()});});
    await page.goto(new URL(route,base).href); await page.waitForTimeout(500);
    const button=page.locator('[data-load-embed]'); const frame=page.locator('iframe[data-embed-src]');
    assert.equal(frameRequests.length,0,`${route}: no automatic iframe request`);
    assert.equal(await frame.getAttribute('src'),null);
    await button.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(3500);
    assert.equal(await frame.getAttribute('src'),await frame.getAttribute('data-embed-src'));
    assert.equal(await frame.isVisible(),true); assert.ok(frameRequests.length>0);
    assert.equal(await frame.evaluate(e=>e===document.activeElement),true);
    assert.deepEqual(await page.evaluate(()=>window.__csp),[]);
    report.checks.push({route,clickToLoad:true,frameRequests}); await page.close();
  }
  await context.close();

  // Serve the candidate at its canonical browser origin so analytics take their
  // ordinary visitor branch. Measurement requests are stubbed in this test only;
  // no fake conversions or audit page views are submitted to analytics services.
  const analytics=await browser.newContext();
  const measurement=[]; const scripts=[];
  await analytics.addInitScript(()=>{window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push({directive:e.effectiveDirective,blocked:e.blockedURI}));});
  await analytics.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.pathname==='/api/meta/events'||(url.hostname.endsWith('clarity.ms')&&url.pathname.startsWith('/collect'))||(url.hostname==='www.facebook.com'&&url.pathname.startsWith('/tr'))||url.hostname==='cloudflareinsights.com') {
      measurement.push(request.url());return route.fulfill({status:204});
    }
    if(url.origin==='https://akasammythepuppy.me'&&new URL(base).origin!==url.origin) {
      const response=await fetch(new URL(url.pathname+url.search,base));
      const headers=Object.fromEntries(response.headers);delete headers['content-encoding'];delete headers['content-length'];
      return route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())});
    }
    return route.continue();
  });
  const page=await analytics.newPage(); const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.request().resourceType()==='script')scripts.push({url:r.url(),status:r.status()});});
  await page.goto('https://akasammythepuppy.me/'); await page.keyboard.press('Tab'); await page.waitForTimeout(7000);
  const csp=await page.evaluate(()=>window.__csp);
  report.analytics={csp,errors,scripts,measurement};
  await fs.writeFile(path.join(output,'interactions.json'),JSON.stringify(report,null,2));
  assert.deepEqual(csp,[],'No CSP violations while first-party code and analytics loaders execute');
  assert.deepEqual(errors,[],'No script exceptions');
  assert.ok(scripts.some(s=>s.url.includes('connect.facebook.net/en_US/fbevents.js')&&s.status===200),'Meta loader tested');
  assert.ok(scripts.some(s=>s.url.includes('scripts.clarity.ms')&&s.status===200),'Clarity runtime tested');
  assert.ok(measurement.length>0,'Measurement attempted and safely stubbed');
  console.log(JSON.stringify({checks:report.checks,analytics:{csp,errors,scripts:scripts.length,stubbedMeasurements:measurement.length},externalResponses:report.externalResponses}));
} finally {await browser.close();}
