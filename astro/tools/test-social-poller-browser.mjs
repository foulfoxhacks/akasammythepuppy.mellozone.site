import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const origin=process.argv[2]||'https://akasammythepuppy.me/api/social-poller/collector/';
const output=path.resolve('.astro/regression/social-poller-live');
await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const routes=['/?platform=twitch&username=akasammythepuppy','/widget?platform=twitch&username=akasammythepuppy&theme=creator','/widget?platform=twitch&username=akasammythepuppy&view=graph&theme=creator','/','/?platform=instagram&username=akasammythepuppy','/?platform=github&username=foulfoxhacks','/widget?platform=github&username=foulfoxhacks',...['graph','carousel','ticker'].flatMap(view=>[`/widget?platform=github&username=foulfoxhacks&view=${view}`,`/widget?platform=github&username=foulfoxhacks&view=${view}&theme=creator`])];
const results=[];
try{
 for(const width of [320,1440])for(const [index,route] of routes.entries()){
  const page=await browser.newPage({viewport:{width,height:900}});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const response=await page.goto(origin+route,{waitUntil:'networkidle'});
  assert.equal(response.status(),200);assert.equal(await page.locator('h1').count(),1);
  if(route.includes('theme=creator'))assert.equal(await page.locator('html').getAttribute('class'),'theme-creator');
  const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(layout.scroll<=layout.width+1,JSON.stringify(layout));
  await page.evaluate(await fs.readFile(path.resolve('node_modules/axe-core/axe.min.js'),'utf8'));
  const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}})).violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)})));
  // Axe runs through test evaluation, not a deployed script or relaxed CSP.
  assert.deepEqual(violations,[]);assert.deepEqual(errors,[]);
  await page.screenshot({path:path.join(output,`${width}-${index}.png`),fullPage:true});
  results.push({width,route,layout,violations,errors});await page.close();
 }
 const page=await browser.newPage();await page.goto(origin);await page.selectOption('#platform','bluesky');await page.fill('#username','akasammythepuppy.me');
 await Promise.all([page.waitForURL(url=>url.searchParams.get('platform')==='bluesky'&&url.searchParams.get('username')==='akasammythepuppy.me'),page.click('button[type=submit]')]);assert.equal(await page.locator('.profile').count(),1);await page.close();
 const motion=await browser.newPage({reducedMotion:'reduce'});await motion.goto(origin+'/widget?platform=github&username=foulfoxhacks&view=carousel',{waitUntil:'networkidle'});
 assert.equal(await motion.locator('[data-toggle]').isDisabled(),true);assert.equal(await motion.locator('.metric:visible').count(),1);
 const first=await motion.locator('.metric:visible dt').textContent();await motion.locator('[data-next]').click();assert.notEqual(await motion.locator('.metric:visible dt').textContent(),first);await motion.close();
 const staticContext=await browser.newContext({javaScriptEnabled:false});const staticPage=await staticContext.newPage();await staticPage.goto(origin+'/widget?platform=github&username=foulfoxhacks&view=carousel');assert.equal(await staticPage.locator('.metric:visible').count(),4);await staticContext.close();
 const host=await browser.newPage({viewport:{width:390,height:844}});
 await host.route('https://embed-test.invalid/',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="en"><head><title>Widget integration test</title></head><body><h1>Host page</h1><div data-social-poller data-platform="github" data-username="foulfoxhacks"></div><script src="${origin}/embed.js" defer></script></body></html>`}));
 await host.goto('https://embed-test.invalid/',{waitUntil:'networkidle'});
 const widget=host.frameLocator('iframe');await widget.locator('.profile').waitFor();
 assert.equal(await widget.locator('.metric').count(),4);assert.equal(await widget.locator('script[src="/widget-refresh.js"]').count(),1);
 assert.equal(await host.locator('iframe').getAttribute('loading'),'lazy');
 assert.equal(await host.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await host.close();
 await fs.writeFile(path.join(output,'summary.json'),JSON.stringify({results,searchForm:'passed',crossOriginEmbed:'passed',reducedMotion:'passed',noJS:'passed'},null,2));console.log(JSON.stringify({pages:results.length,failures:0,searchForm:'passed',crossOriginEmbed:'passed',reducedMotion:'passed',noJS:'passed'}));
}finally{await browser.close();}
