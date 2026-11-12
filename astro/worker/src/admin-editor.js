// The admin panel's post editor: write or edit a blog post or changelog entry and publish it as a
// commit, made as Sammy through the mello-zone-cms GitHub App. Plain HTML and forms, no scripts.

import { SITE, escapeHtml, page } from './admin-ui.js';
import { COLLECTIONS, LIMITS } from './entries.js';
import { INSTALL_URL } from './github-content.js';

const value = (text) => escapeHtml(text ?? '');

function field(name, label, {errors, hint, input}) {
  const error = errors?.[name];
  const describedBy = [hint ? `${name}-hint` : '', error ? `${name}-error` : ''].filter(Boolean).join(' ');
  const control = input.replace(/^<(input|textarea|select)/, `<$1 id="${name}" name="${name}"${describedBy ? ` aria-describedby="${describedBy}"` : ''}${error ? ' aria-invalid="true"' : ''}`);
  return `<div class="field${error ? ' has-error' : ''}"><label for="${name}">${label}</label>${control}${hint ? `<small id="${name}-hint">${hint}</small>` : ''}${error ? `<small class="field-error" id="${name}-error">${escapeHtml(error)}</small>` : ''}</div>`;
}

/**
 * The editor. `entry` holds the form's values; `file` and `sha` identify what's being edited (none
 * for a new entry). Without a GitHub token in the session, it explains how to get one instead.
 */
export function editorPage({collection, file = '', sha = '', entry, errors = null, error = null, canPublish = true, live = null, counts, signedInWith = null} = {}) {
  const kind = COLLECTIONS[collection];
  const isNew = !file;
  const heading = isNew ? `New ${kind.toLowerCase()}` : `Edit “${entry.title || 'Untitled'}”`;
  const problems = errors ? Object.values(errors) : [];
  const summary = problems.length
    ? `<div class="error" role="alert"><p><strong>Nothing was published.</strong> ${problems.length === 1 ? 'One thing needs fixing' : `${problems.length} things need fixing`}:</p><ul>${problems.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>`
    : '';
  const blocked = canPublish
    ? ''
    : signedInWith
      ? `<p class="error" role="alert">You signed in with ${escapeHtml(signedInWith)}. Posts are read and published through GitHub, so sign out and sign in with GitHub to publish.</p>`
      : `<p class="error" role="alert">This session can’t publish yet. Sign out and sign in again, so the panel gets a fresh key from GitHub. If it still can’t, <a href="${INSTALL_URL}">install the mello-zone-cms app</a> on the site’s repository.</p>`;
  return page(heading, `
<div class="page-head"><p class="eyebrow">${kind}</p><h1>${escapeHtml(heading)}</h1>
<p class="sub">Publishing commits this file to GitHub as you, and the site rebuilds in about two minutes. <a href="/admin/content">Back to Content</a></p></div>
${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}${blocked}${summary}
<form class="editor" method="post" action="/admin/content/save">
<input type="hidden" name="collection" value="${value(collection)}"/>
<input type="hidden" name="file" value="${value(file)}"/>
<input type="hidden" name="sha" value="${value(sha)}"/>
<div class="editor-grid">
<div class="editor-main panel">
${field('title', 'Title', {errors, input: `<input type="text" maxlength="${LIMITS.title}" value="${value(entry.title)}" required/>`})}
${field('summary', 'Summary', {errors, hint: 'One or two sentences, shown under the title and in lists.', input: `<textarea rows="3" maxlength="${LIMITS.summary}" required>${value(entry.summary)}</textarea>`})}
${field('body', 'Post', {errors, hint: 'Markdown. Use ## for headings, because the title is the page’s only main heading.', input: `<textarea class="body" rows="24" required>${value(entry.body)}</textarea>`})}
</div>
<div class="editor-side">
<section class="panel" aria-labelledby="publish-title">
<h2 id="publish-title">Publish</h2>
<label class="choice"><input type="checkbox" name="draft" value="1"${entry.draft ? ' checked' : ''}/> Keep as a draft, off the site</label>
<div class="actions"><button${canPublish ? '' : ' disabled'}>${entry.draft ? 'Save draft' : isNew ? 'Publish' : 'Publish changes'}</button></div>
${live ? `<p class="more"><a href="${escapeHtml(SITE + live)}">View the live page</a></p>` : ''}
</section>
${entry.source ? `<section class="panel" aria-labelledby="source-title">
<h2 id="source-title">Imported from</h2>
<p><a href="${value(entry.source)}">${escapeHtml(entry.source)}</a></p>
<input type="hidden" name="source" value="${value(entry.source)}"/>
<label class="choice${errors?.permission ? ' has-error' : ''}"><input type="checkbox" name="permission" value="1"${entry.permission ? ' checked' : ''}${errors?.permission ? ' aria-invalid="true"' : ''}/> I wrote this, or have permission to republish it in full</label>
${errors?.permission ? `<small class="field-error">${escapeHtml(errors.permission)}</small>` : ''}
</section>` : ''}
<section class="panel" aria-labelledby="search-title">
<h2 id="search-title">In search results</h2>
${field('searchTitle', 'Search title', {errors, hint: `Optional. Up to ${LIMITS.searchTitle} characters, used instead of the title in search results.`, input: `<input type="text" maxlength="${LIMITS.searchTitle}" value="${value(entry.searchTitle)}"/>`})}
${field('description', 'Description', {errors, hint: `Optional. Up to ${LIMITS.description} characters, used instead of the summary.`, input: `<textarea rows="3" maxlength="${LIMITS.description}">${value(entry.description)}</textarea>`})}
${field('keywords', 'Keywords', {errors, hint: '3 to 12, one per line.', input: `<textarea rows="5">${value(entry.keywords)}</textarea>`})}
</section>
<section class="panel" aria-labelledby="details-title">
<h2 id="details-title">Details</h2>
${field('date', 'Published', {errors, input: `<input type="date" value="${value(entry.date)}" required/>`})}
${field('updated', 'Updated', {errors, hint: 'Optional. Set it when you change a published post.', input: `<input type="date" value="${value(entry.updated)}"/>`})}
${isNew
    ? field('slug', 'Address', {errors, hint: `Optional. Made from the title if empty: /${collection}/your-title/.`, input: `<input type="text" maxlength="${LIMITS.slug}" value="${value(entry.slug)}" placeholder="back-to-streaming"/>`})
    : `<input type="hidden" name="slug" value="${value(entry.slug)}"/><p class="measure">Address: /${escapeHtml(collection)}/${escapeHtml(entry.slug || file.replace(/^[a-z]+\/\d{4}-\d{2}-\d{2}-|\.md$/g, ''))}/</p>`}
</section>
</div>
</div>
</form>`, {current: '/admin/content', counts});
}
