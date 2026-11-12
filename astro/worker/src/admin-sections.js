// The admin panel's Content, SEO and Settings pages. Plain HTML and forms, like every admin page.
//
// Content and SEO read dist/admin/report.json, which tools/admin-report.mjs writes at the end of
// each build. Settings reads and writes site-settings.js.

import { REPOSITORY, SITE, escapeHtml, page, when } from './admin-ui.js';
import { AD_PLACES, CACHE_SECONDS, LIMITS, VERIFICATION } from './site-settings.js';

const notices = ({message, error}) => `${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}${message ? `<p class="note" role="status">${escapeHtml(message)}</p>` : ''}`;
const plural = (count, one, many = `${one}s`) => `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
const tile = (label, value, note, tone = '') => `<div class="tile${tone ? ` ${tone}` : ''}"><span class="tile-label">${label}</span><strong>${escapeHtml(value)}</strong><span class="tile-note">${note}</span></div>`;
const flags = (list) => list.length
  ? list.map((item) => `<span class="flag">${escapeHtml(item)}</span>`).join('')
  : '<span class="fine">Looks good</span>';
const missingReport = (title, current, counts) => page(title, `<div class="page-head"><h1>${title}</h1></div>
<p class="note">This build has no report yet. It’s written by <code>tools/admin-report.mjs</code> at the end of every build, so it will be here after the next deploy.</p>`, {current, counts});

// ---------------------------------------------------------------------------- settings

export function settingsPage(settings, {message, error, counts} = {}) {
  const announcement = settings.announcement;
  const open = settings.guestbook.open !== false;
  const value = (text) => escapeHtml(text ?? '');
  const preview = announcement.on && announcement.message
    ? `<p class="preview" aria-label="How it looks">${value(announcement.message)}${announcement.link && announcement.linkText ? ` <u>${value(announcement.linkText)}</u>` : ''}</p>`
    : '';
  return page('Settings', `
<div class="page-head"><h1>Settings</h1>
<p class="sub">Site controls. A change reaches every page within about ${CACHE_SECONDS} seconds, with no rebuild.</p></div>
${notices({message, error})}
<div class="settings">
<section class="panel" aria-labelledby="announcement-title">
<h2 id="announcement-title">Announcement bar</h2>
<p>A short message at the top of every page. It shows in English on every language’s pages. It’s ${announcement.on ? 'showing now' : 'hidden'}.</p>
${preview}
<form method="post" action="/admin/settings/announcement">
<label class="choice"><input type="checkbox" name="on" value="1"${announcement.on ? ' checked' : ''}/> Show the announcement</label>
<label class="field"><span>Message</span><input type="text" name="message" maxlength="${LIMITS.message}" value="${value(announcement.message)}"/><small>Up to ${LIMITS.message} characters.</small></label>
<label class="field"><span>Link address, if any</span><input type="text" name="link" maxlength="${LIMITS.link}" value="${value(announcement.link)}" placeholder="/live/ or https://…"/><small>A path on this site, like /live/, or an https address.</small></label>
<label class="field"><span>Link text</span><input type="text" name="linkText" maxlength="${LIMITS.linkText}" value="${value(announcement.linkText)}" placeholder="Watch live"/></label>
<div class="actions"><button>Save announcement</button></div>
</form>
</section>
<section class="panel" aria-labelledby="verification-title">
<h2 id="verification-title">Search engine verification</h2>
<p>Paste the code each service gives you, or its whole meta tag. They go on the home page, which is where each service checks. Naver and Seznam are also verified by files the site already serves.</p>
<form method="post" action="/admin/settings/verification">
${VERIFICATION.map(({key, meta, label}) => `<label class="field"><span>${label}</span><input type="text" name="${key}" maxlength="400" value="${value(settings.verification?.[key])}" placeholder="${escapeHtml(meta)}"/></label>`).join('')}
<div class="actions"><button>Save verification codes</button></div>
</form>
</section>
<section class="panel" aria-labelledby="ads-title">
<h2 id="ads-title">Ads</h2>
<p>Google AdSense ads, in a marked box after each blog post and changelog entry and after their lists, and nowhere else. They load only for visitors who allow marketing in the cookie banner. Ads are <strong>${settings.ads?.on ? 'on' : 'off'}</strong>.</p>
<form method="post" action="/admin/settings/ads">
<label class="choice"><input type="checkbox" name="on" value="1"${settings.ads?.on ? ' checked' : ''}/> Show ads</label>
<label class="field"><span>Publisher ID</span><input type="text" name="client" maxlength="40" value="${value(settings.ads?.client)}" placeholder="ca-pub-…"/><small>The same ID as in ads.txt.</small></label>
${AD_PLACES.map(({key, label}) => `<label class="field"><span>${label}</span><input type="text" name="${key}" maxlength="2000" value="${value(settings.ads?.[key])}" placeholder="Ad unit number"/><small>In AdSense, create a display ad unit and paste its number (data-ad-slot) or its whole code. Leave empty for no ad here.</small></label>`).join('')}
<div class="actions"><button>Save ads</button></div>
</form>
</section>
<section class="panel" aria-labelledby="guestbook-title">
<h2 id="guestbook-title">Guestbook</h2>
<p>The guestbook is <strong>${open ? 'open' : 'closed'}</strong> to new messages. Closing it replaces the form with a short note and turns new messages away. Approved messages stay up either way.</p>
<form method="post" action="/admin/settings/guestbook">
<input type="hidden" name="open" value="${open ? '0' : '1'}"/>
<div class="actions"><button${open ? ' class="ghost"' : ''}>${open ? 'Close the guestbook' : 'Open the guestbook'}</button></div>
</form>
</section>
</div>`, {current: '/admin/settings', counts});
}

// ---------------------------------------------------------------------------- SEO

const SEARCH_TOOLS = [
  ['Google Search Console', 'https://search.google.com/search-console?resource_id=sc-domain%3Aakasammythepuppy.me'],
  ['Bing Webmaster Tools', 'https://www.bing.com/webmasters/home?siteUrl=https%3A%2F%2Fakasammythepuppy.me%2F'],
  ['PageSpeed Insights', 'https://pagespeed.web.dev/analysis?url=https%3A%2F%2Fakasammythepuppy.me%2F'],
  ['Rich Results Test', 'https://search.google.com/test/rich-results?url=https%3A%2F%2Fakasammythepuppy.me%2F'],
  ['robots.txt', '/robots.txt'],
  ['sitemap.xml', '/sitemap.xml'],
  ['llms.txt', '/llms.txt']
];

const SEO_VIEWS = {
  all: ['All pages', () => true],
  issues: ['Need a look', (item) => item.issues.length > 0],
  sitemap: ['In the sitemap', (item) => item.listed],
  translations: ['Translations', (item) => !item.listed]
};

export function seoPage(report, {show, message, error, counts} = {}) {
  if (!report) return missingReport('SEO', '/admin/seo', counts);
  const view = SEO_VIEWS[show] ? show : 'all';
  const flagged = report.pages.filter((item) => item.issues.length);
  const listed = report.pages.filter((item) => item.listed).length;
  const filters = Object.entries(SEO_VIEWS).map(([key, [label, keep]]) =>
    `<a href="/admin/seo${key === 'all' ? '' : `?show=${key}`}"${key === view ? ' aria-current="page"' : ''}>${label} (${report.pages.filter(keep).length})</a>`).join('');
  const rows = report.pages.filter(SEO_VIEWS[view][1]).map((item) => `<tr>
