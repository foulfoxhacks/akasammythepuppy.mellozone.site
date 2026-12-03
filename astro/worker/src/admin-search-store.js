// Shared D1 search contract. Terms supplied by the browser never become FTS operators.
export const SEARCH_KINDS = Object.freeze({
  blog: 'Blog post', changelog: 'Changelog entry', taxonomy: 'Category',
  identity: 'Identity', accounts: 'Social account', projects: 'Project',
  releases: 'Release', milestones: 'Milestone', integration: 'Provider'
});

export function searchExpression(input) {
  const words = input.slice(0, 160).normalize('NFC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  return words.filter((word) => /[\p{L}\p{N}]/u.test(word)).slice(0, 8)
    .map((word) => `"${word}"*`).join(' AND ');
}

/** Only the requested, permitted kinds make it into the SQL query. */
export async function searchAdmin(db, query, kinds) {
  const expression = searchExpression(query);
  if (!expression || !kinds.length) return [];
  const {results} = await db.prepare(`SELECT kind, href, title, summary
    FROM admin_search WHERE admin_search MATCH ?
      AND kind IN (SELECT value FROM json_each(?))
    ORDER BY bm25(admin_search, 0, 0, 8, 2, 1), title, href LIMIT 40`)
    .bind(expression, JSON.stringify(kinds)).all();
  return results;
}

export const searchState = (db) => db.prepare('SELECT digest, indexed_at FROM admin_search_state WHERE id = 1').first();
