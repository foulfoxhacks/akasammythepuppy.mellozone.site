// Editorial-only captures. Run the pinned Rank Math checkout on loopback first.
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import sharp from 'sharp';
const out=new URL('../public/assets/images/projects/',import.meta.url);
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  const response=await page.goto('http://127.0.0.1:4190/',{waitUntil:'networkidle',timeout:120000});
  if(!response.ok())throw Error(`Preview returned ${response.status()}`);
  await page.getByText('Dashboard',{exact:true}).first().waitFor();
  console.log((await page.locator('body').innerText()).slice(0,8000));
  const image=await page.screenshot();
  await sharp(image).webp({quality:90,effort:6}).toFile(fileURLToPath(new URL('rank-math-nextjs-20260907.webp',out)));
}finally{await browser.close();}
await sharp(await fs.readFile(new URL('../src/assets/unitycord-integration.svg',import.meta.url)))
  .webp({quality:90,effort:6}).toFile(fileURLToPath(new URL('unitycord-20260907.webp',out)));
