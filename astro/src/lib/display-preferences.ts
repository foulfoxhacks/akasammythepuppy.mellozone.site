// Visitor display preferences: theme, text size, spacing, a readable font, link underlines with
// bold focus outlines, and reduced motion.
//
// Choices are stored in this browser only (localStorage) and shown as data attributes on <html>:
//   data-theme          dark | light | contrast, resolved from the choice; "system" follows the
//                       device's colour-scheme and contrast settings
//   data-theme-choice   system | dark | light | contrast, what the visitor picked
//   data-text           large | larger
//   data-spacing        wide
//   data-font           readable
//   data-links          underline
//   data-motion         reduce
// src/styles/site-display.css styles each one; site-v18.js runs the panel.
//
// DISPLAY_HEAD goes in every page's <head>. Its script runs before the first paint, so a saved
// theme or text size never flashes in after the page appears. Without JavaScript nothing is set
// and the site looks as designed; the settings button stays hidden, because it could not work.

export const DISPLAY_STORAGE_KEY = 'sammy-display';
export const DISPLAY_STYLESHEET = '/assets/css/site-display.min.css';
// The Keep Android Open ticker under the navigation (site-chrome.ts): closing it hides it for 30
// days, and it is gone after the date it counts down to. The head script applies both before the
// first paint, so the header never changes height in front of the visitor.
export const TICKER_STORAGE_KEY = 'sammy-ticker-hidden';
export const ANDROID_TICKER_DEADLINE = '2027-01-01T00:00:00';

// The light and high-contrast rules are not in the page's stylesheet: tools/optimize-delivery.mjs
// splits them into one sheet per theme and names each on the page bundle's <link> as
// data-theme-light / data-theme-contrast. The script adds the sheet for the theme in use straight
// after the bundle (blocking="render", so the page never paints in the wrong theme), and again
// whenever data-theme changes, as it does from the Display settings panel. A visitor on the
// default dark theme never downloads or matches them.
const LOAD_THEME = `const s=t=>{const b=document.querySelector('link[data-theme-'+t+']');if(!b||document.querySelector('link[data-theme-sheet="'+t+'"]'))return;const l=document.createElement('link');l.rel='stylesheet';l.href=b.getAttribute('data-theme-'+t);l.dataset.themeSheet=t;l.setAttribute('blocking','render');b.after(l)};s(d.dataset.theme);new MutationObserver(()=>s(d.dataset.theme)).observe(d,{attributeFilter:['data-theme']});`;

const APPLY_SAVED = `(()=>{const d=document.documentElement;let p={};try{p=JSON.parse(localStorage.getItem('${DISPLAY_STORAGE_KEY}')||'{}')||{}}catch(e){}const m=q=>matchMedia(q).matches;const c=['dark','light','contrast'].includes(p.theme)?p.theme:'system';d.dataset.themeChoice=c;d.dataset.theme=c!=='system'?c:m('(prefers-contrast: more)')?'contrast':m('(prefers-color-scheme: light)')?'light':'dark';${LOAD_THEME}for(const[k,v]of[['text',['large','larger']],['spacing',['wide']],['font',['readable']],['links',['underline']],['motion',['reduce']]])if(v.includes(p[k]))d.dataset[k]=p[k];try{const t=+localStorage.getItem('${TICKER_STORAGE_KEY}');if((t&&Date.now()-t<2592e6)||Date.now()>=Date.parse('${ANDROID_TICKER_DEADLINE}'))d.dataset.ticker='hidden'}catch(e){}d.dataset.displayReady=''})();`;

export const DISPLAY_HEAD = `<script>${APPLY_SAVED}</script><link rel="stylesheet" href="${DISPLAY_STYLESHEET}"/>`;

const DISPLAY_ICON = '<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"></circle><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" stroke="none"></path></svg>';
const CLOSE_ICON = '<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"></path></svg>';

export function renderDisplayToggle() {
  return `<button aria-controls="display-settings" aria-haspopup="dialog" aria-label="Display settings" class="display-toggle" data-display-open type="button">${DISPLAY_ICON}</button>`;
}

const radio = (name: string, value: string, label: string) =>
  `<label class="display-option"><input name="${name}" type="radio" value="${value}"/><span>${label}</span></label>`;
const checkbox = (name: string, value: string, label: string, hint = '') =>
  `<label class="display-option"><input name="${name}" type="checkbox" value="${value}"/><span>${label}${hint ? `<small>${hint}</small>` : ''}</span></label>`;

export function renderDisplaySettings() {
  return [
    '<dialog aria-labelledby="display-settings-title" class="display-settings" id="display-settings">',
    '<form class="display-settings-form" method="dialog">',
    `<div class="display-settings-head"><h2 id="display-settings-title">Display settings</h2><button aria-label="Close display settings" class="display-settings-close" type="submit" value="close">${CLOSE_ICON}</button></div>`,
    '<fieldset class="display-group"><legend>Theme</legend><div class="display-choices display-choices-two">',
    radio('theme', 'system', 'Match my device'), radio('theme', 'dark', 'Dark'), radio('theme', 'light', 'Light'), radio('theme', 'contrast', 'High contrast'),
    '</div></fieldset>',
    '<fieldset class="display-group"><legend>Text size</legend><div class="display-choices display-choices-three">',
    radio('text', 'default', 'Default'), radio('text', 'large', 'Large'), radio('text', 'larger', 'Larger'),
    '</div></fieldset>',
    '<fieldset class="display-group"><legend>Reading and motion</legend><div class="display-toggles">',
    checkbox('spacing', 'wide', 'Wider line, word and letter spacing'),
    checkbox('font', 'readable', 'Readable font', 'Atkinson Hyperlegible'),
    checkbox('links', 'underline', 'Underline links and show bold focus outlines'),
    checkbox('motion', 'reduce', 'Reduce motion', 'Always on when your device asks for reduced motion'),
    checkbox('ticker', 'shown', 'Show the Keep Android Open message', 'Closing it hides it for 30 days'),
    '</div></fieldset>',
    '<div class="display-settings-foot"><p>Saved in this browser only.</p><div class="display-actions"><button class="display-reset" data-display-reset type="button">Reset</button><button class="display-done" type="submit" value="done">Done</button></div></div>',
    '</form>',
    '</dialog>'
  ].join('');
}
