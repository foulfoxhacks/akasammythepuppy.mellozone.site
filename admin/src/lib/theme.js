// Theme Studio in the console (pages/admin/settings/theme.astro). The checks and the token list are
// the creator site's own (astro/worker/src/theme-studio.js); this only turns the form into a set of
// saved colours and back.
import { CONTEXTS, THEMES, parseColor, splitKey, toHex } from '../../../astro/worker/src/theme-studio.js';

export const fieldName = (theme, key) => `c:${theme}:${key}`;
const same = (a, b) => { const x = parseColor(a); const y = parseColor(b); return Boolean(x && y) && toHex(x) === toHex(y); };

/** The colours that differ from the design, from the form; a blank field means "the design". */
export function overridesFromForm(form, manifest, {reset = null} = {}) {
  const overrides = Object.fromEntries(THEMES.map((theme) => [theme.id, {}]));
  const invalid = [];
  for (const theme of THEMES) {
    if (reset === theme.id) continue;
    for (const [key, designed] of Object.entries(manifest.themes[theme.id] ?? {})) {
      const value = String(form.get(fieldName(theme.id, key)) ?? '').trim();
      if (!value || same(value, designed)) continue;
      const color = parseColor(value);
      if (!color) { invalid.push(`${key} (${theme.label}): “${value.slice(0, 40)}” isn’t a colour.`); continue; }
      overrides[theme.id][key] = toHex(color);
    }
  }
  return {overrides, invalid};
}

/** The rows to draw for one theme: each context's tokens with the designed and current value. */
export function themeRows(manifest, overrides, themeId) {
  return CONTEXTS.map((context) => ({
    ...context,
    tokens: Object.entries(manifest.themes[themeId] ?? {})
      .filter(([key]) => splitKey(key).context === context.id)
      .map(([key, designed]) => {
        const value = overrides?.[themeId]?.[key] ?? designed;
        const color = parseColor(value);
        return {key, token: splitKey(key).token, designed, value, changed: Object.hasOwn(overrides?.[themeId] ?? {}, key), opaque: Boolean(color && color.a === 1), hex: color ? toHex(color) : value};
      })
  })).filter((context) => context.tokens.length);
}

export const changedCount = (overrides) => Object.values(overrides ?? {}).reduce((n, tokens) => n + Object.keys(tokens).length, 0);
