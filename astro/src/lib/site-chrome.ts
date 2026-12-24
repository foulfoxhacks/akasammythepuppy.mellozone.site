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

import { ANDROID_TICKER_DEADLINE, renderDisplaySettings, renderDisplayToggle } from './display-preferences';
import { SOCIAL_LINKS } from './social-links';
import siteMenu from '../data/site-menu.json';

export const SITE = 'https://akasammythepuppy.me';
export const AUTHOR = 'Sammy The Femboy Puppy';
export const BRAND_TAGLINE = 'Creator Page';
export const DISCORD_INVITE = 'https://discord.com/invite/BUvasrwDWP';
export const COMMUNITY_SITE = 'https://mellozone.site/';
export const KOFI = 'https://ko-fi.com/akasammythepuppy';
// Ko-fi's own embed address for the panel, as Sammy supplied it.
export const KOFI_EMBED = 'https://ko-fi.com/akasammythepuppy/?hidefeed=true&widget=true&embed=true&preview=true';
// The Mello Zone Discord chat, as WidgetBot addresses a channel: the server and the channel in it.
export const WIDGETBOT_EMBED = 'https://e.widgetbot.io/channels/1483048984745345099/1483050374616317963';
export const LOGO = { src: '/assets/images/site-logo-96.webp', width: 96, height: 96, alt: 'Sammy The Femboy Puppy fox logo' };

// The navigation itself is data: src/data/site-menu.json, which the admin console's menu builder
// edits and commits (worker/src/site-menu.js checks every save, so the canonical routes can never
// be dropped). This module stays the one place that renders it.
type MenuLink = { href: string; label: string };
const links = (list: ReadonlyArray<MenuLink>) => list.map(({ href, label }) => [href, label] as const);

/** The primary navigation, in order. Also the spine of the footer navigation. The header shows the
 * first NAV_SPLIT entries left of Sammy's name and the rest, with Join Discord, to the right. */
export const PRIMARY_NAV: ReadonlyArray<readonly [string, string]> = links(siteMenu.primary);

export const NAV_SPLIT = siteMenu.split;

/**
 * The footer navigation in columns, so the footer reads as grouped paths rather than one long
 * line: Home, the header's pages, then the footer-only pages. The groups carry no headings: the
 * order and the wrapping say enough, and a heading would be a new visible string on every page in
 * every language.
 */
export const FOOTER_NAV_GROUPS: ReadonlyArray<ReadonlyArray<readonly [string, string]>> = siteMenu.footer.map(links);

export const FOOTER_NAV: ReadonlyArray<readonly [string, string]> = FOOTER_NAV_GROUPS.flat();

/** Footer-only destinations on this site: the footer links that aren't Home or in the header. */
export const FOOTER_EXTRA_NAV: ReadonlyArray<readonly [string, string]> = FOOTER_NAV
  .filter(([href]) => href.startsWith('/') && href !== '/' && !PRIMARY_NAV.some(([primary]) => primary === href));

/** Policy pages, linked beside the copyright line rather than in the footer navigation. */
export const LEGAL_NAV: ReadonlyArray<readonly [string, string]> = links(siteMenu.legal);

/**
 * The machine-readable files, linked as ordinary anchors from every footer so a crawler that
 * lands on any page finds them, not only one that asks for robots.txt first. A translated page
 * links its own language's sitemap (tools/i18n.mjs).
 */
