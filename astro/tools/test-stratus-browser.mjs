import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const base=process.argv[2]||'https://stratus-social.kc3wca.workers.dev';
const label=process.argv[3]||'stratus-live';
if(!/^[a-z0-9-]+$/.test(label))throw Error('Invalid report label');
const output=path.resolve('.astro/regression',label);await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});const checks=[];
try{
 for(const width of [390,1440]){
  const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const route of ['/','/docs/','/status/','/?platform=bluesky&username=akasammythepuppy.me&view=graph','/widget?platform=bluesky&username=akasammythepuppy.me&view=carousel&theme=creator']){
   const response=await page.goto(new URL(route,base).href,{waitUntil:'networkidle'});assert.equal(response.status(),200,route);
   assert.equal(await page.locator('h1').count(),1,route);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`Overflow ${route} ${width}`);
   await page.evaluate(await fs.readFile('node_modules/axe-core/axe.min.js','utf8'));
   const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
   assert.deepEqual(violations,[],`${route} ${width}`);
   if(route==='/'){assert.ok(await page.locator('.logo-panel img').evaluate(img=>img.complete&&img.naturalWidth===2000));await page.screenshot({path:path.join(output,`explorer-${width}.png`),fullPage:true});}
   if(route.includes('view=graph')){assert.ok(await page.locator('.trend').count());await page.screenshot({path:path.join(output,`graph-${width}.png`),fullPage:true});}
   if(route.includes('view=carousel')){assert.equal(await page.locator('[data-toggle]').isDisabled(),true);assert.equal(await page.locator('[data-toggle]').getAttribute('aria-pressed'),'false');assert.equal(await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(5, 3, 2)');await page.locator('[data-next]').click();assert.match(await page.locator('[data-position]').textContent(),/^2 of/);await page.screenshot({path:path.join(output,`creator-widget-${width}.png`)});}
   checks.push({route,width,status:response.status(),violations});
  }
  assert.deepEqual(errors,[]);await context.close();
 }
 const plain=await browser.newContext({javaScriptEnabled:false});const page=await plain.newPage();await page.goto(new URL('/',base).href);assert.equal(await page.locator('#username').isVisible(),true);assert.ok(await page.locator('h1').textContent());await plain.close();
 await fs.writeFile(path.join(output,'browser.json'),JSON.stringify({date:new Date().toISOString(),checks,noJavaScript:true},null,2));
 console.log(`${checks.length} Stratus responsive, axe and interaction checks plus no-JavaScript check passed.`);
}finally{await browser.close();}
