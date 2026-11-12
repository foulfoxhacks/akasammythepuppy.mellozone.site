// Per-user preferences (spec §6.7, §7.2): kept in D1 and applied on the server, so the chosen theme
// is in the first paint and never flashes.

export const THEMES = ['system', 'light', 'dark'];
export const DEFAULTS = {theme: 'system'};

export async function readPreferences(db, login) {
  try {
    const row = await db.prepare('SELECT value FROM user_preferences WHERE login = ?').bind(login).first();
    return {...DEFAULTS, ...(row ? JSON.parse(row.value) : {})};
  } catch {
    return {...DEFAULTS};
  }
}

/** Saves the known preferences in `changes` and ignores anything else. Returns what was saved. */
export async function savePreferences(db, login, changes) {
  const current = await readPreferences(db, login);
  const next = {...current};
  if (THEMES.includes(changes?.theme)) next.theme = changes.theme;
  await db.prepare(`INSERT INTO user_preferences (login, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(login) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .bind(login, JSON.stringify(next), new Date().toISOString()).run();
  return next;
}
