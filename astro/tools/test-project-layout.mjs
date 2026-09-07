// Focused reflow/fragment regression checks; viewport reflow is not a claim
// that every browser's native zoom implementation or assistive technology was tested.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8788';
const label=process.argv[3]||'project-layout';
if(!/^[a-z0-9-]+$/.test(label))throw Error('Use a simple report label');
const out=path.resolve('.astro/regression',label);
await fs.mkdir(out,{recursive:true});
const projects=JSON.parse(await fs.readFile(new URL('../src/data/projects.json',import.meta.url),'utf8'));
const browser=await chromium.launch({channel:'chrome',headless:true});
const results=[];
try{
 const context=await browser.newContext({extraHTTPHeaders:{DNT:'1','Sec-GPC':'1'},reducedMotion:'reduce'});
 for(const slug of ['',...projects.map(p=>p.slug)]){
  const route='/projects/'+(slug?slug+'/':'');
  const page=await context.newPage();
  for(const width of [1440,1024,768,720,390,320]){
   await page.setViewportSize({width,height:900});
   await page.goto(new URL(route+(slug?'#install':''),base).href,{waitUntil:'networkidle'});
   const result=await page.evaluate(()=>{
    const target=document.querySelector('#install');
    const header=document.querySelector('.site-header').getBoundingClientRect();
    const clipped=[...document.querySelectorAll('main :is(h1,h2,h3,p,pre,figure,a,li,dd)')].filter(el=>{
     const rect=el.getBoundingClientRect();return rect.width>0&&(rect.left<-.5||rect.right>innerWidth+.5);
    }).map(el=>el.tagName+': '+el.textContent.trim().slice(0,100));
    const nav=[...document.querySelectorAll('.site-nav a')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0;});
    const collisions=nav.filter((el,i)=>nav.slice(i+1).some(other=>{const a=el.getBoundingClientRect(),b=other.getBoundingClientRect();return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;})).map(el=>el.textContent);
    return{width:innerWidth,clipped,collisions,targetTop:target?.getBoundingClientRect().top,headerBottom:header.bottom};
   });
   results.push({route,...result});
   assert.deepEqual(result.clipped,[],`${route} at ${width}px: clipped content`);
   assert.deepEqual(result.collisions,[],`${route} at ${width}px: overlapping navigation`);
   if(slug)assert.ok(result.targetTop>=result.headerBottom-1&&result.targetTop<500,`${route} installation anchor obscured: ${result.targetTop}`);
   if(width===1440||width===390){
    if(slug)await page.screenshot({path:path.join(out,`${slug}-install-${width}.png`)});
    await page.goto(new URL(route,base).href,{waitUntil:'networkidle'});
    await page.screenshot({path:path.join(out,`${slug||'hub'}-top-${width}.png`)});
   }
  }
  await page.close();
 }
}finally{await browser.close();await fs.writeFile(path.join(out,'project-layout.json'),JSON.stringify(results,null,2));}
console.log(`${results.length} project reflow/fragment checks passed (320–1440 CSS pixels).`);