<td data-label="Page"><a href="${escapeHtml(SITE + item.path)}">${escapeHtml(item.path)}</a></td>
<td data-label="Title"><span class="clip" title="${escapeHtml(item.title ?? '')}">${escapeHtml(item.title ?? '—')}</span><span class="measure">${item.title ? `${item.title.length} characters` : ''}</span></td>
<td data-label="Description"><span class="clip" title="${escapeHtml(item.description ?? '')}">${escapeHtml(item.description ?? '—')}</span><span class="measure">${item.description ? `${item.description.length} characters` : ''}</span></td>
<td data-label="Checks">${flags(item.issues)}</td>
</tr>`).join('');
  return page('SEO', `
<div class="page-head"><h1>SEO</h1>
<p class="sub">Every page as search engines see it, measured from build <code>${escapeHtml(report.build)}</code> on ${when(report.generatedAt)}. Titles over ${report.limits.title} characters and descriptions outside ${report.limits.descriptionMin} to ${report.limits.descriptionMax} are flagged.</p></div>
${notices({message, error})}
<div class="tiles">
${tile('Pages checked', report.pages.length.toLocaleString('en-US'), 'every built page')}
${tile('In the sitemap', listed.toLocaleString('en-US'), 'English pages search engines are given')}
${tile('Translations', (report.pages.length - listed).toLocaleString('en-US'), 'linked from their English pages')}
${tile('Need a look', flagged.length.toLocaleString('en-US'), flagged.length ? 'see the flags below' : 'nothing flagged', flagged.length ? 'attention' : '')}
</div>
<div class="panels">
<section class="panel" aria-labelledby="indexnow-title">
<h2 id="indexnow-title">Tell search engines</h2>
<p>Sends recently changed pages to IndexNow, which Bing, Yandex, Seznam and Naver read. Google doesn’t use it, so check Google in Search Console.</p>
<form method="post" action="/admin/seo/indexnow">
<label class="field"><span>Pages changed in the last</span><select name="days"><option value="1">day</option><option value="7" selected>7 days</option><option value="30">30 days</option></select></label>
<div class="actions"><button>Send to IndexNow</button></div>
</form>
</section>
<section class="panel" aria-labelledby="tools-title">
<h2 id="tools-title">Search tools</h2>
<p class="links">${SEARCH_TOOLS.map(([label, href]) => `<a href="${escapeHtml(href)}">${label}</a>`).join('')}</p>
</section>
<section class="panel" aria-labelledby="rules-title">
<h2 id="rules-title">Site-wide rules</h2>
<ul class="rows">
<li><span>Every page</span><span class="value">One H1, self-canonical, index and follow</span></li>
<li><span>Search title</span><span class="value">${report.limits.title} characters or less</span></li>
<li><span>Description</span><span class="value">${report.limits.descriptionMin} to ${report.limits.descriptionMax} characters</span></li>
</ul>
</section>
</div>
<nav class="filters" aria-label="Show">${filters}</nav>
<div class="table-wrap"><table class="list">
<caption class="sr">Pages and what search engines see</caption>
<thead><tr><th scope="col">Page</th><th scope="col">Title</th><th scope="col">Description</th><th scope="col">Checks</th></tr></thead>
<tbody>${rows || '<tr><td colspan="4">Nothing here.</td></tr>'}</tbody>
</table></div>`, {current: '/admin/seo', counts});
}

// ---------------------------------------------------------------------------- content

function entryRows(list) {
  return list.map((entry) => {
    const searchTitle = entry.searchTitle || entry.title;
    const description = entry.description || entry.summary;
    const status = entry.draft ? 'Draft' : entry.live ? 'Published' : 'Not built';
    return `<tr>
