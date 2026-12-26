#!/usr/bin/env node
// Text must fit where it is set, at every width, on every page.
//
// A site-wide audit on 2026-10-26 found display headings split mid-word: "COMMUNITIE / S" on the
// Community page at every desktop width, "DEVELOPME / NT" on the home page at every width, and
// "Greatnes / s" and "CONNECTION / S" on small phones. It also found buttons pushed past the right
// edge, a table running off the screen and labels under 11px. Nothing caught them, because the
// existing checks looked for page-level overflow at two widths, and src/lib/layout-safety.ts lets
// headings break inside words rather than overflow, so the failure is a broken word, not a
// scrollbar.
//
// Checks, for every sitemap route plus the error page at 320, 390, 768, 1024 and 1440px:
//   - no word in text set at 28px or larger is split across lines (smaller text may break long
//     code, URLs and hashtags on purpose); a break at a soft hyphen is a hyphenation point the
//     translation marks for a word too long for its heading (tools/i18n.mjs), not a split, and
//     Japanese and Chinese, written without spaces, may break between any two characters;
//   - no visible text sits past either edge of the viewport, unless a scrolling ancestor lets the
//     reader reach it;
//   - no visible text is cut off by an ancestor that hides overflow (line clamps on cards are
//     deliberate and are not counted here);
//   - no visible text is smaller than 11px, apart from the ASCII-art terminal on /work/.
//
// Text hidden from assistive technology with aria-hidden is decoration on this site, such as the
// faint date watermark on /about/ that is meant to bleed to the section edge, so it is skipped.
//
// Usage: node tools/test-text-fit.mjs [base]   (requires npm run preview)
import { chromium } from 'playwright';
import { servedTranslations } from './served-translations.mjs';
import { sampleVideoRoutes } from './lib/route-sample.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const sitemap = await (await fetch(new URL('/sitemap.xml', base))).text();
const routes = sampleVideoRoutes([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]).pathname));
if (!routes.length) throw new Error(`No routes in ${new URL('/sitemap.xml', base).href}`);
routes.push(...await servedTranslations(base), '/missing-page-for-text-fit/');
const WIDTHS = [320, 390, 768, 1024, 1366, 1440];
const TINY_ALLOWED = ['pre.dev-terminal'];
// The Display settings can enlarge text and widen spacing, so text has to fit with those on too.
// The second pass sets the most demanding combination, saved the way the panel saves it.
const PASSES = [
  { label: '', widths: WIDTHS, prefs: null },
  { label: ' with larger text, wide spacing and the readable font', widths: [320, 768, 1024, 1440], prefs: { text: 'larger', spacing: 'wide', font: 'readable' } }
];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const failures = [];
try {
  for (const { label, widths, prefs } of PASSES) for (const width of widths) {
    // Dark is the designed default; the theme passes are checked separately.
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', colorScheme: 'dark' });
    if (prefs) await context.addInitScript((saved) => localStorage.setItem('sammy-display', saved), JSON.stringify(prefs));
    const page = await context.newPage();
    for (const route of routes) {
      await page.goto(new URL(route, base).href, { waitUntil: 'load' });
      // Offscreen Work sections skip layout until scrolled to; measure them laid out.
      await page.addStyleTag({ content: '*{content-visibility:visible!important}' });
      const found = await page.evaluate((tinyAllowed) => {
        const issues = [];
        const vw = document.documentElement.clientWidth;
        const describe = (el) => {
          const parts = [];
          for (let node = el; node && node !== document.body && parts.length < 3; node = node.parentElement) {
            let part = node.tagName.toLowerCase();
            if (node.id) part += `#${node.id}`;
            else if (node.classList.length) part += '.' + [...node.classList].slice(0, 2).join('.');
            parts.unshift(part);
          }
          return parts.join(' > ');
        };
        const shown = (el) => {
          for (let node = el; node; node = node.parentElement) {
            const s = getComputedStyle(node);
            if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
            if (s.clip === 'rect(0px, 0px, 0px, 0px)' || s.clipPath === 'inset(50%)') return false;
          }
          const r = el.getBoundingClientRect();
          return r.width > 1 && r.height > 1;
        };
        const scrollsX = (el) => {
          for (let p = el.parentElement; p; p = p.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(p).overflowX)) return true;
          return false;
        };
        const closedMenu = (el) => el.closest('.site-nav') && !el.closest('.site-nav.open') && getComputedStyle(document.querySelector('.nav-toggle') || document.body).display !== 'none';
        const holders = [...document.body.querySelectorAll('*')].filter((el) =>
          !el.closest('script,style,noscript,svg,template,[hidden],[aria-hidden="true"],.skip-link,details:not([open])') && !closedMenu(el)
          && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && shown(el));
        for (const el of holders) {
          const style = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          const size = parseFloat(style.fontSize);
          const where = describe(el);
          if (size >= 28) {
            for (const node of el.childNodes) {
              if (node.nodeType !== 3) continue;
              // Each character's line is the lowest of its boxes: after a break at a soft hyphen,
              // Chrome also reports the drawn hyphen, at the end of the line above, as part of the
              // first character below it.
              const lineOf = (index) => {
                const range = document.createRange();
                range.setStart(node, index);
                range.setEnd(node, index + 1);
                return Math.max(...[...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
              };
              const word = [...node.textContent.matchAll(/[^\s\u00a0 /–—\u00ad\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef-]{3,}/g)].find((m) => {
                const lines = new Set();
                for (let index = m.index; index < m.index + m[0].length; index++) lines.add(lineOf(index));
                lines.delete(-Infinity);
                return lines.size > 1;
              });
              if (word) { issues.push(`"${word[0]}" split across lines at ${Math.round(size)}px in ${where}`); break; }
            }
          }
          if ((rect.right > vw + 1 || rect.left < -1) && !scrollsX(el)) {
            issues.push(`past the viewport edge (${Math.round(rect.left)}–${Math.round(rect.right)} of ${vw}) in ${where}`);
          }
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const ps = getComputedStyle(p);
            if (['auto', 'scroll'].includes(ps.overflowX) || ['auto', 'scroll'].includes(ps.overflowY)) break;
            const hidesX = ['hidden', 'clip'].includes(ps.overflowX);
            const hidesY = ['hidden', 'clip'].includes(ps.overflowY);
            if (!hidesX && !hidesY) continue;
            // A line clamp hides overflow on purpose and shows an ellipsis.
            if (ps.webkitLineClamp && ps.webkitLineClamp !== 'none') break;
            const pr = p.getBoundingClientRect();
            if ((hidesX && (rect.left < pr.left - 1 || rect.right > pr.right + 1)) || (hidesY && (rect.top < pr.top - 1 || rect.bottom > pr.bottom + 1))) {
              issues.push(`cut off by ${describe(p)} in ${where}`);
            }
            break;
          }
          if (size < 11 && el.textContent.trim().length > 2 && !tinyAllowed.some((s) => el.closest(s))) {
            issues.push(`${size}px text in ${where}`);
          }
        }
        return [...new Set(issues)];
      }, TINY_ALLOWED);
      for (const issue of found) failures.push(`${route} at ${width}px${label}: ${issue}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(failures.join('\n'));
  console.error(`\n[text-fit] ${failures.length} problem(s)`);
  process.exit(1);
}
console.log(`[text-fit] text fits on ${routes.length} routes at ${WIDTHS.join(', ')}px, and at ${PASSES[1].widths.join(', ')}px${PASSES[1].label}`);