export const MACHINE_LINKS: ReadonlyArray<readonly [string, string]> = [
  ['/rss.xml', 'RSS'],
  ['/sitemap.xml', 'Sitemap'],
  ['/llms.txt', 'llms.txt'],
  ['/profile.json', 'profile.json'],
  ['/robots.txt', 'robots.txt'],
  ['/.well-known/security.txt', 'security.txt']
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

/**
 * Keep Android Open: a slow ticker under the navigation, counting down to 1 January 2027, the date
 * keepandroidopen.org gives for Android becoming a locked-down platform. It is written for this
 * site rather than embedding the campaign's own banner script (GPL-3.0), and it links there.
 * site-v18.js fills in the countdown in the page's language and runs the scroll; without
 * JavaScript, once closed, or after the date, the row is not shown.
 */
const PAUSE_ICON = '<svg aria-hidden="true" class="android-ticker-pause-icon" fill="currentColor" viewBox="0 0 24 24"><rect height="14" rx="1" width="4" x="6" y="5"></rect><rect height="14" rx="1" width="4" x="14" y="5"></rect></svg><svg aria-hidden="true" class="android-ticker-play-icon" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"></path></svg>';
const TICKER_CLOSE_ICON = '<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.2" viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"></path></svg>';

function renderAndroidTicker() {
  const item = `<span class="android-ticker-item"><strong translate="no">Keep Android Open</strong><span>Android will become a locked-down platform in <time data-android-countdown datetime="${ANDROID_TICKER_DEADLINE}"></time>.</span><a href="https://keepandroidopen.org/" rel="noopener" target="_blank" translate="no">keepandroidopen.org</a></span>`;
  return `<div class="android-ticker" data-android-ticker><div class="android-ticker-viewport"><p class="android-ticker-track">${item}</p></div>`
    + `<button aria-label="Pause the scrolling text" aria-pressed="false" class="android-ticker-button" data-android-ticker-pause type="button">${PAUSE_ICON}</button>`
    + `<button aria-label="Hide the Keep Android Open message" class="android-ticker-button" data-android-ticker-close type="button">${TICKER_CLOSE_ICON}</button></div>`;
}

// Menu labels and addresses come from site-menu.json, so they are escaped as they are written.
// The labels the site has today contain nothing to escape, so the markup is unchanged.
const escapeText = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const escapeAttribute = (value: string) => escapeText(value).replaceAll('"', '&quot;');

function navItem([href, label]: readonly [string, string], activePath?: string, currentKind: 'page' | 'location' = 'page') {
  const current = activePath && href === activePath ? ` aria-current="${currentKind}"` : '';
  return `<li><a${current} href="${escapeAttribute(href)}">${escapeText(label)}</a></li>`;
}

// Hidden until site-v18.js finds a fresh live snapshot, so a page that cannot check says nothing.
// Both strings are ones the site already has: the "Live" navigation entry, shown in capitals by the
// stylesheet, and the home hero's "LIVE now on Twitch".
const LIVE_BADGE = '<a aria-label="LIVE now on Twitch" class="live-badge" data-live-badge="" hidden="" href="/live/"><span>Live</span></a>';

export function renderSiteHeader({ activePath, brandHref = '/', variant = 'default', currentKind = 'page' }: HeaderOptions = {}) {
  const headerClass = variant === 'creator' ? 'site-header creator-header' : 'site-header';
  const brandMark = `<span aria-hidden="true" class="brand-mark"><img alt="${LOGO.alt}" height="${LOGO.height}" src="${LOGO.src}" width="${LOGO.width}"/></span>`;
  const brandCopy = `<span class="brand-copy"><strong>${AUTHOR}</strong><small>${BRAND_TAGLINE}</small></span>`;
  const item = (entry: readonly [string, string]) => navItem(entry, activePath, currentKind);
  const start = PRIMARY_NAV.slice(0, NAV_SPLIT).map(item).join('');
  const end = PRIMARY_NAV.slice(NAV_SPLIT).map(item).join('');
  return [
    `<header aria-label="Site header" class="${headerClass}"><div class="header-inner">`,
    `<a class="brand" href="${brandHref}">${brandMark}${brandCopy}</a>`,
    LIVE_BADGE,
    `<button aria-controls="site-nav" aria-expanded="false" aria-label="Open navigation" class="nav-toggle" type="button">${NAV_ICON}</button>`,
    `<nav aria-label="Primary navigation" class="site-nav" id="site-nav"><ul class="nav-group nav-group-start">${start}</ul><ul class="nav-group nav-group-end">${end}<li><a class="nav-cta" href="${DISCORD_INVITE}">Join Discord</a></li></ul></nav>`,
    // tools/i18n.mjs puts the language menu in front of the display button, so both sit in here.
    `<div class="header-tools">${renderDisplayToggle()}</div>`,
    '</div>',
    renderAndroidTicker(),
    '</header>',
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

// Brand names and file names read the same in every language, so they are marked translate="no";
// the labels around them are translated.
function renderSocialLinks() {
  const items = SOCIAL_LINKS.map(({ label, href, rel, svg, icon }) =>
    `<li><a aria-label="${label}" href="${href}"${rel ? ` rel="${rel}"` : ''} translate="no"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" ${svg}>${icon}</svg></a></li>`);
  return `<nav aria-label="Social profiles" class="footer-social"><ul>${items.join('')}</ul></nav>`;
}

/**
 * A Ko-fi button bottom-left and a Discord button bottom-right, on every page. Both are ordinary
 * links, so they work without JavaScript. With it, site-v18.js shows them only once the cookie
 * choice is made, so they never sit on the consent bar, and each opens a panel that contacts
 * ko-fi.com or WidgetBot only when it's opened.
 */
function renderFloaters() {
  const discord = SOCIAL_LINKS.find((link) => link.href === DISCORD_INVITE);
  return `<nav aria-label="Support and community" class="site-floaters" data-site-floaters><a aria-haspopup="dialog" aria-label="Support Sammy on Ko-fi" class="site-floater site-floater-kofi" data-kofi-open href="${KOFI}"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5h12v5.25A4.75 4.75 0 0 1 11.25 18.5h-2.5A4.75 4.75 0 0 1 4 13.75z"/><path d="M16 10h1.25a2.25 2.25 0 0 1 0 4.5H16"/><path d="M10 15s-2.25-1.35-2.25-2.75a1.15 1.15 0 0 1 2.25-.45 1.15 1.15 0 0 1 2.25.45C12.25 13.65 10 15 10 15z" fill="currentColor"/><path d="M7.5 5.75c0-.8.6-1 .6-1.8M10.5 5.75c0-.8.6-1 .6-1.8M13.5 5.75c0-.8.6-1 .6-1.8"/></svg></a><a aria-controls="discord-panel" aria-haspopup="dialog" aria-label="Join the Mello Zone Discord" class="site-floater site-floater-discord" data-discord-open href="${DISCORD_INVITE}"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" ${discord?.svg ?? 'fill="currentColor"'}>${discord?.icon ?? ''}</svg></a></nav>` +
    `<dialog aria-labelledby="kofi-panel-title" class="site-panel kofi-panel" data-panel-src="${KOFI_EMBED}" id="kofi-panel"><div class="site-panel-head"><p class="site-panel-title" id="kofi-panel-title">Support Sammy on Ko-fi</p><button aria-label="Close" class="site-panel-close" data-panel-close type="button"><span aria-hidden="true">×</span></button></div><div class="site-panel-frame" data-panel-frame></div><p class="site-panel-note kofi-panel-note">This panel loads from ko-fi.com. <a href="${KOFI}">Open Ko-fi instead</a></p></dialog>` +
    `<dialog aria-labelledby="discord-panel-title" class="site-panel discord-panel" data-panel-sandbox="allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts" data-panel-src="${WIDGETBOT_EMBED}" id="discord-panel"><div class="site-panel-head"><p class="site-panel-title" id="discord-panel-title">Discord</p><button aria-label="Close" class="site-panel-close" data-panel-close type="button"><span aria-hidden="true">×</span></button></div><div class="site-panel-frame" data-panel-frame></div><p class="site-panel-note discord-panel-note">This chat loads from WidgetBot, which shows the Mello Zone Discord. <a href="${DISCORD_INVITE}">Join the Mello Zone Discord</a></p></dialog>`;
}

function renderMachineLinks() {
  const links = MACHINE_LINKS.map(([href, label]) => `<a href="${href}" translate="no">${label}</a>`);
  return `<nav aria-label="For machines" class="footer-machines"><span>For machines</span>${links.join('')}</nav>`;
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
    return `<a${current} href="${escapeAttribute(href)}">${escapeText(label)}</a>`;
  };
  return [
    // Rows, each full width: the name with the profile icons, the page links, the languages with
    // the machine-readable files, then the privacy signal and the legal line.
    `<footer class="site-footer"><div class="site-footer-inner"><div class="footer-top"><div class="footer-brand"><strong>${AUTHOR}</strong><span>${BRAND_TAGLINE}</span></div>${renderSocialLinks()}</div>`,
    `<nav aria-label="Footer navigation" class="footer-links">${FOOTER_NAV_GROUPS.map((group) => `<div class="footer-link-group">${group.map(link).join('')}</div>`).join('')}</nav>`,
    // tools/i18n.mjs puts the language list at the start of this row on translated routes.
    `<div class="footer-meta">${renderMachineLinks()}</div>`,
    renderPrivacySignal(),
    // Cookie choices, beside Privacy and Terms, reopens the consent panel (site-analytics.js), so
    // taking consent back is as easy as giving it, from every page.
    `<p class="footer-legal"><span class="footer-legal-main"><span translate="no">© <span data-current-year>2026</span> Nexium Development Group, LLC // Sammy Belcastro. All Rights Reserved.</span><span class="footer-policy">${LEGAL_NAV.map(link).join('')}<button class="footer-cookie-choices" data-cookie-choices type="button">Cookie choices</button></span></span><span class="footer-build">Site build <span data-build translate="no">dev</span></span></p></div></footer>`,
    renderFloaters()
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
