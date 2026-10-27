#!/usr/bin/env node
// Derives the light and high-contrast themes from the site's own stylesheets.
//
// The site was designed dark, with about 800 colour declarations written directly into its
// stylesheets. Hand-writing a light and a high-contrast copy of each would leave three versions to
// keep in step. Instead this reads every stylesheet, and for each declaration that sets a colour
// it writes the same declaration with the colour mapped for the theme, scoped to
// :root[data-theme=light] or :root[data-theme=contrast]:
//
//   - the mapping works in OKLCH, so lightness can be inverted while hue is kept: the warm
//     browns of the dark design become warm off-whites, and gold accents become a deeper amber
//     that still reads on a light page;
//   - each colour is mapped by its role, taken from the property and the rule: text, background,
//     border, shadow. A gradient clipped to text is text, not background;
//   - custom properties are mapped by their name where it says what they are (--line, --muted),
//     and otherwise by how light their value is;
//   - every override carries the same added specificity, (0,2,0), so the overrides keep the
//     order of the rules they copy and win over the dark originals; !important is kept;
//   - print rules, keyframes and @font-face are left alone.
//
// src/styles/site-display.css adds the few things a mapping cannot know, such as the page
// background and the settings panel. minify-assets.mjs appends this output to that stylesheet in
// public/assets/css/site-display.min.css, and tools/test-generated-assets.mjs fails if it is stale.

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import postcss from 'postcss';
import { transform } from 'esbuild';
import { deriveChromeCss } from './derive-chrome-css.mjs';

export const DISPLAY_BUNDLE = 'public/assets/css/site-display.min.css';

export const THEME_SOURCES = [
  'src/styles/site-v18.css',
  'src/styles/site-home-v19.css',
  'src/styles/site-portfolio-v24.css',
  'src/styles/site-feed-v23.css',
  'public/assets/css/connect-v20.css',
  'public/assets/css/content-v1.css',
  'public/assets/css/media-kit.css',
  'public/assets/css/press.css',
  'public/assets/css/projects-v1.css'
];

// ---- colour maths ---------------------------------------------------------------------------

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function rgbToOklch([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), H: Math.atan2(B, A) };
}

function oklchToRgbUnclamped({ L, C, H }) {
  const A = C * Math.cos(H);
  const B = C * Math.sin(H);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ].map(fromLinear);
}

// Out-of-gamut colours lose chroma until they fit, keeping their lightness and hue.
export function oklchToRgb(lch) {
  let { C } = lch;
  for (let i = 0; i < 24; i += 1) {
    const rgb = oklchToRgbUnclamped({ ...lch, C });
    if (rgb.every((c) => c >= -0.0005 && c <= 1.0005)) return rgb.map((c) => Math.min(1, Math.max(0, c)));
    C *= 0.85;
  }
  return oklchToRgbUnclamped({ ...lch, C: 0 }).map((c) => Math.min(1, Math.max(0, c)));
}

// ---- parsing and writing colours ----------------------------------------------------------------

const NAMED = { white: [1, 1, 1], black: [0, 0, 0] };
export const COLOUR = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)|\b(?:white|black)\b/gi;

function parseNumber(token, scale) {
  return token.endsWith('%') ? parseFloat(token) / 100 : parseFloat(token) / scale;
}

export function parseColour(text) {
  const t = text.trim().toLowerCase();
  if (NAMED[t]) return { rgb: NAMED[t], a: 1 };
  if (t.startsWith('#')) {
    let hex = t.slice(1);
    if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join('');
    if (hex.length !== 6 && hex.length !== 8) return null;
    const n = (i) => parseInt(hex.slice(i, i + 2), 16) / 255;
    return { rgb: [n(0), n(2), n(4)], a: hex.length === 8 ? n(6) : 1 };
  }
  const fn = t.match(/^(rgba?|hsla?)\((.*)\)$/);
  if (!fn) return null;
  const parts = fn[2].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const a = parts[3] !== undefined ? parseNumber(parts[3], 1) : 1;
  if (fn[1].startsWith('rgb')) return { rgb: parts.slice(0, 3).map((p) => parseNumber(p, 255)), a };
  const h = (parseFloat(parts[0]) % 360 + 360) % 360;
  const s = parseFloat(parts[1]) / 100;
  const l = parseFloat(parts[2]) / 100;
  const k = (n) => (n + h / 30) % 12;
  const f = (n) => l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return { rgb: [f(0), f(8), f(4)], a };
}

