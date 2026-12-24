// The content workflow (worker/src/content-workflow.js), signed draft previews
// (worker/src/draft-preview.js), the menu builder's rules (worker/src/site-menu.js) and the Web
// Analytics reader (worker/src/web-analytics.js). D1 is node:sqlite with the real migrations, so the
// SQL itself is tested, and the preview route is requested through the Worker itself.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker/src/worker.js';
import { isConsolePath } from '../worker/src/admin-console.js';
import { KEY_GROUPS } from '../worker/src/admin-keys.js';
import {
  BULK_MAX, canMove, checkTag, createTag, deleteTag, deleteView, entryPath, forgetFile, listTags, listViews, mergeTags, planBulk,
  recategorizeText, rescheduleText, reviewHistory, reviewOf, reviewStates, saveView, setFileTags, setReviewState, setTag, tagsByFile,
  updateTag, workflowState
} from '../worker/src/content-workflow.js';
import { PREVIEW_PATH, createPreview, draftPreviewRequest, renderMarkdown, safeHref, signPreview, verifyPreview } from '../worker/src/draft-preview.js';
import { CANONICAL_ROUTES, MENU_FILE, checkMenu, committedMenu, linkProblem, menuFromForm, readMenuDraft, saveMenuDraft, serializeMenu, markMenuPublished } from '../worker/src/site-menu.js';
import { QUERY, shapeReport, webAnalyticsReport } from '../worker/src/web-analytics.js';
import { frontmatter } from '../worker/src/entries.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const baseline = await read('../migrations/0001_creator_site_baseline.sql');
const migration = await read('../migrations/0014_content_workflow_taxonomy.sql');
const snapshot = await read('./site-db.sql');

/** D1's prepare/bind/all/first/run over node:sqlite. */
function d1({withMigration = true} = {}) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(baseline);
  if (withMigration) sql.exec(migration);
  return {
    sql,
    prepare(query) {
      const statement = sql.prepare(query);
      let args = [];
      const api = {
        bind: (...values) => { args = values; return api; },
        all: async () => ({results: statement.all(...args)}),
        first: async () => statement.get(...args) ?? null,
        run: async () => ({meta: {changes: Number(statement.run(...args).changes)}})
      };
      return api;
    }
  };
}

const KEY = 'k'.repeat(48);
const FILE = 'blog/2026-12-24-a-draft.md';
const DRAFT = `---\ntitle: "A draft"\nsummary: "Short summary."\ndate: 2026-12-24\nslug: a-draft\ndraft: true\ncategory: "creator-updates"\nkeywords:\n  - "one"\n  - "two"\n  - "three"\nimage: "/assets/images/x.webp"\n---\n\n## Hello\n\n<script>alert(1)</script>\n`;

