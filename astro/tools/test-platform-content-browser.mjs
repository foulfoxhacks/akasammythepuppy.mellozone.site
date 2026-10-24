import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:4321',out=path.resolve('.astro/regression/platform-content-browser');await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 let calls=0;
 const now=new Date().toISOString(),before=new Date(Date.now()-3600000).toISOString();
 const sample={version:1,platform:'tiktok',username:'akasammythepuppy',status:'current',observedAt:now,source:{kind:'authorized_api',url:'https://www.tiktok.com/@akasammythepuppy'},coverage:'recent_sample',sampleSize:2,interactionFields:['likes','comments','shares'],posts:[{id:'1',url:'https://www.tiktok.com/@akasammythepuppy/video/1',title:'Fixture one',publishedAt:before,metrics:{views:1250,likes:10,comments:2,shares:1},interactions:13,change:{since:before,views:100,interactions:2}},{id:'2',url:'https://www.tiktok.com/@akasammythepuppy/video/2',title:'Fixture two',publishedAt:now,metrics:{views:4000,likes:2,comments:0,shares:0},interactions:2,change:null}]};
 await page.route('**/api/social-poller/content/*',route=>{calls++;return route.fulfill({contentType:'application/json',body:JSON.stringify(sample)});});
 await page.goto(base+'/media-kit/',{waitUntil:'networkidle'});assert.equal(calls,0);assert.equal(await page.locator('[data-content-platform]').count(),10);assert.equal(await page.locator('[data-platform="linkedin"]').count(),0);
 const panel=page.locator('[data-content-platform="tiktok"]');assert.equal(await panel.getAttribute('open'),'');await panel.scrollIntoViewIfNeeded();await panel.locator('[data-content-posts] li').first().waitFor();
 assert.ok(calls>=1);assert.equal(await panel.locator('[data-content-posts] li').count(),2);assert.match(await panel.locator('[data-content-posts] li').first().textContent(),/Fixture two/);
 assert.match(await panel.locator('[data-content-coverage]').textContent(),/Views 2\/2.*Shares 2\/2/);
 await panel.locator('[data-content-limit]').selectOption('20');await panel.locator('[data-content-sort]').selectOption('all');assert.equal(await panel.locator('[data-content-posts] li').count(),2);assert.equal(await panel.locator('[data-content-posts] meter').count(),0);
 await panel.locator('[data-content-sort]').selectOption('interactions');assert.match(await panel.locator('[data-content-posts] li').first().textContent(),/Fixture one/);assert.match(await panel.locator('[data-content-formula]').textContent(),/not the platform’s official engagement rate/);
 await panel.locator('[data-content-sort]').selectOption('gainViews');assert.equal(await panel.locator('[data-content-posts] li').count(),1);assert.match(await panel.locator('[data-content-posts]').textContent(),/100/);
 await page.addScriptTag({path:'node_modules/axe-core/axe.min.js'});const axe=await page.evaluate(()=>window.axe.run(document.querySelector('#platform-tiktok'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));assert.deepEqual(axe.violations.map(v=>({id:v.id,nodes:v.nodes.length})),[]);
 await panel.screenshot({path:path.join(out,'content-desktop.png')});
 for(const width of [375,768]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));}
 await panel.screenshot({path:path.join(out,'content-mobile.png')});
 await page.route('**/api/social-poller/content/*',route=>route.fulfill({status:503}));await panel.locator('[data-content-load]').click();await page.waitForFunction(()=>document.querySelector('[data-content-platform="tiktok"] [data-content-status]').textContent.includes('could not be verified'));assert.equal(await panel.locator('[data-content-posts] li').count(),0);
 assert.deepEqual(errors,[]);console.log('Content browser checks passed: lazy automatic cached requests, all-record view, field coverage, sorting, real gains, missing data, mobile reflow, accessibility and no JavaScript exceptions.');
}finally{await browser.close();}
