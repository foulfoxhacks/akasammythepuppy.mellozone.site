// Single source of truth for the site header and footer.
//
// Before this module the chrome existed in twelve places: ten copies inside
// src/page-source/*.html, one in ArticlePage.astro and one in ProjectDocument.astro. They had
// already drifted — the footer in ArticlePage.astro was missing the /media-kit/ link that
// every other page carries, so thirteen article and changelog pages linked to a different
// footer than the rest of the site.
//
// Pages declare where the chrome goes with placeholder comments and let this module render it:
//
//   <!--site-header-->            header with aria-current on the page's own nav entry
//   <!--site-header:creator-->    home page variant: .creator-header, brand anchors to #home
//   <!--site-footer-->            footer, on every page including the 404 page
//
// The styles are shared the same way: site-v18.css holds them, and the home page, which uses
// its own stylesheet, loads site-chrome.min.css derived from it (tools/derive-chrome-css.mjs).

import { renderDisplaySettings, renderDisplayToggle } from './display-preferences';

export const SITE = 'https://akasammythepuppy.me';
export const AUTHOR = 'Sammy The Femboy Puppy';
export const BRAND_TAGLINE = 'Creator Page';
export const DISCORD_INVITE = 'https://discord.mellozone.site/';
export const COMMUNITY_SITE = 'https://mellozone.site/';
export const LOGO = { src: '/assets/images/site-logo-96.webp', width: 96, height: 96, alt: 'Sammy The Femboy Puppy fox logo' };

/** The primary navigation, in order. Also the spine of the footer navigation. */
export const PRIMARY_NAV: ReadonlyArray<readonly [string, string]> = [
  ['/about/', 'About'],
  ['/work/', 'Work'],
  ['/projects/', 'Projects'],
  ['/community/', 'Community'],
  ['/schedule/', 'Schedule'],
  ['/live/', 'Live'],
  ['/connect/', 'Connect']
];

/** Footer-only destinations, appended after the primary navigation. */
export const FOOTER_EXTRA_NAV: ReadonlyArray<readonly [string, string]> = [
  ['/press/', 'Press'],
  ['/media-kit/', 'Media kit'],
  ['/blog/', 'Blog'],
  ['/changelog/', 'Changelog']
];

export const FOOTER_NAV: ReadonlyArray<readonly [string, string]> = [
  ['/', 'Home'],
  ...PRIMARY_NAV,
  ...FOOTER_EXTRA_NAV,
  [COMMUNITY_SITE, 'Mello Zone']
];

/** Policy pages, linked beside the copyright line rather than in the footer navigation. */
export const LEGAL_NAV: ReadonlyArray<readonly [string, string]> = [
  ['/privacy/', 'Privacy'],
  ['/terms/', 'Terms']
];

export interface HeaderOptions {
  /** Pathname of the page being rendered, used to mark the active nav entry. */
  activePath?: string;
  /** Home uses an in-page anchor because it is a single scrolling document. */
  brandHref?: string;
  /** Extra class names on the <header> element. */
  variant?: 'default' | 'creator';
  /**
   * 'page' marks the nav entry for this exact page; 'location' marks the section a child page
   * belongs to (a project detail page is inside /projects/ without being /projects/ itself).
   */
  currentKind?: 'page' | 'location';
}

const NAV_ICON = '<svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"></path></svg>';

function navItem([href, label]: readonly [string, string], activePath?: string, currentKind: 'page' | 'location' = 'page') {
  const current = activePath && href === activePath ? ` aria-current="${currentKind}"` : '';
  return `<li><a${current} href="${href}">${label}</a></li>`;
}

export function renderSiteHeader({ activePath, brandHref = '/', variant = 'default', currentKind = 'page' }: HeaderOptions = {}) {
  const headerClass = variant === 'creator' ? 'site-header creator-header' : 'site-header';
  const brandMark = `<span aria-hidden="true" class="brand-mark"><img alt="${LOGO.alt}" height="${LOGO.height}" src="${LOGO.src}" width="${LOGO.width}"/></span>`;
  const brandCopy = `<span class="brand-copy"><strong>${AUTHOR}</strong><small>${BRAND_TAGLINE}</small></span>`;
  const items = PRIMARY_NAV.map((entry) => navItem(entry, activePath, currentKind)).join('');
  return [
    `<header aria-label="Site header" class="${headerClass}"><div class="header-inner">`,
    `<a class="brand" href="${brandHref}">${brandMark}${brandCopy}</a>`,
    `<button aria-controls="site-nav" aria-expanded="false" aria-label="Open navigation" class="nav-toggle" type="button">${NAV_ICON}</button>`,
    `<nav aria-label="Primary navigation" class="site-nav" id="site-nav"><ul>${items}<li><a class="nav-cta" href="${DISCORD_INVITE}">Join Discord</a></li></ul></nav>`,
    renderDisplayToggle(),
    '</div></header>',
    // The settings dialog opens as a modal, in the top layer, so where it sits in the document
    // does not affect how it is shown; after the header keeps it out of the header's landmark.
    renderDisplaySettings()
  ].join('\n');
}

