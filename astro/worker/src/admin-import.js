// The admin panel's blog import: read a feed, pick a post, and open it in the editor as a new post.
// Nothing is published here. Plain HTML and forms, like every admin page.

import { escapeHtml, page, when } from './admin-ui.js';

const value = (text) => escapeHtml(text ?? '');
const hostOf = (link) => { try { return new URL(link).hostname.replace(/^www\./, ''); } catch { return ''; } };

export function importPage({feeds = [], feed = null, address = '', error = null, message = null, counts} = {}) {
  const saved = feeds.length
    ? `<ul class="rows">${feeds.map((item) => `<li><span>${escapeHtml(item.title || hostOf(item.url))}<span class="measure">${escapeHtml(item.url)}</span></span>
<span class="actions"><form method="post" action="/admin/content/import"><input type="hidden" name="url" value="${value(item.url)}"/><button class="ghost">Check</button></form>
<form method="post" action="/admin/content/import/forget"><input type="hidden" name="url" value="${value(item.url)}"/><button class="ghost">Forget</button></form></span></li>`).join('')}</ul>`
    : '<p class="measure">No saved feeds yet. Tick “Remember this feed” to keep one here.</p>';

  const items = feed
    ? `<h2 class="section-title" id="items-title">${escapeHtml(feed.title || hostOf(feed.url))}: ${feed.items.length} ${feed.items.length === 1 ? 'post' : 'posts'} (${escapeHtml(feed.format)})</h2>
<div class="table-wrap"><table class="list" aria-labelledby="items-title">
<thead><tr><th scope="col">Post</th><th scope="col">Published</th><th scope="col">Topics</th><th scope="col">Import</th></tr></thead>
<tbody>${feed.items.map((item, index) => `<tr>
<td data-label="Post">${item.link ? `<a href="${value(item.link)}">${escapeHtml(item.title || 'Untitled')}</a>` : escapeHtml(item.title || 'Untitled')}<span class="measure">${escapeHtml(item.summary.slice(0, 160))}${item.summary.length > 160 ? '…' : ''}</span></td>
<td data-label="Published"><span class="measure">${item.date ? when(item.date) : 'No date'}</span></td>
<td data-label="Topics"><span class="measure">${escapeHtml(item.categories.join(', ') || 'None')}</span></td>
<td data-label="Import"><form method="post" action="/admin/content/import/item"><input type="hidden" name="url" value="${value(feed.url)}"/><input type="hidden" name="index" value="${index}"/><input type="hidden" name="link" value="${value(item.link)}"/><button class="ghost">Open in editor</button></form></td>
</tr>`).join('') || '<tr><td colspan="4">This feed has no posts.</td></tr>'}</tbody>
</table></div>`
    : '';

  return page('Import posts', `
<div class="page-head"><p class="eyebrow">Content</p><h1>Import posts</h1>
<p class="sub">Read an RSS, Atom or JSON feed and copy a post into the editor as a new blog post. You check it and publish it from there, and it keeps a line saying where it was first published. <a href="/admin/content">Back to Content</a></p></div>
${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}${message ? `<p class="note" role="status">${escapeHtml(message)}</p>` : ''}
<div class="panels">
<section class="panel" aria-labelledby="feed-title">
<h2 id="feed-title">Read a feed</h2>
<form method="post" action="/admin/content/import">
<label class="field"><span>Feed address</span><input type="url" name="url" required value="${value(address)}" placeholder="https://example.com/feed.xml"/></label>
<label class="choice"><input type="checkbox" name="remember" value="1"/> Remember this feed</label>
<div class="actions"><button>Read feed</button></div>
</form>
</section>
<section class="panel" aria-labelledby="saved-title">
<h2 id="saved-title">Saved feeds</h2>
${saved}
</section>
<section class="panel" aria-labelledby="rules-title">
<h2 id="rules-title">Before you import</h2>
<ul class="rows">
<li><span>Only republish posts you wrote, or have permission to copy in full.</span></li>
<li><span>A full copy is a second page with the same words, so search engines usually pick one. Add something new, or take the original down, if you want this one to be the one they show.</span></li>
</ul>
</section>
</div>
${items}`, {current: '/admin/content', counts});
}

/** The editor's starting values for an imported post. */
export function importedEntry(item, {today, markdown}) {
  const day = item.date ? new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York'}).format(new Date(item.date)) : today;
  const long = item.date ? new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric'}).format(new Date(item.date)) : '';
  const host = hostOf(item.link);
  const credit = item.link ? `\n\n---\n\n*Originally published${host ? ` at [${host}](${item.link})` : ''}${long ? ` on ${long}` : ''}.*\n` : '';
  const summary = item.summary.length > 300 ? `${item.summary.slice(0, 297).replace(/\s+\S*$/, '')}…` : item.summary;
  return {
    title: item.title,
    searchTitle: '',
    summary,
    description: '',
    date: day,
    updated: '',
    slug: '',
    draft: false,
    keywords: item.categories.join('\n'),
    body: `${markdown.trim()}${credit}`,
    source: item.link
  };
}
