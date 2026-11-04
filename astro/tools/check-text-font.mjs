#!/usr/bin/env node
// A layout check's result belongs to the font it measured.
//
// The site's text uses each visitor's system font, so text-fit passing or failing says nothing
// until you know which font Chrome used. This asks Chrome what it rendered a page's text in, prints
// it, and fails if that is not the expected font, so a change to the CI image cannot move every
// layout check onto a different font without anyone noticing. See tools/ci-fonts.conf.
//
// Usage: node tools/check-text-font.mjs [base] [expected family]   (requires npm run preview)
import { chromium } from 'playwright';

const [base = 'http://127.0.0.1:8787', expected = ''] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.goto(new URL('/about/', base).href, { waitUntil: 'load' });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'main p' });
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
  const measured = fonts.map((font) => font.familyName);
  console.log(`[text-font] Chrome set this text in: ${measured.join(', ') || 'nothing'}`);
  if (expected && !measured.includes(expected)) {
    console.error(`[text-font] expected ${expected}; the layout checks would measure the wrong font`);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
