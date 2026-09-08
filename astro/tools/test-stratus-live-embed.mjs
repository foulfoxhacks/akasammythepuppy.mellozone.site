import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const output=path.resolve('.astro/regression/stratus-integrated-live');await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',extraHTTPHeaders:{DNT:'1','Sec-GPC':'1'}});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const r=await page.goto('https://akasammythepuppy.me/media-kit/',{waitUntil:'networkidle'});assert.equal(r.status(),200);
 assert.equal(await page.locator('[data-history-frame] iframe').count(),0);
 await page.locator('.mk-audience-breakdown').screenshot({path:path.join(output,'audience.png')});
 await page.selectOption('#history-platform','bluesky');await page.locator('[data-kit-display="graph"]').click();
 const frame=page.frameLocator('[data-history-frame] iframe');await frame.locator('.trend').waitFor();
 assert.match(await frame.locator('.trend').textContent(),/recorded observation/i);
 assert.equal(await frame.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(5, 3, 2)');
 await page.locator('#metric-history').screenshot({path:path.join(output,'embedded-chart.png')});assert.deepEqual(errors,[]);
 await fs.writeFile(path.join(output,'result.json'),JSON.stringify({date:new Date().toISOString(),hostStatus:r.status(),realIframe:true,creatorTheme:true,pageErrors:errors},null,2));
 console.log('Real cross-origin Stratus graph loads in the production media kit with creator theme and no page exceptions.');
}finally{await browser.close();}