test('migration 0014 applies twice, only adds tables, and is mirrored in site-db.sql', () => {
  const db = d1();
  db.sql.exec(migration);
  for (const table of ['content_review', 'content_review_events', 'content_views', 'taxonomy_tags', 'content_tags', 'draft_previews', 'site_menu_drafts']) {
    assert.ok(db.sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table), table);
    assert.match(snapshot, new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(`), `${table} in site-db.sql`);
  }
  assert.doesNotMatch(migration, /\b(DROP|ALTER|DELETE|UPDATE)\b/i);
});

test('review states move draft → in review → approved, with who, when and history', async () => {
  const db = d1();
  assert.equal(canMove('draft', 'approved'), false);
  assert.match((await setReviewState(db, {file: FILE, state: 'approved', actor: 'sammy'})).error, /straight/);
  assert.deepEqual(await setReviewState(db, {file: FILE, state: 'in_review', actor: 'sammy', note: 'Please\nread', now: new Date('2026-12-24T10:00:00Z')}), {from: 'draft', to: 'in_review'});
  assert.deepEqual(await setReviewState(db, {file: FILE, state: 'approved', actor: 'editor', now: new Date('2026-12-24T11:00:00Z')}), {from: 'in_review', to: 'approved'});
  assert.match((await setReviewState(db, {file: FILE, state: 'approved', actor: 'x'})).error, /already/);
  assert.match((await setReviewState(db, {file: '../etc/passwd', state: 'draft', actor: 'x'})).error, /isn’t a post/);
  const review = await reviewOf(db, FILE);
  assert.equal(review.state, 'approved');
  assert.equal(review.changed_by, 'editor');
  assert.equal(review.changed_at, '2026-12-24T11:00:00.000Z');
  const history = await reviewHistory(db, FILE);
  assert.deepEqual(history.map((event) => [event.from_state, event.to_state, event.actor]), [['in_review', 'approved', 'editor'], [null, 'in_review', 'sammy']]);
  assert.equal(history[1].note, 'Please read');
  const {byFile} = await reviewStates(db);
  assert.equal(byFile.get(FILE).state, 'approved');
  assert.equal(workflowState({draft: true}, byFile.get(FILE)), 'approved');
  assert.equal(workflowState({draft: true, publishAt: '2027-01-01T09:00:00-05:00'}, byFile.get(FILE)), 'scheduled');
  assert.equal(workflowState({draft: false, live: true}, byFile.get(FILE)), 'published');
  await forgetFile(db, FILE);
  assert.equal(await reviewOf(db, FILE), null);
});

test('without migration 0014 the workflow reads as missing instead of failing', async () => {
  const db = d1({withMigration: false});
  assert.equal((await reviewStates(db)).missing, true);
  assert.equal((await listTags(db)).missing, true);
  assert.equal((await listViews(db, 'sammy')).missing, true);
  assert.equal((await readMenuDraft(db)).missing, true);
  assert.equal(await reviewOf(db, FILE), null);
  assert.equal((await tagsByFile(db)).size, 0);
});

test('saved views belong to one person, are replaced by name, and keep only a clean query', async () => {
  const db = d1();
  assert.deepEqual(await saveView(db, 'sammy', {name: '  Waiting  review ', query: '?status=in_review'}), {name: 'Waiting review', query: '?status=in_review'});
  await saveView(db, 'sammy', {name: 'waiting review', query: '?status=approved'});
  assert.match((await saveView(db, 'sammy', {name: 'Bad', query: '?q=<script>'})).error, /can’t be saved/);
  assert.match((await saveView(db, 'sammy', {name: 'Empty', query: ''})).error, /filters first/);
  assert.match((await saveView(db, 'sammy', {name: '', query: '?status=draft'})).error, /name/);
  const {views} = await listViews(db, 'sammy');
  assert.equal(views.length, 2, 'names differ by case are two views in SQLite; the console shows both');
  assert.equal((await listViews(db, 'someone-else')).views.length, 0);
  assert.match((await deleteView(db, 'someone-else', views[0].id)).error, /no longer exists/);
  assert.equal((await deleteView(db, 'sammy', views[0].id)).name, views[0].name);
});

test('tags: create, rename carrying entries, assign, merge and delete', async () => {
  const db = d1();
  assert.equal(checkTag({label: ''}).field, 'label');
  assert.equal(checkTag({label: 'X', slug: 'Bad Slug'}).field, 'slug');
  const first = checkTag({label: 'VRChat Worlds', description: 'Worlds I built.'});
  assert.deepEqual(first.value, {slug: 'vrchat-worlds', label: 'VRChat Worlds', description: 'Worlds I built.'});
  await createTag(db, first.value);
  await createTag(db, checkTag({label: 'Worlds'}).value);
  assert.equal(checkTag({label: 'vrchat worlds'}, {existing: (await listTags(db)).tags}).field, 'label');
  assert.deepEqual(await setFileTags(db, FILE, ['vrchat-worlds', 'unknown'], {actor: 'sammy'}), {added: ['vrchat-worlds'], removed: []});
  assert.equal((await setTag(db, [FILE, 'changelog/2026-12-01-x.md'], 'worlds', {add: true, actor: 'sammy'})).changed, 2);
  await updateTag(db, 'vrchat-worlds', {slug: 'vr-worlds', label: 'VR Worlds', description: ''});
  assert.deepEqual((await tagsByFile(db)).get(FILE).sort(), ['vr-worlds', 'worlds']);
  assert.deepEqual(await mergeTags(db, 'vr-worlds', 'worlds'), {moved: 1});
  assert.deepEqual((await tagsByFile(db)).get(FILE), ['worlds']);
  assert.deepEqual((await listTags(db)).tags.map((tag) => [tag.slug, tag.uses]), [['worlds', 2]]);
  assert.match((await mergeTags(db, 'worlds', 'worlds')).error, /different/);
  assert.deepEqual(await deleteTag(db, 'worlds'), {label: 'Worlds', removedFrom: 2});
  assert.equal((await tagsByFile(db)).size, 0);
});

test('bulk plans apply only where the action fits, and say why the rest are left alone', () => {
  const entries = new Map([
    ['blog/2026-12-01-draft.md', {title: 'Draft', draft: true}],
    ['blog/2026-12-02-approved.md', {title: 'Approved', draft: true}],
    ['blog/2026-12-03-scheduled.md', {title: 'Scheduled', draft: true, publishAt: '2027-01-01T09:00:00-05:00'}],
    ['blog/2026-12-04-live.md', {title: 'Live', draft: false, live: true}]
  ]);
  const reviews = new Map([['blog/2026-12-02-approved.md', {state: 'approved'}]]);
  const files = [...entries.keys(), 'blog/2026-12-05-missing.md'];
  const schedule = planBulk('schedule', files, {entries, reviews});
  assert.deepEqual(schedule.apply.map((item) => item.file), ['blog/2026-12-02-approved.md']);
  assert.equal(schedule.skipped.length, 4);
  assert.deepEqual(planBulk('unschedule', files, {entries, reviews}).apply.map((item) => item.title), ['Scheduled']);
  assert.deepEqual(planBulk('delete-drafts', files, {entries, reviews}).apply.map((item) => item.title), ['Draft', 'Approved']);
  assert.deepEqual(planBulk('review', files, {entries, reviews, state: 'in_review'}).apply.map((item) => item.title), ['Draft', 'Approved']);
  assert.equal(planBulk('tag-add', files, {entries, reviews, tag: 'x'}).apply.length, 4);
  const many = Array.from({length: BULK_MAX + 3}, (_, index) => `blog/2026-12-01-p${index}.md`);
  const capped = planBulk('tag-add', many, {entries: new Map(many.map((file) => [file, {title: file, draft: true}])), tag: 'x'});
  assert.equal(capped.apply.length, BULK_MAX);
  assert.match(capped.skipped.at(-1).reason, /first 25/);
  assert.equal(entryPath('astro/src/content/blog/2026-12-01-draft.md'), 'blog/2026-12-01-draft.md');
  assert.equal(entryPath('astro/src/data/taxonomy.json'), null);
});

test('scheduling rewrites only the schedule, and keeps frontmatter the editor does not edit', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const scheduled = rescheduleText(DRAFT, {publishAt: '2027-01-02T09:30', collection: 'blog', now});
  assert.ok(scheduled.text, scheduled.error);
  const data = frontmatter(scheduled.text).data;
  assert.equal(data.publishAt, '2027-01-02T09:30:00-05:00');
  assert.equal(data.draft, true);
  assert.equal(data.date, '2027-01-02');
  assert.equal(data.image, '/assets/images/x.webp');
  assert.equal(data.category, 'creator-updates');
  assert.match(scheduled.text, /<script>alert\(1\)<\/script>/, 'the body is kept as written');
  const unscheduled = rescheduleText(scheduled.text, {publishAt: null, collection: 'blog', now});
  assert.equal(frontmatter(unscheduled.text).data.publishAt, undefined);
  assert.equal(frontmatter(unscheduled.text).data.draft, true);
  assert.match(rescheduleText(DRAFT, {publishAt: '2020-01-01T09:00', collection: 'blog', now}).error, /future/);
  assert.match(rescheduleText(DRAFT.replace('draft: true\n', ''), {publishAt: null, collection: 'blog', now}).error, /on the site/);
});

test('a category merge changes only the category line', () => {
  const moved = recategorizeText(DRAFT, 'creator-updates', 'creative-work');
  assert.equal(frontmatter(moved.text).data.category, 'creative-work');
  assert.equal(moved.text.replace('"creative-work"', '"creator-updates"'), DRAFT);
  assert.deepEqual(recategorizeText(DRAFT, 'other', 'creative-work'), {skip: true});
});

test('a preview token is valid only with its own signature, before it expires', async () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const exp = Math.floor(now / 1000) + 3600;
  const token = await signPreview(KEY, 'a'.repeat(32), exp);
  assert.deepEqual(await verifyPreview(KEY, token, now), {id: 'a'.repeat(32), exp});
  assert.equal((await verifyPreview(KEY, token, (exp + 1) * 1000)).error, 'expired');
  assert.equal((await verifyPreview('x'.repeat(48), token, now)).error, 'signature');
  const [id, , signature] = token.split('.');
  assert.equal((await verifyPreview(KEY, `${id}.${exp + 3600}.${signature}`, now)).error, 'signature', 'a longer expiry needs a new signature');
  assert.equal((await verifyPreview(KEY, `${'b'.repeat(32)}.${exp}.${signature}`, now)).error, 'signature');
  assert.equal((await verifyPreview(KEY, 'nonsense', now)).error, 'malformed');
});

test('the Worker serves a preview noindex, private and uncached, and refuses everything else the same way', async () => {
  const db = d1();
  const env = {SITE_DB: db, DRAFT_PREVIEW_KEY: KEY};
  const now = Date.now();
  assert.equal((await createPreview({SITE_DB: db}, {file: FILE, collection: 'blog', entry: {title: 'T', summary: '', body: ''}, actor: 'sammy', hours: 1})).error, 'no_key');
  const made = await createPreview(env, {file: FILE, collection: 'blog', entry: {title: 'A <b>draft</b>', summary: 'Sum', body: '## Hi\n\n<script>alert(1)</script>\n\n[bad](javascript:alert(1)) [good](/about/)'}, actor: 'sammy', hours: 24, now});
  assert.match(made.path, /^\/preview\/draft\/[0-9a-f]{32}\.\d{10}\.[A-Za-z0-9_-]{43}$/);
  const row = db.sql.prepare('SELECT * FROM draft_previews').get();
  assert.equal(row.created_by, 'sammy');
  assert.ok(!Object.values(row).some((value) => String(value).includes(made.path.split('.').at(-1))), 'the signature is never stored');

  const checkHeaders = (response) => {
    assert.match(response.headers.get('x-robots-tag'), /noindex/);
    assert.match(response.headers.get('cache-control'), /private, no-store/);
    assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
    assert.doesNotMatch(response.headers.get('content-security-policy'), /script-src/);
  };
  const served = await worker.fetch(new Request(`https://akasammythepuppy.me${made.path}`), env);
  assert.equal(served.status, 200);
  checkHeaders(served);
  const html = await served.text();
  assert.match(html, /<meta name="robots" content="noindex, nofollow, noarchive">/);
  assert.match(html, /<h1>A &lt;b&gt;draft&lt;\/b&gt;<\/h1>/);
  assert.equal((html.match(/<h1>/g) ?? []).length, 1);
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /<a href="\/about\/" rel="noopener nofollow">good<\/a>/);

  const head = await worker.fetch(new Request(`https://akasammythepuppy.me${made.path}`, {method: 'HEAD'}), env);
  assert.equal(head.status, 200);
  checkHeaders(head);

  // The signature's first character carries six full bits (its last carries two unused ones).
  const tampered = made.path.replace(/\.([A-Za-z0-9_-])([A-Za-z0-9_-]{42})$/, (_, first, rest) => `.${first === 'A' ? 'B' : 'A'}${rest}`);
  assert.notEqual(tampered, made.path);
  for (const [path, status, environment] of [
    [tampered, 404, env],
    [`${PREVIEW_PATH}nothing`, 404, env],
    [made.path, 503, {SITE_DB: db}],
    [made.path, 503, {SITE_DB: db, DRAFT_PREVIEW_KEY: 'short'}]
  ]) {
    const response = await worker.fetch(new Request(`https://akasammythepuppy.me${path}`), environment);
    assert.equal(response.status, status, path);
    checkHeaders(response);
  }
  const post = await draftPreviewRequest(new Request(`https://akasammythepuppy.me${made.path}`, {method: 'POST'}), env);
  assert.equal(post.status, 405);
  checkHeaders(post);

  db.sql.prepare('UPDATE draft_previews SET revoked_at = ?').run(new Date().toISOString());
  const revoked = await worker.fetch(new Request(`https://akasammythepuppy.me${made.path}`), env);
  assert.equal(revoked.status, 410);
  checkHeaders(revoked);
  const expired = await draftPreviewRequest(new Request(`https://akasammythepuppy.me${made.path}`), env, now + 25 * 3600_000);
  assert.equal(expired.status, 410);
  checkHeaders(expired);
});

test('the preview renderer escapes everything and keeps only safe links', () => {
  const html = renderMarkdown('# Top\n\n<img src=x onerror=alert(1)>\n\n- **one** and `<b>`\n- [x](https://example.com/a_b)\n\n```\n<script>\n```\n\n![alt](javascript:alert(1))');
  assert.match(html, /<h2>Top<\/h2>/, 'a stray main heading is shown one level down');
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /<li><strong>one<\/strong> and <code>&lt;b&gt;<\/code><\/li>/);
  assert.match(html, /<a href="https:\/\/example.com\/a_b" rel="noopener nofollow">x<\/a>/);
  assert.match(html, /<pre><code>&lt;script&gt;<\/code><\/pre>/);
  assert.doesNotMatch(html, /javascript:|<img/);
  assert.equal(safeHref('//evil.example/'), null);
  assert.equal(safeHref('data:text/html,x'), null);
});