/**
 * The footer tells each visitor which privacy signal their own browser sends. site-v18.js picks
 * the sentence from navigator.globalPrivacyControl and navigator.doNotTrack: the same values
 * site-analytics.js reads before loading any analytics, and the Worker reads (as Sec-GPC and DNT)
 * before forwarding an event to Meta. Without JavaScript the general sentence stays.
 */
export const PRIVACY_SIGNAL_TEXT = {
  general: 'This site respects Global Privacy Control and Do Not Track.',
  gpc: 'Your browser sends Global Privacy Control, so analytics are off for this visit.',
  dnt: 'Your browser sends Do Not Track, so analytics are off for this visit.',
  none: 'Your browser sends no privacy signal. Turn on Global Privacy Control to switch analytics off.'
} as const;

const SHIELD_ICON = '<svg aria-hidden="true" class="privacy-signal-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="M12 3 5 6v5c0 4.4 2.9 8.4 7 10 4.1-1.6 7-5.6 7-10V6z"></path><path class="privacy-signal-check" d="m9 12 2 2 4-4"></path></svg>';

function renderPrivacySignal() {
  const { general, gpc, dnt, none } = PRIVACY_SIGNAL_TEXT;
  return `<p class="footer-privacy-signal" data-privacy-signal data-text-gpc="${gpc}" data-text-dnt="${dnt}" data-text-none="${none}">${SHIELD_ICON}<span class="privacy-signal-copy"><span data-privacy-signal-text>${general}</span> <a href="/privacy/#choices">Your choices</a></span></p>`;
}

export interface FooterOptions {
  /** Pathname of the page being rendered; its own footer link is marked aria-current="page". */
  activePath?: string;
  /**
   * Section this page sits inside, for pages that are not themselves a footer destination —
   * a blog entry marks /blog/ with aria-current="location".
   */
  sectionPath?: string;
}

export function renderSiteFooter({ activePath, sectionPath }: FooterOptions = {}) {
  // Marking the current destination in every navigation that contains it is the point of
  // aria-current. Before this was shared, only /press/ did it in the footer.
  const link = ([href, label]: readonly [string, string]) => {
    let current = '';
    if (activePath && href === activePath) current = ' aria-current="page"';
    else if (sectionPath && href === sectionPath) current = ' aria-current="location"';
    return `<a${current} href="${href}">${label}</a>`;
  };
  return [
    `<footer class="site-footer"><div class="site-footer-inner"><div class="footer-brand"><strong>${AUTHOR}</strong><span>${BRAND_TAGLINE}</span>${renderPrivacySignal()}</div>`,
    `<nav aria-label="Footer navigation" class="footer-links">${FOOTER_NAV.map(link).join('')}</nav>`,
    `<p class="footer-legal"><span class="footer-legal-main"><span translate="no">© <span data-current-year>2026</span> Nexium Development Group, LLC // Sammy Belcastro. All Rights Reserved.</span><span class="footer-policy">${LEGAL_NAV.map(link).join('')}</span></span><span>Design foundation: <a href="https://html5up.net/big-picture">Big Picture by HTML5 UP</a>.</span></p></div></footer>`
  ].join('\n');
}

const HEADER_PLACEHOLDER = /<!--\s*site-header(?::([a-z-]+))?\s*-->/i;
const FOOTER_PLACEHOLDER = /<!--\s*site-footer(?::([a-z-]+))?\s*-->/i;

/**
 * Replaces the chrome placeholders in a raw page-source document. Throws when a document
 * declares no footer placeholder, so a page cannot silently lose its footer.
 */
export function injectSiteChrome(source: string, { activePath, sectionPath }: { activePath?: string; sectionPath?: string } = {}) {
  if (!FOOTER_PLACEHOLDER.test(source)) {
    throw new Error('page source has no <!--site-footer--> placeholder');
  }
  return source
    .replace(HEADER_PLACEHOLDER, (_match, variant) => renderSiteHeader({
      activePath,
      variant: variant === 'creator' ? 'creator' : 'default',
      brandHref: variant === 'creator' ? '#home' : '/'
    }))
    .replace(FOOTER_PLACEHOLDER, () => renderSiteFooter({ activePath, sectionPath }));
}
