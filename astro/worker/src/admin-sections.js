// The admin panel's Content page, until it moves to the console (../admin, Phase 2c). Plain HTML and
// forms, like every page this Worker still serves. It reads dist/admin/report.json, which
// tools/admin-report.mjs writes at the end of each build. Settings and SEO moved to the console.

import { REPOSITORY, SITE, escapeHtml, page, when } from './admin-ui.js';

const notices = ({message, error}) => `${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}${message ? `<p class="note" role="status">${escapeHtml(message)}</p>` : ''}`;
const plural = (count, one, many = `${one}s`) => `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
const tile = (label, value, note, tone = '') => `<div class="tile${tone ? ` ${tone}` : ''}"><span class="tile-label">${label}</span><strong>${escapeHtml(value)}</strong><span class="tile-note">${note}</span></div>`;
const flags = (list) => list.length
  ? list.map((item) => `<span class="flag">${escapeHtml(item)}</span>`).join('')
  : '<span class="fine">Looks good</span>';
const missingReport = (title, current, counts) => page(title, `<div class="page-head"><h1>${title}</h1></div>
<p class="note">This build has no report yet. It’s written by <code>tools/admin-report.mjs</code> at the end of every build, so it will be here after the next deploy.</p>`, {current, counts});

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
