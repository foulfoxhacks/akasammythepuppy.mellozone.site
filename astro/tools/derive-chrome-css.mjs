#!/usr/bin/env node
// Derives the shared header and footer stylesheet from site-v18.css.
//
// The header and footer markup is defined once, in src/lib/site-chrome.ts, but it was styled
// twice: by site-v18.css for the inner pages and by its own copy in site-home-v19.css for the
// home page. The two copies drifted until the home header and footer looked like another site —
// edge-to-edge, uppercase navigation, a square button, a different menu breakpoint.
//
// site-v18.css stays the single source. This takes every rule in it that styles the header or
// footer, in source order and inside the same media queries, and produces a stylesheet the home
// page loads after its own:
//   - `.inner-page ` becomes `:is(.inner-page,body) `, because the inner-page look is the shared
//     look. Dropping the prefix outright would lower those rules' specificity and let earlier,
//     less specific rules win; :is() takes its most specific argument, so the specificity is
//     unchanged while `body` makes the selector match on every page;
//   - selectors scoped to `.creator-home` are dropped, because site-v18.css never reaches the home
//     page, so they never applied to anything;
//   - selectors in a mixed list that are not header or footer selectors are dropped;
//   - the birthday wall (.age-gate, added by site-v18.js on every page) comes along too: the home
//     page loads site-home-v19.css, not site-v18.css, so without it the wall there was unstyled;
//   - the custom properties those rules read are pinned on .site-header and .site-footer to their
//     site-v18.css values, including the overrides it makes inside media queries (the header is
//     shorter below 58rem), because site-home-v19.css defines some of the same names differently
//     (--content is wider and --purple is orange there).
//
// minify-assets.mjs writes the result to public/assets/css/site-chrome.min.css, and
// tools/test-generated-assets.mjs fails if that file is stale.

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import postcss from 'postcss';
import { transform } from 'esbuild';

export const CHROME_BUNDLE = 'public/assets/css/site-chrome.min.css';

export const CHROME_SELECTOR = /\.(site-header|header-inner|brand|brand-mark|brand-copy|brand-word|site-nav|nav-toggle|nav-cta|site-footer|site-footer-inner|footer-brand|footer-links|footer-link-group|footer-legal|nav-group|nav-group-start|nav-group-end|header-tools|site-floaters|site-floater|site-floater-kofi|site-floater-discord|site-panel|site-panel-head|site-panel-title|site-panel-close|site-panel-frame|site-panel-note|kofi-panel|kofi-panel-note|discord-panel|age-gate|age-gate-open|age-gate-form|age-gate-mark|age-gate-field|age-gate-error|age-gate-actions|age-gate-go|age-gate-leave)\b/;

function chromeSelector(selector) {
  if (!CHROME_SELECTOR.test(selector) || /\.creator-home\b|\.creator-header\b/.test(selector)) return null;
  return selector.replace(/(^|\s)\.inner-page\s+/g, '$1:is(.inner-page,body) ').trim();
}

function rootTokens(root) {
  const tokens = new Map();
  root.walkRules((rule) => {
    if (rule.selector.trim() !== ':root' || rule.parent?.type !== 'root') return;
    rule.walkDecls(/^--/, (decl) => { if (!tokens.has(decl.prop)) tokens.set(decl.prop, decl.value); });
  });
  return tokens;
}

// :root blocks inside media queries, in source order: [at-rule chain, Map of token -> value].
function mediaTokenOverrides(root) {
  const overrides = [];
  root.walkRules((rule) => {
    if (rule.selector.trim() !== ':root' || rule.parent?.type !== 'atrule') return;
    const values = new Map();
    rule.walkDecls(/^--/, (decl) => values.set(decl.prop, decl.value));
    if (values.size) overrides.push([rule.parent, values]);
  });
  return overrides;
}

const PIN_SELECTOR = '.site-header,\n.site-footer,\n.age-gate';

/** Returns the derived stylesheet text for the given site-v18.css source. */
export function deriveChromeCss(source) {
  const root = postcss.parse(source);
  const tokens = rootTokens(root);
  const out = postcss.root();
  const used = new Set();
  const animations = new Set();

  root.walkRules((rule) => {
    const selectors = [...new Set(rule.selectors.map(chromeSelector).filter(Boolean))];
    if (!selectors.length) return;
    const copy = rule.clone({ selectors });
    copy.walkDecls((decl) => {
      for (const match of decl.value.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) used.add(match[1]);
      if (decl.prop === 'animation' || decl.prop === 'animation-name') {
        for (const name of decl.value.split(/[\s,]+/)) if (/^[a-z][\w-]*$/i.test(name)) animations.add(name);
      }
    });
    let node = copy;
    for (let parent = rule.parent; parent && parent.type === 'atrule'; parent = parent.parent) {
      node = parent.clone({ nodes: [node] });
    }
    out.append(node);
  });

  // A copied rule that names an animation needs the keyframes too, or the home page's header
  // would show the live dot and its ring standing still.
  root.walkAtRules('keyframes', (atRule) => {
    if (animations.has(atRule.params.trim())) out.append(atRule.clone());
  });

  // Pin every token the rules read, and any token those tokens read in turn.
  const pinned = new Map();
  const queue = [...used];
  while (queue.length) {
    const name = queue.shift();
    if (pinned.has(name) || !tokens.has(name)) continue;
    const value = tokens.get(name);
    pinned.set(name, value);
    for (const match of value.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) queue.push(match[1]);
  }
  const pins = [];
  if (pinned.size) {
    pins.push(postcss.rule({ selector: PIN_SELECTOR, nodes: [...pinned].map(([prop, value]) => postcss.decl({ prop, value })) }));
  }
  for (const [atRule, values] of mediaTokenOverrides(root)) {
    const relevant = [...values].filter(([prop]) => pinned.has(prop));
    if (!relevant.length) continue;
    let node = postcss.rule({ selector: PIN_SELECTOR, nodes: relevant.map(([prop, value]) => postcss.decl({ prop, value })) });
    for (let parent = atRule; parent && parent.type === 'atrule'; parent = parent.parent) node = parent.clone({ nodes: [node] });
    pins.push(node);
  }
  // The wall takes the inner pages' palette (the .inner-page token overrides: orange, not the
  // :root pink), so it looks the same on the home page as on every other page.
  const innerTokens = new Map();
  root.walkRules((rule) => {
    if (rule.selector.trim() !== '.inner-page' || rule.parent?.type !== 'root') return;
    rule.walkDecls(/^--/, (decl) => innerTokens.set(decl.prop, decl.value));
  });
  const wallTokens = [...innerTokens].filter(([prop]) => pinned.has(prop));
  if (wallTokens.length) pins.push(postcss.rule({ selector: '.age-gate', nodes: wallTokens.map(([prop, value]) => postcss.decl({ prop, value })) }));
  out.prepend(...pins);
  out.prepend(postcss.comment({ text: ' Generated from src/styles/site-v18.css by tools/derive-chrome-css.mjs. Do not edit. ' }));
  return out.toString();
}

/** The minified bundle, with the same esbuild options minify-assets.mjs uses for every stylesheet. */
export async function chromeBundle(source) {
  return (await transform(deriveChromeCss(source), { loader: 'css', minify: true, target: 'es2022', legalComments: 'none' })).code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = path.resolve(import.meta.dirname, '..');
  process.stdout.write(deriveChromeCss(await fs.readFile(path.join(root, 'src/styles/site-v18.css'), 'utf8')));
}
