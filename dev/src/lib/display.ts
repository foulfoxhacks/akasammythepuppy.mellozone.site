// Visitor display preferences, the same choices the creator site offers (see
// astro/src/lib/display-preferences.ts): theme, text size, spacing, a readable font, link
// underlines with bold focus outlines, and reduced motion.
//
// Choices are stored in this browser only and shown as data attributes on <html>:
//   data-theme          dark | light | contrast, resolved from the choice; "system" follows the
//                       device's colour-scheme and contrast settings. Deep space (dark) is the
//                       default, unless the device asks for more contrast.
//   data-theme-choice   system | dark | light | contrast, what the visitor picked
//   data-text           large | larger
//   data-spacing        wide
//   data-font           readable
//   data-links          underline
//   data-motion         reduce
// src/styles/global.css styles each one; DisplaySettings.svelte runs the panel.

export const DISPLAY_STORAGE_KEY = 'sammy-display';
// The recently played ticker under the navigation (SpotifyTicker.svelte): closing it hides it for
// 30 days. The head script applies that before the first paint, so the header never changes height
// in front of the visitor.
export const TICKER_STORAGE_KEY = 'ffh-ticker-hidden';
export const TICKER_HIDE_MS = 30 * 24 * 60 * 60 * 1000;

export const THEMES = ['system', 'dark', 'light', 'contrast'] as const;
export const TEXT_SIZES = ['default', 'large', 'larger'] as const;
export const TOGGLES = {
  spacing: 'wide',
  font: 'readable',
  links: 'underline',
  motion: 'reduce'
} as const;

/**
 * Runs in <head> before the first paint, so a saved theme or text size never flashes in after the
 * page appears. Without JavaScript nothing is set, the site shows Deep space, and the
 * settings button stays hidden because it could not work.
 */
export const APPLY_SAVED = `(()=>{const d=document.documentElement;let p={};try{p=JSON.parse(localStorage.getItem('${DISPLAY_STORAGE_KEY}')||'{}')||{}}catch(e){}const m=q=>matchMedia(q).matches;const c=['system','light','contrast'].includes(p.theme)?p.theme:'dark';d.dataset.themeChoice=c;d.dataset.theme=c==='dark'?(m('(prefers-contrast: more)')&&!p.theme?'contrast':'dark'):c!=='system'?c:m('(prefers-contrast: more)')?'contrast':m('(prefers-color-scheme: dark)')?'dark':'light';for(const[k,v]of[['text',['large','larger']],['spacing',['wide']],['font',['readable']],['links',['underline']],['motion',['reduce']]])if(v.includes(p[k]))d.dataset[k]=p[k];try{const t=+localStorage.getItem('${TICKER_STORAGE_KEY}');if(t&&Date.now()-t<${TICKER_HIDE_MS})d.dataset.ticker='hidden'}catch(e){}d.dataset.displayReady=''})();`;
