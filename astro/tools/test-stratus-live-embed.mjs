import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const output=path.resolve('.astro/regression/stratus-integrated-live');await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',extraHTTPHeaders:{DNT:'1','Sec-GPC':'1'}});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const relay=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/social-poller/media-kit');
 const r=await page.goto('https://akasammythepuppy.me/media-kit/',{waitUntil:'networkidle'});assert.equal(r.status(),200);
 const snapshot=await (await relay).json();
 for(const platform of ['youtube','x'])for(const [key,m] of Object.entries(snapshot.platforms[platform].metrics)){
  assert.equal(m.current,true,`${platform}.${key} must have a current production observation`);
  assert.equal(typeof m.value,'number');
  assert.equal(await page.locator(`[data-platform="${platform}"] [data-metric="${key}"] [data-value]`).textContent(),new Intl.NumberFormat('en-US').format(m.value));
 }
 assert.equal(await page.locator('[data-history-frame] iframe').count(),0);
 await page.locator('.mk-audience-breakdown').screenshot({path:path.join(output,'audience.png')});
 await page.selectOption('#history-platform','bluesky');await page.locator('[data-kit-display="graph"]').click();
 const frame=page.frameLocator('[data-history-frame] iframe');await frame.locator('.trend').waitFor();
 assert.match(await frame.locator('.trend').textContent(),/recorded observation/i);
 assert.equal(await frame.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(5, 3, 2)');
 await page.selectOption('#history-platform','tiktok');assert.equal(await page.locator('#history-metric').inputValue(),'averageViews');
 await page.locator('[data-kit-display="graph"]').click();await frame.locator('.trend').waitFor();
 assert.match(await frame.locator('.trend').textContent(),/recorded observation/i);
 await page.locator('#metric-history').screenshot({path:path.join(output,'embedded-chart.png')});assert.deepEqual(errors,[]);
 const panel=page.locator('[data-content-platform="tiktok"]');await panel.evaluate(el=>{el.open=true;});
 const contentResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/social-poller/content/tiktok');await panel.locator('[data-content-load]').click();
 const sample=await (await contentResponse).json();assert.equal(sample.status,'current');assert.ok(sample.posts.length>0&&sample.posts.length<=20);
 await panel.locator('[data-content-posts] li').first().waitFor();await panel.locator('[data-content-sort]').selectOption('views');
 assert.equal(await panel.locator('[data-content-posts] li').count(),Math.min(sample.posts.filter(p=>p.metrics.views!==null).length,10));
 const maximum=Math.max(...sample.posts.map(p=>p.metrics.views??0));assert.match(await panel.locator('[data-content-posts] li').first().textContent(),new RegExp(new Intl.NumberFormat('en-US').format(maximum)));
 assert.ok(sample.posts.some(p=>p.change&&typeof p.change.views==='number'),'A second real sample must enable observed-change checks');
 await panel.locator('[data-content-sort]').selectOption('gainViews');assert.ok(await panel.locator('[data-content-posts] li').count()>0);assert.match(await panel.locator('[data-content-posts]').textContent(),/Observed interval/);
 await panel.screenshot({path:path.join(output,'tiktok-content-observed-change.png')});
 const reddit=await context.request.get('https://akasammythepuppy.me/api/social-poller/content/reddit');assert.equal(reddit.status(),200);assert.equal((await reddit.json()).status,'connection_required');
 assert.deepEqual(errors,[]);
 await fs.writeFile(path.join(output,'result.json'),JSON.stringify({date:new Date().toISOString(),hostStatus:r.status(),realIframe:true,creatorTheme:true,pageErrors:errors},null,2));
 console.log('Current YouTube/X fields render; TikTok sample history, real post rankings and two-observation changes work; Reddit reports connection required; cross-origin graphs preserve the creator theme with no page exceptions.');
}finally{await browser.close();}
