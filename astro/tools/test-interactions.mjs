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
  const context = await browser.newContext({ colorScheme: 'dark', viewport:{width:390,height:844},reducedMotion:'reduce',extraHTTPHeaders:{DNT:'1'}});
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
    const page=await context.newPage(); const frameRequests=[], frameResponses=[];
    page.on('request',r=>{if(r.isNavigationRequest()&&r.frame()!==page.mainFrame())frameRequests.push(r.url());});
    page.on('response',r=>{if(r.status()>=400)report.externalResponses.push({url:r.url(),status:r.status()});});
    page.on('response',r=>{if(r.request().isNavigationRequest()&&r.frame()!==page.mainFrame())frameResponses.push({url:r.url(),status:r.status()});});
    await page.goto(new URL(route,base).href); await page.waitForTimeout(500);
    const button=page.locator('[data-load-embed]'); const frame=page.locator('iframe[data-embed-src]');
    assert.equal(frameRequests.length,0,`${route}: no automatic iframe request`);
    assert.equal(await frame.getAttribute('src'),null);
    await button.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(3500);
    assert.equal(await frame.getAttribute('src'),await frame.getAttribute('data-embed-src'));
    assert.equal(await frame.isVisible(),true); assert.ok(frameRequests.length>0);
    assert.equal(await frame.evaluate(e=>e===document.activeElement),true);
    assert.deepEqual(await page.evaluate(()=>window.__csp),[]);
    if(route==='/schedule/') {
      assert.ok(frameResponses.some(r=>r.url.includes('calendar.google.com/calendar/embed')&&r.status===200),'Public calendar must load successfully, not just display an iframe');
      const ics=await page.locator('a[href*="/public/basic.ics"]').first().getAttribute('href');
      const response=await fetch(ics,{signal:AbortSignal.timeout(15000)});
      assert.equal(response.status,200,'Public calendar subscription must be accessible');
      assert.ok((await response.text()).startsWith('BEGIN:VCALENDAR'),'Subscription must contain calendar data');
    }
    report.checks.push({route,clickToLoad:true,frameRequests,frameResponses}); await page.close();
  }
  for(const width of [1440,720,390,320]) {
    const page=await context.newPage();await page.setViewportSize({width,height:844});
    for(const id of ['latest','youtube-shorts','development','credentials','music']) {
      await page.goto(new URL(`/work/#${id}`,base).href);
      await page.waitForTimeout(500);
      const section=page.locator(`#${id}`);
      const landing=await section.locator('h2').first().evaluate(e=>({top:e.getBoundingClientRect().top,bottom:e.getBoundingClientRect().bottom,header:document.querySelector('.site-header').getBoundingClientRect().bottom,viewport:innerHeight}));
      assert.ok(landing.top>=landing.header-1&&landing.bottom<landing.viewport,`Direct fragment #${id} must land on its heading at ${width}px: ${JSON.stringify(landing)}`);
      assert.equal(await section.evaluate(e=>getComputedStyle(e).contentVisibility),'visible','Targeted visits must use normal layout');
      const state=await section.evaluate(e=>({height:e.getBoundingClientRect().height,width:document.documentElement.clientWidth,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1,text:e.textContent.trim().length}));
      assert.ok(state.height>0&&state.text>0&&!state.overflow,`Work section ${id} stays visible and bounded at ${width}px`);
      assert.ok(await section.locator('h2').first().isVisible(),`Work section ${id}: visible heading`);
      report.checks.push({route:`/work/#${id}`,width,landing,state});
    }
    // Exercise an in-page link from the deferred, no-hash entry state too.
    await page.goto(new URL('/work/',base).href);
    await page.locator('a[href="#development"]').first().click();await page.waitForTimeout(700);
    const clicked=await page.locator('#development h2').first().boundingBox();
    assert.ok(clicked.y>=0&&clicked.y+clicked.height<844,`In-page link must land correctly at ${width}px`);
    report.checks.push({route:'/work/',width,inPageTarget:'development',landing:clicked});
    await page.goBack();await page.waitForTimeout(500);
    assert.equal(new URL(page.url()).hash,'','Back returns to the untargeted page');
    assert.ok(await page.evaluate(()=>scrollY<50),'Back restores the top of the Work page');
    await page.goForward();await page.waitForTimeout(500);
    const restored=await page.locator('#development h2').first().boundingBox();
    assert.ok(restored.y>=0&&restored.y+restored.height<844,`Forward restores the section heading at ${width}px`);
    report.checks.push({route:'/work/#development',width,historyRestored:true,landing:restored});
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('#development').evaluate(e=>getComputedStyle(e).contentVisibility),'visible','Print must include all sections');
    await page.close();
  }
  await context.close();

  // The CSS guard must protect native fragment navigation even if JS is absent
  // and layout is slow. No scrollIntoView is allowed before measuring landing.
  for(const javaScriptEnabled of [true,false]) {
    const slow=await browser.newContext({ colorScheme: 'dark', viewport:{width:320,height:844},javaScriptEnabled,extraHTTPHeaders:{DNT:'1'}});
    const page=await slow.newPage();const cdp=await slow.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    for(const id of ['latest','music']) {
      await page.goto(new URL(`/work/#${id}`,base).href);
      // Native smooth scrolling over this long page outlasts 700 ms at 4x CPU.
      // Observe its completion within a bounded interval; never correct position.
      const deadline=Date.now()+5000;
      let previousTop,stableSamples=0;
      while(Date.now()<deadline) {
        const sample=await page.locator(`#${id} h2`).first().evaluate(e=>{
          const rect=e.getBoundingClientRect();
          return {top:rect.top,ready:rect.top>=document.querySelector('.site-header').getBoundingClientRect().bottom-1&&rect.bottom<innerHeight};
        });
        stableSamples=sample.ready&&Math.abs(sample.top-previousTop)<0.5?stableSamples+1:0;
        previousTop=sample.top;
        if(stableSamples>=3) break;
        // Host-side polling also works with page JavaScript explicitly disabled.
        await page.waitForTimeout(200);
      }
      const landing=await page.locator(`#${id} h2`).first().evaluate(e=>({top:e.getBoundingClientRect().top,bottom:e.getBoundingClientRect().bottom,header:document.querySelector('.site-header').getBoundingClientRect().bottom}));
      assert.ok(stableSamples>=3,`Slow-device #${id} scroll must settle, JS ${javaScriptEnabled}: ${JSON.stringify(landing)}`);
      assert.ok(landing.top>=landing.header-1&&landing.bottom<844,`Slow-device native #${id} landing, JS ${javaScriptEnabled}: ${JSON.stringify(landing)}`);
      report.checks.push({route:`/work/#${id}`,width:320,cpuSlowdown:4,javaScriptEnabled,landing});
    }
    await slow.close();
  }

  // Serve the candidate at its canonical browser origin so analytics take their
  // ordinary visitor branch. Measurement requests are stubbed in this test only;
  // no fake conversions or audit page views are submitted to analytics services.
  const analytics=await browser.newContext({ colorScheme: 'dark' });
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