<td data-label="Title">${entry.live ? `<a href="${escapeHtml(SITE + entry.route)}">${escapeHtml(entry.title)}</a>` : escapeHtml(entry.title)}<span class="measure">${escapeHtml(entry.route)}</span></td>
<td data-label="Date"><span class="measure">${escapeHtml(entry.date ?? '')}${entry.updated && entry.updated !== entry.date ? `, updated ${escapeHtml(entry.updated)}` : ''}</span></td>
<td data-label="Status"><span class="tag ${entry.draft ? 'pending' : entry.live ? 'approved' : 'missing'}">${status}</span></td>
<td data-label="In search"><span class="measure">Title ${searchTitle.length} · description ${description.length} characters · ${plural(entry.keywords.length, 'keyword')} · ${plural(entry.words, 'word')}</span>${entry.notes.length ? `<br/>${flags(entry.notes)}` : ''}</td>
<td data-label="Edit"><a href="/admin/content/edit?file=${escapeHtml(entry.file.replace(/^astro\/src\/content\//, ''))}">Edit</a> <span class="measure"><a href="${escapeHtml(`${REPOSITORY}/edit/main/${entry.file}`)}">on GitHub</a></span></td>
</tr>`;
  }).join('');
}

function entryTable(id, title, list) {
  return `<h2 class="section-title" id="${id}">${title} (${list.length})</h2>
<div class="table-wrap"><table class="list" aria-labelledby="${id}">
<thead><tr><th scope="col">Title</th><th scope="col">Date</th><th scope="col">Status</th><th scope="col">In search</th><th scope="col">Edit</th></tr></thead>
<tbody>${entryRows(list) || '<tr><td colspan="5">Nothing yet.</td></tr>'}</tbody>
</table></div>`;
}

export function contentPage(report, {counts, message} = {}) {
  if (!report) return missingReport('Content', '/admin/content', counts);
  const {blog, changelog} = report.content;
  const all = [...blog, ...changelog];
  const drafts = all.filter((entry) => entry.draft).length;
  const notes = all.filter((entry) => entry.notes.length).length;
  return page('Content', `
<div class="page-head"><h1>Content</h1>
<p class="sub">Every blog post and changelog entry, with what search results show for it. Publishing commits the post to GitHub as you, and the site rebuilds in about two minutes.</p>
<div class="actions"><a class="button" href="/admin/content/new?collection=blog">New blog post</a><a class="button ghost" href="/admin/content/new?collection=changelog">New changelog entry</a><a class="button ghost" href="/admin/content/import">Import from a feed</a></div></div>
${notices({message})}
<div class="tiles">
${tile('Blog posts', blog.length.toLocaleString('en-US'), `${plural(blog.filter((entry) => entry.live).length, 'published post')}`)}
${tile('Changelog', changelog.length.toLocaleString('en-US'), 'entries, newest first')}
${tile('Drafts', drafts.toLocaleString('en-US'), drafts ? 'not on the site yet' : 'nothing waiting')}
${tile('Need a look', notes.toLocaleString('en-US'), notes ? 'long search titles or descriptions' : 'nothing flagged', notes ? 'attention' : '')}
</div>
${entryTable('blog-title', 'Blog posts', blog)}
${entryTable('changelog-title', 'Changelog', changelog)}`, {current: '/admin/content', counts});
}
