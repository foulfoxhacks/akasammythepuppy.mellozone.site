// Visitor display preferences: theme, text size, spacing, a readable font, link underlines with
// bold focus outlines, and reduced motion. The same choices the creator site offers
// (astro/src/lib/display-preferences.ts); the themes are this site's own.
//
// Choices are stored in this browser only and set as data attributes on <html>:
//   data-theme          dark | light | contrast, resolved from the choice
//   data-theme-choice   dark | light | contrast | system, what the visitor picked
//   data-text           large | larger
//   data-spacing        wide
//   data-font           readable
//   data-links          underline
//   data-motion         reduce (also set when the device asks for reduced motion)
//   data-js             present once scripts can run
// src/styles/tokens.css styles each one; src/scripts/display-settings.ts runs the panel.

export const DISPLAY_STORAGE_KEY = 'sammy-display';

export const THEMES = [
  { id: 'dark', label: 'Obsidian (dark)' },
  { id: 'light', label: 'Paper (light)' },
  { id: 'contrast', label: 'High contrast' },
  { id: 'system', label: 'Follow this device' }
] as const;

export const TEXT_SIZES = [
  { id: 'default', label: 'Default' },
  { id: 'large', label: 'Large' },
  { id: 'larger', label: 'Larger' }
] as const;

export const TOGGLES = [
  { key: 'spacing', value: 'wide', label: 'Wider line and letter spacing' },
  { key: 'font', value: 'readable', label: 'Atkinson Hyperlegible for all text' },
  { key: 'links', value: 'underline', label: 'Underline every link, bolder focus outline' },
  { key: 'motion', value: 'reduce', label: 'Reduce motion' }
] as const;

/**
 * Runs in <head> before the first paint, so a saved theme or text size never flashes in after the
 * page appears. The site is dark unless the visitor picks otherwise; a device that asks for more
 * contrast gets the contrast theme. Without JavaScript nothing is set and the dark theme applies.
 */
export const APPLY_SAVED = `(()=>{const d=document.documentElement;d.dataset.js='';let p={};try{p=JSON.parse(localStorage.getItem('${DISPLAY_STORAGE_KEY}')||'{}')||{}}catch(e){}const m=q=>matchMedia(q).matches;const c=['dark','light','contrast','system'].includes(p.theme)?p.theme:'dark';d.dataset.themeChoice=c;d.dataset.theme=m('(prefers-contrast: more)')&&c!=='light'?'contrast':c==='system'?(m('(prefers-color-scheme: light)')?'light':'dark'):c;for(const[k,v]of[['text',['large','larger']],['spacing',['wide']],['font',['readable']],['links',['underline']],['motion',['reduce']]])if(v.includes(p[k]))d.dataset[k]=p[k];if(m('(prefers-reduced-motion: reduce)'))d.dataset.motion='reduce'})();`;

/** True when motion should be held still: the device or the visitor asked for it. */
export const motionReduced = () => typeof document !== 'undefined' && document.documentElement.dataset.motion === 'reduce';
