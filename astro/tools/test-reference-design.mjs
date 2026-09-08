import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';

const base=process.argv[2]||'http://127.0.0.1:4321';
const label=process.argv[3]||'reference-design';
if(!/^[a-z0-9-]+$/.test(label))throw Error('Invalid report label');
const output=path.resolve('.astro/regression',label);
await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const rows=[];
try{
 for(const route of ['media-kit','press'])for(const width of [320,360,768,1440]){
  const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});
  // Layout fixture only; live delivery and refreshed metrics have separate suites.
  await context.route('**/api/social-poller/media-kit',r=>r.fulfill({contentType:'application/json',path:path.resolve('dist/assets/data/media-kit.json')}));
  const page=await context.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(new URL(`/${route}/`,base).href,{waitUntil:'networkidle'});
  const design=await page.evaluate(()=>{
   const main=document.querySelector('main'),h1=document.querySelector('h1');
   const card=document.querySelector('.mk-platform,.press-media-preview');
   const m=main.getBoundingClientRect(),h=h1.getBoundingClientRect();
   return {color:getComputedStyle(document.body).color,gold:getComputedStyle(document.body).getPropertyValue('--sammy-gold').trim(),font:getComputedStyle(document.body).fontFamily,headingFont:getComputedStyle(h1).fontFamily,case:getComputedStyle(h1).textTransform,radius:getComputedStyle(card).borderTopLeftRadius,width:innerWidth,scroll:document.documentElement.scrollWidth,main:{left:m.left,right:m.right},heading:{left:h.left,right:h.right},hidden:getComputedStyle(h1).opacity==='0'};
  });
  assert.equal(design.gold,'#ffc857');assert.equal(design.color,'rgb(255, 247, 231)');
  assert.equal(design.case,'uppercase');assert.equal(design.headingFont,design.font);
  assert.equal(design.radius,'0px');assert.equal(design.hidden,false);
  assert.ok(design.scroll<=width+1,JSON.stringify(design));
  assert.ok(design.main.left>=0&&design.main.right<=width+1);
  assert.ok(design.heading.left>=0&&design.heading.right<=width+1);
  assert.equal(await page.locator('h1').count(),1);
  await page.evaluate(await fs.readFile('node_modules/axe-core/axe.min.js','utf8'));
  const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
  assert.deepEqual(violations,[]);assert.deepEqual(errors,[]);
  await page.screenshot({path:path.join(output,`${route}-${width}.png`)});
  if(width===1440){await page.locator(route==='media-kit'?'.mk-overview':'#media-assets').screenshot({path:path.join(output,`${route}-detail.png`)});}
  rows.push({route,width,design,violations,errors});await context.close();
 }
 await fs.writeFile(path.join(output,'design.json'),JSON.stringify({rows,note:'360 CSS pixels models the reflow space of 1440px at 400% browser zoom.'},null,2));
 console.log(`${rows.length} creator design, boundary and accessibility checks passed.`);
}finally{await browser.close();}