export function formatColour(rgb, a) {
  const hex = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  return `#${rgb.map(hex).join('')}${a < 0.999 ? hex(a) : ''}`;
}

// ---- roles ------------------------------------------------------------------------------------

// Custom properties are mapped by what their name says they are, otherwise by their lightness.
// They matter less than they seem: every var() that holds a colour is resolved to that colour
// before mapping (see resolveVars), so each use is mapped for the way it is used. The token
// copies only serve markup that reads a token directly. "ink" is not taken as text: in this
// design --ink is the near-black page background.
function tokenRole(prop) {
  if (/line|border|rule|divider|stroke|edge/.test(prop)) return 'border';
  if (/bg|background|surface|panel|card|deep|base|canvas|shade/.test(prop)) return 'background';
  if (/text|muted|fg|copy|label/.test(prop)) return 'text';
  return 'token';
}

// Custom properties that hold a colour, from :root first and otherwise from wherever they are
// first defined.
function collectTokens(root) {
  const tokens = new Map();
  const consider = (onlyRoot) => root.walkDecls(/^--/, (decl) => {
    const isRoot = decl.parent?.selector?.trim() === ':root';
    if (onlyRoot !== isRoot || tokens.has(decl.prop)) return;
    if (decl.value.match(COLOUR) || /var\(/.test(decl.value)) tokens.set(decl.prop, decl.value);
  });
  consider(true);
  consider(false);
  return tokens;
}

// Replaces var(--token) with the token's colour, so "background: var(--ink)" is mapped as the
// background it is and "color: var(--ink)" on a gold button as the text it is.
function resolveVars(value, tokens, depth = 0) {
  if (depth > 4 || !/var\(/.test(value)) return value;
  const resolved = value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (match, name, fallback) => {
    const token = tokens.get(name);
    if (token !== undefined) return resolveVars(token, tokens, depth + 1);
    return fallback !== undefined && fallback.match(COLOUR) ? fallback.trim() : match;
  });
  return resolved;
}

function textClipped(rule) {
  let clipped = false;
  rule.walkDecls(/^(-webkit-)?background-clip$/, (d) => { if (/text/.test(d.value)) clipped = true; });
  return clipped;
}

// ---- splitting values ---------------------------------------------------------------------------

function splitTopLevel(value, separator) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of value) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    const splits = depth === 0 && (separator === ' ' ? /\s/.test(ch) : ch === separator);
    if (splits) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

