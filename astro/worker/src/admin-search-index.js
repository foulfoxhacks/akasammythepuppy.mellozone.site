// Snapshot refresh on SiteClock. Only selected metadata and fixed local links enter the index.
import identity from '../../src/data/identity.json' with { type: 'json' };
import accounts from '../../src/data/accounts.json' with { type: 'json' };
import milestones from '../../src/data/milestones.json' with { type: 'json' };
import projects from '../../src/data/projects.json' with { type: 'json' };
import taxonomy from '../../src/data/taxonomy.json' with { type: 'json' };
import { listIntegrations } from './integration-registry.js';
import { itemsOf } from './records.js';
import { searchState } from './admin-search-store.js';

const encoder = new TextEncoder();
const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const recordLink = (kind, id) => `/admin/records/${kind}?item=${encodeURIComponent(id)}#record-form`;

export function searchDocuments(content) {
  if (!Array.isArray(content?.blog) || !Array.isArray(content?.changelog)) throw new Error('Content inventory is unavailable.');
  const docs = [];
  const add = (kind, href, title, summary, terms) => {
    if (!title) return;
    docs.push([kind, href, clean(title, 240), clean(summary, 480), clean(terms, 400)]);
  };
  for (const kind of ['blog', 'changelog']) {
    for (const item of content[kind]) {
      const file = typeof item?.file === 'string' ? item.file.match(/^astro\/src\/content\/((?:blog|changelog)\/\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.md)$/)?.[1] : null;
      if (!file?.startsWith(kind + '/')) continue;
      const category = taxonomy.find((entry) => entry.collection === kind && entry.id === item.category)?.label;
      add(kind, `/admin/content/edit?file=${encodeURIComponent(file)}`, item.title, item.summary,
        [category, item.draft ? (item.publishAt ? 'scheduled draft' : 'draft') : (item.live ? 'published' : 'not built'), ...(Array.isArray(item.keywords) ? item.keywords : [])].join(' '));
    }
  }
  add('identity', '/admin/records/identity', identity.canonicalName, identity.descriptors, [identity.handle, ...identity.aliases].join(' '));
  for (const [kind, data] of Object.entries({accounts, milestones, projects, releases: projects, taxonomy})) {
    for (const item of itemsOf(kind, data)) {
      add(kind, recordLink(kind, item.id),
        kind === 'releases' ? `${item.projectName} ${item.version}` : item.title,
        item.summary ?? (kind === 'milestones' ? item.category : item.status ?? item.collection ?? item.channel),
        [item.id, item.category, item.platform, item.date].join(' '));
    }
  }
  for (const provider of listIntegrations()) {
    add('integration', `/admin/connections/instances#provider-${provider.id}`, provider.name, provider.status,
      [provider.category, ...provider.capabilities.map(({id}) => id.replaceAll('_', ' '))].join(' '));
  }
  return docs;
}

/** Fail before replacing anything if the input cannot fit the Worker budget. */
export async function rebuildAdminSearch(env, now = Date.now()) {
  const db = env.SITE_DB;
  const response = await env.ASSETS.fetch(new Request('https://akasammythepuppy.me/admin/report.json'));
  if (!response.ok) throw new Error('Admin build report is unavailable.');
  const docs = searchDocuments((await response.json()).content);
  if (docs.length > 3000) throw new Error('Admin search exceeds its document limit.');
  const rows = docs.map((doc) => JSON.stringify(doc));
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(rows.join('\n')));
  const digest = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  if ((await searchState(db))?.digest === digest) return `Search index unchanged (${docs.length} entries).`;

  const load = `INSERT INTO admin_search(kind, href, title, summary, terms)
    SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'),
           json_extract(value, '$[3]'), json_extract(value, '$[4]') FROM json_each(?)`;
  const statements = [db.prepare('DELETE FROM admin_search')];
  let chunk = [], bytes = 2;
  const flush = () => {
    if (chunk.length) statements.push(db.prepare(load).bind(`[${chunk.join(',')}]`));
    chunk = [];
    bytes = 2;
  };
  for (const row of rows) {
    const size = encoder.encode(row).length + 1;
    if (bytes + size > 90000) flush();
    chunk.push(row);
    bytes += size;
  }
  flush();
  if (statements.length > 40) throw new Error('Admin search exceeds its refresh budget.');
  statements.push(db.prepare(`INSERT INTO admin_search_state(id,digest,indexed_at) VALUES (1,?,?)
    ON CONFLICT(id) DO UPDATE SET digest=excluded.digest,indexed_at=excluded.indexed_at`).bind(digest, new Date(now).toISOString()));
  await db.batch(statements);
  return `Indexed ${docs.length} admin search entries.`;
}
