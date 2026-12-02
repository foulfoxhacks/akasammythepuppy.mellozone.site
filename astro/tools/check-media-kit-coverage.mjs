// Read-only end-to-end gate: real published data must reach every platform panel.
// The evidence file contains coverage/status only, not post bodies or credentials.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {KIT_PLATFORMS,REPORT_METRICS,formatNumber,reportMetrics,DEMOGRAPHICS} from '../src/data/media-kit.mjs';
import {validateContent,CONTENT_LABELS,contentCoverage} from '../src/data/platform-content.mjs';

const base=process.argv[2]||'https://akasammythepuppy.me';
if(!['https://akasammythepuppy.me','http://127.0.0.1:4321'].includes(base))throw Error('Use the canonical site or local preview');
const output=path.resolve('.astro/regression/media-kit-coverage');await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',extraHTTPHeaders:{DNT:'1','Sec-GPC':'1'}});
 const page=await context.newPage(),errors=[],results=[];
 if(base.startsWith('http://127.0.0.1:'))await page.route('**/api/social-poller/**',async route=>{
  const pathname=new URL(route.request().url()).pathname;
  // Local static preview exercises the same published fixed-owner read-only data.
  assert.match(pathname,/^\/api\/social-poller\/(media-kit|content\/[a-z]+)$/);
  await route.fulfill({response:await context.request.get('https://akasammythepuppy.me'+pathname)});
 });
 page.on('pageerror',e=>errors.push(e.message));
 const responses=new Map();
 page.on('response',response=>{const platform=new URL(response.url()).pathname.match(/^\/api\/social-poller\/content\/([^/]+)$/)?.[1];if(platform)responses.set(platform,response);});
 const relay=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/social-poller/media-kit');
 const html=await page.goto(base+'/media-kit/',{waitUntil:'networkidle'});assert.equal(html.status(),200);
 const api=await relay;assert.equal(api.status(),200);assert.equal(api.headers()['x-metrics-source'],'site','Must verify the site job's collection, not only the saved fallback');
 const snapshot=await api.json();
 await page.waitForFunction(()=>document.querySelector('[data-refresh-note]').textContent.startsWith('Published snapshot checked'));
 assert.equal(await page.locator('[data-platform="linkedin"]').count(),0);
 assert.equal(await page.locator('[data-platform]').count(),KIT_PLATFORMS.length);
 assert.equal(responses.size,0,'Content reads must not delay initial above-the-fold rendering');
 for(const platform of KIT_PLATFORMS){
  const source=snapshot.platforms[platform.id];assert.ok(source,`${platform.id}: missing aggregate ingestion record`);
  const panel=page.locator(`[data-platform="${platform.id}"]`);
  for(const key of Object.keys(source.metrics))assert.ok(platform.metrics.some(m=>m.key===key)||Object.hasOwn(REPORT_METRICS,key),`${platform.id}.${key}: collected but no display mapping`);
  for(const {key} of platform.metrics){
   const card=panel.locator(`[data-metric="${key}"]`);assert.equal(await card.count(),1);
   assert.equal(await card.locator('[data-value]').textContent(),formatNumber(source.metrics[key]?.value),`${platform.id}.${key}: API/display mismatch`);
  }
  for(const report of reportMetrics(source))assert.match(await panel.locator(`[data-report-metric="${report.key}"]`).textContent(),new RegExp(formatNumber(report.metric.value).replaceAll('.','\\.')));
  const content=panel.locator('[data-content-platform]');await content.scrollIntoViewIfNeeded();
  await page.waitForFunction(id=>['current','stale','connection_required','unavailable'].includes(document.querySelector(`[data-content-platform="${id}"]`).dataset.contentState),platform.id);
  const response=responses.get(platform.id);assert.ok(response,`${platform.id}: automatic cached read absent`);assert.equal(response.status(),200,`${platform.id}: content relay failed`);
  const sample=validateContent(await response.json(),platform.id,platform.handle.slice(1).toLowerCase());
  assert.equal(await content.getAttribute('data-content-state'),sample.status);
  if(sample.posts.length){
   await content.locator('[data-content-limit]').selectOption('20');await content.locator('[data-content-sort]').selectOption('all');
   assert.equal(await content.locator('[data-content-posts] li').count(),sample.posts.length,`${platform.id}: sampled records hidden`);
   for(const post of sample.posts){
    const row=content.locator('[data-post-id]').filter({has:page.locator(`a[href=${JSON.stringify(post.url)}]`)});
    assert.equal(await row.count(),1,`${platform.id}: collected content link missing`);
    const text=await row.textContent();
    for(const [key,value] of Object.entries(post.metrics))assert.ok(text.includes(`${CONTENT_LABELS[key]}: ${value===null?'Unavailable':new Intl.NumberFormat('en-US').format(value)}`),`${platform.id}.${key}: raw field not displayed`);
   }
   for(const field of contentCoverage(sample))assert.ok((await content.locator('[data-content-coverage]').textContent()).includes(`${field.label} ${field.available}/${field.total}`));
  }else{
   assert.equal(await content.locator('[data-content-posts] li').count(),0);
   assert.match(await content.locator('[data-content-status]').textContent(),sample.status==='connection_required'?/No connected content sample/:/No eligible records returned/);
  }
  results.push({platform:platform.id,coreMetrics:platform.metrics.length,reportedMetrics:reportMetrics(source).length,contentState:sample.status,records:sample.posts.length,fields:contentCoverage(sample)});
 }
 for(const [dimension] of DEMOGRAPHICS){const data=snapshot.platforms.instagram.demographics?.[dimension];assert.equal(await page.locator(`[data-demographic="${dimension}"] meter`).count(),data?.rows?.length||0);}
 for(const width of [375,768,1440]){await page.setViewportSize({width,height:1000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),`Reflow at ${width}px`);}
 assert.deepEqual(errors,[]);
 await fs.writeFile(path.join(output,'coverage.json'),JSON.stringify({checkedAt:new Date().toISOString(),results,pageErrors:errors},null,2));
 console.log(JSON.stringify({platforms:results,checks:'Every core/report field, every collected content record and raw metric, demographics, lazy reads, 3 viewport widths and console passed.'}));
}finally{await browser.close();}