const IMAGE = /^(?:-webkit-)?(?:repeating-)?(?:linear|radial|conic)-gradient\(|^url\(|^image-set\(|^none$/i;
const COLOUR_TOKEN = /^(?:#[0-9a-f]{3,8}|rgba?\(.*\)|hsla?\(.*\)|white|black|transparent|currentcolor)$/i;
const colourIn = (value, fallback) => splitTopLevel(value, ' ').find((t) => COLOUR_TOKEN.test(t)) || fallback;

// The colour-carrying longhands a declaration stands for, as [property, value, role]. Shorthands
// are split, because a copied shorthand would reset everything else it covers: "background"
// resets background-clip (turning gradient text into a solid block) and background-size, and
// "border" resets a width or style that a more specific rule may set.
function colourLonghands({ prop, value }) {
  if (prop === 'background') {
    if (/var\(/.test(value) && !IMAGE.test(value.trim())) return [];
    const layers = splitTopLevel(value, ',');
    const images = layers.map((layer) => splitTopLevel(layer, ' ').find((t) => IMAGE.test(t)) || 'none');
    const colour = colourIn(layers[layers.length - 1] || '', 'transparent');
    return [['background-image', images.join(', '), 'image'], ['background-color', colour, 'background']];
  }
  if (/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?$/.test(prop)) return [[`${prop}-color`, colourIn(value, 'currentcolor'), 'border']];
  if (/^(outline|text-decoration|column-rule)$/.test(prop)) return [[`${prop}-color`, colourIn(value, 'currentcolor'), 'border']];
  if (/^(color|-webkit-text-fill-color|caret-color|fill|stroke|accent-color)$/.test(prop)) return [[prop, value, 'text']];
  if (prop === 'background-color') return [[prop, value, 'background']];
  if (prop === 'background-image') return [[prop, value, 'image']];
  if (/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?-color$/.test(prop)) return [[prop, value, 'border']];
  if (/^(outline|text-decoration|column-rule)-color$/.test(prop)) return [[prop, value, 'border']];
  if (/^(box|text)-shadow$/.test(prop)) return [[prop, value, 'shadow']];
  return [];
}

// ---- theme mappings ---------------------------------------------------------------------------

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const neutral = (C) => C < 0.05;

const LIGHT = {
  text({ L, C, H }, a) {
    if (L < 0.5) return null; // already dark, e.g. text on a gold button
    if (neutral(C)) return [{ L: clamp(1.17 - L, 0.17, 0.46), C: C * 0.7, H }, a];
    return [{ L: clamp(1.2 - L, 0.36, 0.5), C: Math.min(C * 1.1, 0.17), H }, a];
  },
  background({ L, C, H }, a) {
    if (L <= 0.5) return [{ L: 0.985 - L * 0.32, C: Math.min(C * 0.55, 0.035), H }, a];
    // A translucent white wash over a dark surface becomes a dark wash over a light one. Opaque
    // light surfaces, such as the skip link, already suit a light page.
    if (L >= 0.85 && neutral(C) && a < 0.5) return [{ L: 0.15, C: 0, H }, a * 0.8];
    return null; // accent and light surfaces keep their colour
  },
  image(lch, a) {
    return LIGHT.background(lch, a);
  },
  border({ L, C, H }, a) {
    if (neutral(C)) return L >= 0.6 ? [{ L: 0.2, C, H }, a] : [{ L: 0.8 - L * 0.35, C: C * 0.6, H }, a];
    return [{ L: clamp(1.15 - L, 0.45, 0.62), C: Math.min(C, 0.15), H }, Math.min(1, a * 1.2)];
  },
  shadow({ L, C, H }, a) {
    return L < 0.4 ? [{ L, C, H }, a * 0.45] : [{ L: Math.min(L, 0.6), C, H }, a * 0.6];
  },
  token(lch, a) {
    return lch.L > 0.55 ? LIGHT.text(lch, a) : LIGHT.background(lch, a);
  }
};

const BLACK = { L: 0, C: 0, H: 0 };
const WHITE = { L: 1, C: 0, H: 0 };
const YELLOW = rgbToOklch([1, 0.89, 0.4]); // #ffe366

const CONTRAST = {
  text({ L, C }, a) {
    if (L < 0.5) return [BLACK, 1];
    return [neutral(C) ? WHITE : YELLOW, a < 0.4 ? a : 1];
  },
  background({ L, C }, a) {
    if (L <= 0.5) return [BLACK, a];
    if (L >= 0.85 && neutral(C)) return a < 0.5 ? [BLACK, 0] : [WHITE, 1];
    // An opaque accent surface, such as a button, turns yellow; a translucent glow goes.
    return a >= 0.95 ? [YELLOW, 1] : [BLACK, 0];
  },
  // Gradients are decoration in high contrast: every stop turns black, keeping its transparency.
  image(lch, a) {
    return [BLACK, a];
  },
  border({ C }, a) {
    return [neutral(C) ? WHITE : YELLOW, a >= 0.15 ? 1 : 0.6];
  },
  shadow() {
    return [BLACK, 0];
  },
  token(lch, a) {
    return lch.L > 0.55 ? CONTRAST.text(lch, a) : CONTRAST.background(lch, a);
  }
};

export const THEMES = { light: LIGHT, contrast: CONTRAST };

function mapValue(value, role, mapping) {
  return value.replace(COLOUR, (match) => {
    const parsed = parseColour(match);
    if (!parsed) return match;
    const mapped = mapping[role](rgbToOklch(parsed.rgb), parsed.a);
    return mapped ? formatColour(oklchToRgb(mapped[0]), mapped[1]) : match;
  });
}

// ---- selectors --------------------------------------------------------------------------------

function scopeSelector(selector, theme) {
  const scope = `:root[data-theme=${theme}]`;
  const s = selector.trim();
  if (s.startsWith(':root')) return scope + s.slice(5);
  if (/^html\b/.test(s)) return `html[data-theme=${theme}]${s.slice(4)}`;
  if (/^\.js\b/.test(s)) return `${scope}${s}`; // .js is a class on <html> itself
  return `${scope} ${s}`;
}

const SKIP_AT_RULES = /^(keyframes|-webkit-keyframes|font-face|page|counter-style)$/;

function insidePrintOrSkipped(node) {
  for (let parent = node.parent; parent && parent.type !== 'root'; parent = parent.parent) {
    if (parent.type === 'atrule') {
      if (SKIP_AT_RULES.test(parent.name)) return true;
      if (parent.name === 'media' && /\bprint\b/.test(parent.params) && !/\bscreen\b/.test(parent.params)) return true;
    }
  }
  return false;
}

/** The theme overrides for the given stylesheet sources, as one CSS string. */
export function deriveThemeCss(sources) {
  const out = postcss.root();
  const seen = new Set();
  const parsed = sources.map((source) => postcss.parse(source));
  // site-v18.css defines the tokens the page stylesheets share; a sheet's own definitions win.
  const baseTokens = collectTokens(parsed[0]);
  for (const theme of Object.keys(THEMES)) {
    const mapping = THEMES[theme];
    for (const root of parsed) {
      const tokens = new Map([...baseTokens, ...collectTokens(root)]);
      root.walkRules((rule) => {
        if (insidePrintOrSkipped(rule)) return;
        const decls = [];
        const clipped = textClipped(rule);
        rule.each((node) => {
          if (node.type !== 'decl') return;
          if (node.prop.startsWith('--')) {
            // Only custom properties that hold a colour.
            if (!node.value.match(COLOUR)) return;
            decls.push(postcss.decl({ prop: node.prop, value: mapValue(node.value, tokenRole(node.prop), mapping), important: node.important }));
            return;
          }
          // Every colour-carrying declaration is copied, changed or not, so the copies keep the
          // cascade of the originals: a more specific rule's "box-shadow: none" still beats a
          // less specific rule's shadow.
          for (const [prop, value, role] of colourLonghands({ prop: node.prop, value: resolveVars(node.value, tokens) })) {
            const effective = clipped && (role === 'image' || role === 'background') ? 'text' : role;
            decls.push(postcss.decl({ prop, value: mapValue(value, effective, mapping), important: node.important }));
          }
        });
        if (!decls.length) return;
        const selectors = rule.selectors.map((selector) => scopeSelector(selector, theme));
        const copy = postcss.rule({ selectors, nodes: decls });
        let node = copy;
        for (let parent = rule.parent; parent && parent.type === 'atrule'; parent = parent.parent) {
          node = parent.clone({ nodes: [node] });
        }
        const key = node.toString();
        if (seen.has(key)) return;
        seen.add(key);
        out.append(node);
      });
    }
  }
  return out.toString();
}

/** Reads the theme sources from an astro/ directory, including the derived header and footer. */
export async function readThemeSources(root) {
  const sources = await Promise.all(THEME_SOURCES.map((file) => fs.readFile(path.join(root, file), 'utf8')));
  const chrome = deriveChromeCss(sources[0]);
  const safety = (await fs.readFile(path.join(root, 'src/lib/layout-safety.ts'), 'utf8')).match(/<style data-layout-safety>([\s\S]*?)<\/style>/)?.[1] ?? '';
  return [...sources, chrome, safety];
}

/**
 * public/assets/css/site-display.min.css: the derived themes, then src/styles/site-display.css, so
 * the hand-written theme rules and display controls follow the generated ones and win ties.
 */
export async function displayBundle(root) {
  const own = await fs.readFile(path.join(root, 'src/styles/site-display.css'), 'utf8');
  const themes = deriveThemeCss(await readThemeSources(root));
  return (await transform(`${themes}
${own}`, { loader: 'css', minify: true, target: 'es2022', legalComments: 'none' })).code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = path.resolve(import.meta.dirname, '..');
  process.stdout.write(deriveThemeCss(await readThemeSources(root)));
}