test('the committed menu passes its own checks and renders to the same file', async () => {
  const menu = committedMenu();
  assert.deepEqual(checkMenu(menu).menu, menu);
  assert.equal(serializeMenu(menu), await read('../src/data/site-menu.json'));
  assert.equal(MENU_FILE, 'astro/src/data/site-menu.json');
});

test('a menu that drops a canonical page, or links to a page the site lacks, is refused', () => {
  const menu = committedMenu();
  const without = (path) => ({...menu, primary: menu.primary.filter((item) => item.href !== path), footer: menu.footer.map((group) => group.filter((item) => item.href !== path))});
  for (const path of CANONICAL_ROUTES) assert.match(checkMenu(without(path)).errors.join(' '), new RegExp(path.replace(/\//g, '\\/')), path);
  assert.equal(checkMenu(without('/projects/')).menu ? 'ok' : 'refused', 'ok', 'a page outside rule 4 may leave the menu');
  assert.match(checkMenu({...menu, legal: menu.legal.filter((item) => item.href !== '/privacy/')}).errors.join(' '), /\/privacy\/ must stay/);
  assert.match(linkProblem('/no-such-page/'), /isn’t a page this site serves/);
  assert.match(linkProblem('/about'), /with the slashes/);
  assert.match(linkProblem('http://example.com/'), /https/);
  assert.match(linkProblem('javascript:alert(1)'), /https/);
  assert.match(linkProblem('https://akasammythepuppy.me/about/'), /as a path/);
  assert.equal(linkProblem('https://mellozone.site/'), null);
  assert.equal(linkProblem('/status/'), null);
  const bad = {...menu, primary: [...menu.primary, {href: '/about/', label: 'About again'}, {href: '/now/', label: '<b>x</b>'}], split: 99};
  const errors = checkMenu(bad).errors.join(' ');
  assert.match(errors, /listed twice/);
  assert.match(errors, /leave </);
  assert.match(errors, /split/);
});

test('the builder form reorders, removes and moves links between footer columns', () => {
  const form = new URLSearchParams({
    'primary.count': '3', split: '1',
    'primary.0.href': '/about/', 'primary.0.label': 'About', 'primary.0.order': '2',
    'primary.1.href': '/work/', 'primary.1.label': 'Work', 'primary.1.order': '1',
    'primary.2.href': '/live/', 'primary.2.label': 'Live', 'primary.2.order': '3', 'primary.2.remove': '1',
    'footer.count': '3',
    'footer.0.href': '/', 'footer.0.label': 'Home', 'footer.0.order': '1', 'footer.0.column': '2',
    'footer.1.href': '/blog/', 'footer.1.label': 'Blog', 'footer.1.order': '2', 'footer.1.column': '1',
    'footer.2.href': '', 'footer.2.label': '', 'footer.2.order': '3', 'footer.2.column': '1',
    'legal.count': '1', 'legal.0.href': '/privacy/', 'legal.0.label': 'Privacy', 'legal.0.order': '1'
  });
  assert.deepEqual(menuFromForm(form), {
    primary: [{href: '/work/', label: 'Work'}, {href: '/about/', label: 'About'}],
    split: 1,
    footer: [[{href: '/blog/', label: 'Blog'}], [{href: '/', label: 'Home'}]],
    legal: [{href: '/privacy/', label: 'Privacy'}]
  });
});

test('the menu working copy is kept in D1 and marked when published', async () => {
  const db = d1();
  assert.deepEqual(await readMenuDraft(db), {missing: false, draft: null});
  await saveMenuDraft(db, committedMenu(), 'sammy', new Date('2026-12-24T10:00:00Z'));
  await markMenuPublished(db, 'c'.repeat(40), new Date('2026-12-24T10:05:00Z'));
  const {draft} = await readMenuDraft(db);
  assert.deepEqual(draft.menu, committedMenu());
  assert.equal(draft.updated_by, 'sammy');
  assert.equal(draft.published_commit, 'c'.repeat(40));
});

test('Web Analytics says which keys are missing, and never invents figures', async () => {
  let called = false;
  const fetcher = async () => { called = true; return Response.json({}); };
  const missing = await webAnalyticsReport({ADMIN_GRANTS: {get: async () => null}}, {fetcher});
  assert.deepEqual(missing, {configured: false, missing: ['CF_ACCOUNT_ID', 'CF_ANALYTICS_TOKEN', 'CF_WEB_ANALYTICS_SITE_TAG']});
  assert.equal(called, false);
  const env = {CF_ACCOUNT_ID: 'a'.repeat(32), CF_ANALYTICS_TOKEN: 'secret-token-value-1234567890abcdef', CF_WEB_ANALYTICS_SITE_TAG: 'b'.repeat(32)};
  let sent = null;
  const ok = await webAnalyticsReport(env, {days: 30, now: Date.parse('2026-12-24T00:00:00Z'), fetcher: async (url, init) => {
    sent = {url, init, body: JSON.parse(init.body)};
    return Response.json({data: {viewer: {accounts: [{
      total: [{count: 120, sum: {visits: 40}}],
      days: [{count: 60, sum: {visits: 20}, dimensions: {date: '2026-12-23'}}],
      paths: [{count: 50, dimensions: {requestPath: '/'}}],
      referrers: [{count: 5, dimensions: {refererHost: ''}}],
      countries: [{count: 9, dimensions: {countryName: 'US'}}]
    }]}}});
  }});
  assert.equal(sent.url, 'https://api.cloudflare.com/client/v4/graphql');
  assert.equal(sent.init.headers.authorization, `Bearer ${env.CF_ANALYTICS_TOKEN}`);
  assert.equal(sent.body.query, QUERY);
  assert.equal(sent.body.variables.filter.AND[1].siteTag, 'b'.repeat(32));
  assert.equal(sent.body.variables.filter.AND[0].datetime_geq, '2026-11-24T00:00:00.000Z');
  assert.equal(ok.report.pageViews, 120);
  assert.equal(ok.report.visits, 40);
  assert.deepEqual(ok.report.referrers, [{name: '(direct or none)', pageViews: 5}]);
  const refused = await webAnalyticsReport(env, {fetcher: async () => Response.json({errors: [{message: `not authorized for ${env.CF_ANALYTICS_TOKEN}`}]}, {status: 403})});
  assert.doesNotMatch(refused.error, /secret-token/);
  assert.match(refused.error, /Account Analytics: Read/);
  assert.equal(shapeReport({viewer: {accounts: []}}, 7), null);
});

test('the new console pages are forwarded, and their keys are on the Keys page', () => {
  for (const path of ['/admin/menu', '/admin/analytics', '/admin/content/tags', '/admin/content/bulk', '/admin/content/preview', '/admin/content/review', '/admin/content/views']) assert.ok(isConsolePath(path), path);
  assert.equal(isConsolePath('/preview/draft/x'), false);
  const names = KEY_GROUPS.flatMap((group) => group.fields.map((field) => field.name));
  for (const name of ['DRAFT_PREVIEW_KEY', 'CF_ANALYTICS_TOKEN', 'CF_WEB_ANALYTICS_SITE_TAG']) assert.ok(names.includes(name), name);
  assert.equal(new Set(names).size, names.length, 'every key belongs to one group');
});
