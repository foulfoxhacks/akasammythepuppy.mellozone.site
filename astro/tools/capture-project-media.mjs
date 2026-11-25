// Explicit editorial capture, never part of a deployment or a scheduled refresh.
// Capture actual public interfaces/source pages; do not generate mock application UI.
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createToolFetch } from './lib/http.mjs';
// Source images can be large; everything else about the request is the shared default.
const toolFetch = createToolFetch({ maxResponseBytes: 40 * 1024 * 1024 });
const out = new URL('../public/assets/images/projects/', import.meta.url);
await fs.mkdir(out, {recursive:true});
const images = {
  pearconnect:'https://raw.githubusercontent.com/foulfoxhacks/PearConnect-Song-Requests/c4495128591010fe1c9fab4ba9b2534e5f35eb0d/docs/images/desktop-overview.png',
  tikcord:'https://raw.githubusercontent.com/foulfoxhacks/TikCord-Presence/649571fe187d39b1fed15953a490fe49899f7365/docs/preview.png'
};
async function save(slug, buffer, source) {
  const target = new URL(`${slug}-20260907.webp`,out);
  await sharp(buffer,{limitInputPixels:40_000_000}).resize({width:1440,withoutEnlargement:true}).webp({quality:90,effort:6}).toFile(fileURLToPath(target));
  const info=await sharp(await fs.readFile(target)).metadata();
  console.log(JSON.stringify({slug,source,width:info.width,height:info.height,bytes:(await fs.stat(target)).size}));
}
for (const [slug,url] of Object.entries(images)) {
  const response=await toolFetch(url);
  if(!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw Error(`Invalid source: ${url}`);
  await save(slug,Buffer.from(await response.arrayBuffer()),url);
}
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  const context = await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1,colorScheme:'dark'});
  for (const [slug,url] of Object.entries({
    'seo-index-variscripts':'https://webtools.mellozone.site/docs/'
  })) {
    const page=await context.newPage();
    const response=await page.goto(url,{waitUntil:'networkidle',timeout:45000});
    if(!response.ok()) throw Error(`${url}: ${response.status()}`);
    const target=slug==='seo-index-variscripts'?page.locator('body'):page.locator('article.markdown-body').first();
    await target.waitFor({state:'visible'});
    if(slug!=='seo-index-variscripts') await target.evaluate(el=>el.scrollIntoView({block:'start'}));
    await save(slug,await page.screenshot({fullPage:false}),url);
    await page.close();
  }
} finally {await browser.close();}
