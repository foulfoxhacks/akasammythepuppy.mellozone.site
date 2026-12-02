// The site's authored stylesheets, in cascade order: one list for every tool that reads them.
//
// Six tools used to keep their own copy of this list (minify-assets, derive-theme-css, css-tokens,
// report-dead-css, test-font-stack and test-generated-assets), so a new stylesheet meant six
// edits, and two people adding one at once meant six merge conflicts.
//
// The order is the order pages link them in. The derived light and high-contrast themes keep it,
// so between two rules of equal specificity the theme override of the later sheet still wins, as
// the dark original does. site-v18.css must stay first: it defines the tokens the other sheets
// share (tools/derive-theme-css.mjs reads its tokens as the base).
//
// The page-flow sheets (docs/page-flow.md) come last because pages link them after their own
// stylesheet. The batch sheets are named here before they exist, so a batch adds its sheet
// without editing this file; a sheet that does not exist yet is simply left out.

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

const ORDER = [
  // Generated: src/styles/<name>.css is minified to public/assets/css/<name>.min.css.
  { name: 'site-v18', generated: true },
  { name: 'site-home-v19', generated: true },
  // Served as authored from public/assets/css/.
  { name: 'connect-v20' },
  { name: 'content-v1' },
  { name: 'media-kit' },
  { name: 'press' },
  { name: 'projects-v1' },
  // Page flow: the shared layout system, then one sheet for each batch of reworked pages.
  { name: 'site-flow', generated: true },
  { name: 'flow-story', generated: true },
  { name: 'flow-work', generated: true },
  { name: 'flow-community', generated: true },
  { name: 'flow-updates', generated: true },
  { name: 'flow-trust', generated: true },
  // Pages built from the core records: /accounts/ and /timeline/.
  { name: 'flow-records', generated: true }
];

const sourceOf = ({ name, generated }) => (generated ? `src/styles/${name}.css` : `public/assets/css/${name}.css`);
const exists = (file) => fs.existsSync(path.join(root, file));

/** Every authored stylesheet that exists, as a path from astro/, in cascade order. */
export const STYLESHEETS = ORDER.map(sourceOf).filter(exists);

/** The generated bundles: { source, bundle } paths from astro/, in cascade order. */
export const GENERATED_CSS = ORDER.filter((sheet) => sheet.generated)
  .map((sheet) => ({ source: sourceOf(sheet), bundle: `public/assets/css/${sheet.name}.min.css` }))
  .filter(({ source }) => exists(source));

/** Display settings: hand-written theme rules, bundled after the derived themes, not on its own. */
export const DISPLAY_SOURCE = 'src/styles/site-display.css';
