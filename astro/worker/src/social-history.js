// Social history (from the social-metrics site job, social-metrics.js): every totals run stores the
// account totals it read freshly in D1 (`social_daily`, migration 0008), one row per platform,
// metric and day; the last reading of a day wins. Only the durable snapshot is kept (no YouTube
// statistics, no third-party X counts: media-kit-collect.mjs durableSnapshot), so the history holds
// nothing the site doesn't already publish. Live viewer counts and sample-based likes are moment
// readings and are left out. Kept 400 days. The console's Audience page charts them.

export const SOCIAL_HISTORY_DAYS = 400;
const SKIP = new Set(['viewers', 'sampleLikes']);
const DAY_MS = 86400000;

/** The rows to store from a durable snapshot: fresh, finite, non-negative readings only. */
export function socialReadings(snapshot) {
  const rows = [];
  for (const [platform, data] of Object.entries(snapshot?.platforms ?? {})) {
    if (!/^[a-z]{1,20}$/.test(platform)) continue;
    for (const [metric, reading] of Object.entries(data?.metrics ?? {})) {
      const time = Date.parse(reading?.sampledAt);
      if (SKIP.has(metric) || !/^[A-Za-z]{1,30}$/.test(metric) || reading?.current !== true || !Number.isFinite(time)) continue;
      if (typeof reading.value !== 'number' || !Number.isFinite(reading.value) || reading.value < 0) continue;
      const sampledAt = new Date(time).toISOString();
      rows.push({day: sampledAt.slice(0, 10), platform, metric, value: reading.value, sampledAt});
    }
  }
  return rows;
}

/** Stores a snapshot's readings and drops rows past the retention. Returns a short line. */
export async function recordSocialDay(db, snapshot, now = Date.now()) {
  if (!db) return 'History: no database.';
  const rows = socialReadings(snapshot);
  try {
    const upsert = `INSERT INTO social_daily (day, platform, metric, value, sampled_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(day, platform, metric) DO UPDATE SET value = excluded.value, sampled_at = excluded.sampled_at
      WHERE excluded.sampled_at >= social_daily.sampled_at`;
    if (rows.length) await db.batch(rows.map((row) => db.prepare(upsert).bind(row.day, row.platform, row.metric, row.value, row.sampledAt)));
    // Once a day is enough for the clean-up.
    if (new Date(now).getUTCHours() === 0) {
      const cutoff = new Date(now - SOCIAL_HISTORY_DAYS * DAY_MS).toISOString().slice(0, 10);
      await db.prepare('DELETE FROM social_daily WHERE day < ?').bind(cutoff).run();
    }
  } catch (error) {
    if (/no such table/i.test(String(error?.message))) return 'History: waiting for migration 0008_social_history.sql.';
    return 'History: not stored.';
  }
  return `History: ${rows.length} readings.`;
}

/** The stored readings of the last `days` days, oldest first. Empty before migration 0008. */
export async function socialHistory(db, days = SOCIAL_HISTORY_DAYS, now = Date.now()) {
  try {
    const since = new Date(now - (days - 1) * DAY_MS).toISOString().slice(0, 10);
    const {results} = await db.prepare('SELECT day, platform, metric, value FROM social_daily WHERE day >= ? ORDER BY day').bind(since).all();
    return results ?? [];
  } catch {
    return [];
  }
}
