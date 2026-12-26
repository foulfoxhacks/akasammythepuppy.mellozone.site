// Theme Studio (2026-12-26): the site's colour tokens per theme, changed from the console and
// checked for contrast before anything is saved.
//
// - The tokens and their designed values come from the stylesheets themselves
//   (tools/theme-tokens.mjs writes them to src/data/theme-manifest.json): every colour custom
//   property declared directly on :root (dark, the design), :root[data-theme=light] and
//   :root[data-theme=contrast]. The light and high-contrast values are mostly derived by
//   tools/derive-theme-css.mjs; a studio change replaces the derived value for that theme only.
// - Changes are kept in src/data/theme-tokens.json and applied by the build to the stylesheets it
//   ships (theme-tokens.mjs --apply, before optimize-delivery.mjs). The authored stylesheets and
//   their minified bundles are never rewritten, so AGENTS.md rule 11 holds.
// - Every change is checked here, by the console, by the backend before it commits and by the
//   build: a colour that fails a WCAG contrast pair is refused, never shipped.

export const THEME_FILE = 'astro/src/data/theme-tokens.json';
export const THEMES = [
  {id: 'dark', label: 'Dark (the design)', selector: ':root'},
  {id: 'light', label: 'Light', selector: ':root[data-theme=light]'},
  {id: 'contrast', label: 'High contrast', selector: ':root[data-theme=contrast]'}
];
export const THEME_IDS = THEMES.map((theme) => theme.id);
// Inner pages set their own page colours (.inner-page), so each theme has two sets: the root's,
// used by the home page and everything shared, and the inner pages'. A saved key is the token
// ("--text") or the context and the token (".inner-page --text").
export const CONTEXTS = [{id: '', label: 'Home page and shared'}, {id: '.inner-page', label: 'Inner pages'}];
const normal = (selector) => selector.trim().replace(/\s+/g, ' ').replace(/"/g, '');

/** {theme, context} for a rule selector that sets a theme's colours, or null. */
export function scopeOfSelector(selector) {
  const text = normal(selector);
  for (const theme of THEMES) {
    for (const context of CONTEXTS) {
      const expected = context.id ? (theme.id === 'dark' ? context.id : `${theme.selector} ${context.id}`) : theme.selector;
      if (text === expected) return {theme: theme.id, context: context.id};
    }
  }
  return null;
}
export const tokenKey = (context, token) => (context ? `${context} ${token}` : token);
export const splitKey = (key) => { const parts = String(key).split(' '); return parts.length === 2 ? {context: parts[0], token: parts[1]} : {context: '', token: parts[0]}; };

const TOKEN = /^(\.inner-page )?--[a-z][a-z0-9-]{0,40}$/;
const NAMED = {black: [0, 0, 0, 1], white: [255, 255, 255, 1], transparent: [0, 0, 0, 0]};

/** {r, g, b, a} (0–255, alpha 0–1) from hex, rgb()/rgba() or black/white, or null. */
export function parseColor(input) {
  const value = String(input ?? '').trim().toLowerCase();
  if (Object.hasOwn(NAMED, value)) { const [r, g, b, a] = NAMED[value]; return {r, g, b, a}; }
  let match = value.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (match) {
    let hex = match[1];
    if (hex.length <= 4) hex = [...hex].map((c) => c + c).join('');
    const n = (i) => parseInt(hex.slice(i, i + 2), 16);
    return {r: n(0), g: n(2), b: n(4), a: hex.length === 8 ? Math.round((n(6) / 255) * 1000) / 1000 : 1};
  }
  match = value.match(/^rgba?\(\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/);
  if (match) {
    const channel = (text) => Math.round(Math.min(255, text.endsWith('%') ? parseFloat(text) * 2.55 : parseFloat(text)));
    const alpha = match[4] === undefined ? 1 : Math.min(1, match[4].endsWith('%') ? parseFloat(match[4]) / 100 : parseFloat(match[4]));
    const color = {r: channel(match[1]), g: channel(match[2]), b: channel(match[3]), a: alpha};
    return [color.r, color.g, color.b, color.a].every(Number.isFinite) ? color : null;
  }
  return null;
}

const hex2 = (n) => n.toString(16).padStart(2, '0');
/** #rrggbb (or #rrggbbaa with alpha), the one form the studio saves. */
export const toHex = ({r, g, b, a = 1}) => `#${hex2(r)}${hex2(g)}${hex2(b)}${a < 1 ? hex2(Math.round(a * 255)) : ''}`;

const linear = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = ({r, g, b}) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
/** A colour with alpha, laid over an opaque background. */
const over = (top, bottom) => ({r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1});

/** WCAG 2 contrast ratio of a foreground over an opaque background, to two decimals. */
export function contrastRatio(foreground, background) {
  const fg = typeof foreground === 'string' ? parseColor(foreground) : foreground;
  const bg = typeof background === 'string' ? parseColor(background) : background;
  if (!fg || !bg || bg.a < 1) return null;
  const [a, b] = [luminance(over(fg, bg)), luminance(bg)];
  return Math.floor(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
}

// The pairs the site's pages actually put together: body and muted text at 4.5:1 (WCAG AA), and
// accents, focus rings and lines that carry meaning at 3:1 (large text and controls). A pair is
// checked in each theme that has both tokens.
export const PAIRS = [
  {fg: '--text', bg: '--bg-deep', min: 4.5, use: 'Body text on the page'},
  {fg: '--muted', bg: '--bg-deep', min: 4.5, use: 'Muted text on the page'},
  {fg: '--pink', bg: '--bg-deep', min: 3, use: 'Pink accent on the page'},
  {fg: '--cyan', bg: '--bg-deep', min: 3, use: 'Cyan accent on the page'},
  {fg: '--paper', bg: '--ink', min: 4.5, use: 'Home page text'},
  {fg: '--gold', bg: '--ink', min: 3, use: 'Home page gold accent'},
  {fg: '--orange', bg: '--ink', min: 3, use: 'Home page orange accent'},
  {fg: '--flow-ink', bg: '--flow-surface', min: 4.5, use: 'Headings on story sections'},
  {fg: '--flow-text', bg: '--flow-surface', min: 4.5, use: 'Text on story sections'},
  {fg: '--flow-muted', bg: '--flow-surface', min: 4.5, use: 'Muted text on story sections'},
  {fg: '--flow-text', bg: '--flow-surface-raised', min: 4.5, use: 'Text on raised story cards'},
  {fg: '--flow-accent', bg: '--flow-surface', min: 3, use: 'Accent on story sections'},
  {fg: '--display-text', bg: '--display-surface', min: 4.5, use: 'Display settings text'},
  {fg: '--display-muted', bg: '--display-surface', min: 4.5, use: 'Display settings hints'},
  {fg: '--display-text', bg: '--display-raised', min: 4.5, use: 'Display settings raised text'},
  {fg: '--display-text', bg: '--display-selected', min: 4.5, use: 'Selected display option'},
  {fg: '--display-on-accent', bg: '--display-accent', min: 4.5, use: 'Text on accent buttons'},
  {fg: '--display-accent', bg: '--display-surface', min: 3, use: 'Accent on display settings'},
  {fg: '--display-focus', bg: '--display-surface', min: 3, use: 'Focus ring'}
];

/** The overrides file's shape, cleaned: {dark: {--token: '#hex'}, light: {...}, contrast: {...}}. */
export function cleanOverrides(input) {
  const out = Object.fromEntries(THEME_IDS.map((id) => [id, {}]));
  for (const id of THEME_IDS) {
    for (const [token, value] of Object.entries(input?.[id] ?? {})) {
      const color = parseColor(value);
      if (TOKEN.test(token) && color) out[id][token] = toHex(color);
    }
  }
  return out;
}

/**
 * Every pair checked in every theme with the overrides applied, and the reasons a set of
 * overrides can't be saved: an unknown theme or token, a value that isn't a colour, a failing pair.
 */
export function checkTheme(manifest, overrides = {}) {
  const errors = [];
  for (const [id, tokens] of Object.entries(overrides ?? {})) {
    if (!THEME_IDS.includes(id)) { errors.push(`“${id}” isn’t a theme.`); continue; }
    for (const [token, value] of Object.entries(tokens ?? {})) {
      if (!Object.hasOwn(manifest.themes?.[id] ?? {}, token)) errors.push(`${token} isn’t a colour in the ${id} theme.`);
      else if (!parseColor(value)) errors.push(`${token} (${id}): “${String(value).slice(0, 40)}” isn’t a colour. Use #rrggbb.`);
    }
  }
  const pairs = [];
  for (const theme of THEMES) {
    const merged = {...(manifest.themes?.[theme.id] ?? {}), ...(overrides?.[theme.id] ?? {})};
    const saved = overrides?.[theme.id] ?? {};
    for (const context of CONTEXTS) {
      // What a page in this context sees: the root's colours, then the context's own.
      const values = {};
      const source = {};
      for (const [key, value] of Object.entries(merged)) {
        const parts = splitKey(key);
        if (parts.context === '' && !Object.hasOwn(values, parts.token)) { values[parts.token] = value; source[parts.token] = key; }
      }
      if (context.id) {
        let any = false;
        for (const [key, value] of Object.entries(merged)) {
          const parts = splitKey(key);
          if (parts.context === context.id) { values[parts.token] = value; source[parts.token] = key; any = true; }
        }
        if (!any) continue;
      }
      for (const pair of PAIRS) {
        if (!values[pair.fg] || !values[pair.bg]) continue;
        // An inner-page pair is checked only where the inner pages set one of its colours.
        if (context.id && !source[pair.fg].startsWith(context.id) && !source[pair.bg].startsWith(context.id)) continue;
        const ratio = contrastRatio(values[pair.fg], values[pair.bg]);
        if (ratio === null) continue;
        const changed = Object.hasOwn(saved, source[pair.fg]) || Object.hasOwn(saved, source[pair.bg]);
        const result = {theme: theme.id, context: context.id, ...pair, foreground: values[pair.fg], background: values[pair.bg], ratio, ok: ratio >= pair.min, changed};
        pairs.push(result);
        // A designed value that already falls short is reported, but only a change can make it worse.
        if (!result.ok && changed) errors.push(`${theme.label}${context.id ? ', inner pages' : ''}: ${pair.use} would be ${ratio}:1 (${pair.fg} on ${pair.bg}); it needs ${pair.min}:1.`);
      }
    }
  }
  return {errors, pairs};
}

/** The overrides file as committed: only the themes with changes, tokens sorted. */
export function serializeTheme(overrides) {
  const clean = cleanOverrides(overrides);
  const themes = Object.fromEntries(THEME_IDS.map((id) => [id, Object.fromEntries(Object.entries(clean[id]).sort(([a], [b]) => a.localeCompare(b)))]));
  return `${JSON.stringify({$comment: 'Theme Studio colours (worker/src/theme-studio.js). Edit from the console: Settings, Theme.', ...themes}, null, 2)}\n`;
}
