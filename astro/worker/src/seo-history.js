// SEO history (the seo-history site job, site-jobs.js): once a day, the numbers the console's SEO
// page computes from the build's report — pages checked, pages in the root sitemap, pages flagged,
// and the SEO, GEO and AEO averages — are stored in D1 (`seo_snapshots`, migration 0007), one row a
// day, kept 400 days. The console draws them as sparklines.

export const SEO_HISTORY_DAYS = 400;
export const SEO_METRICS = [
  ['pages', 'Pages checked'],
  ['listed', 'In the root sitemap'],
  ['flagged', 'Need a look'],
  ['seo', 'SEO score'],
  ['geo', 'GEO score'],
  ['aeo', 'AEO score']
];

/** The build's page report (tools/admin-report.mjs), served from the Worker's own assets. */
export async function readReport(env) {
  try {
    const response = await env.ASSETS.fetch(new Request('https://akasammythepuppy.me/admin/report.json'));
    if (!response.ok) return null;
    const report = await response.json();
    return Array.isArray(report?.pages) && report.content ? report : null;
  } catch {
    return null;
  }
}

/** The day's numbers, counted the way the SEO page counts them (admin/src/lib/seo-views.js). */
export function seoSnapshot(report) {
  const pages = report.pages;
  const average = (kind) => (Number.isFinite(report.scores?.[kind]?.average) ? report.scores[kind].average : null);
  return {
    build: String(report.build ?? '').slice(0, 80),
    pages: pages.length,
    listed: pages.filter((page) => page.listed).length,
    flagged: pages.filter((page) => page.issues?.length > 0).length,
    seo: average('seo'),
    geo: average('geo'),
    aeo: average('aeo')
  };
}

export async function recordSeoSnapshot(env, now = Date.now()) {
  const db = env.SITE_DB;
  const report = await readReport(env);
  if (!report) return 'No build report to read.';
  const day = new Date(now).toISOString().slice(0, 10);
  const row = seoSnapshot(report);
  try {
    await db.prepare(`INSERT INTO seo_snapshots (day, build, pages, listed, flagged, seo, geo, aeo, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(day) DO UPDATE SET build = excluded.build, pages = excluded.pages, listed = excluded.listed, flagged = excluded.flagged,
      seo = excluded.seo, geo = excluded.geo, aeo = excluded.aeo, recorded_at = excluded.recorded_at`)
      .bind(day, row.build, row.pages, row.listed, row.flagged, row.seo, row.geo, row.aeo, new Date(now).toISOString()).run();
  } catch (error) {
    if (/no such table/i.test(String(error?.message))) return 'Waiting for migration 0007_seo_history_and_alert_rules.sql.';
    throw error;
  }
  const cutoff = new Date(now - SEO_HISTORY_DAYS * 86400000).toISOString().slice(0, 10);
  const removed = (await db.prepare('DELETE FROM seo_snapshots WHERE day < ?').bind(cutoff).run()).meta?.changes ?? 0;
  return `Recorded ${day}: ${row.pages} pages, ${row.flagged} flagged${removed ? `; removed ${removed} old` : ''}.`;
}

/** The stored snapshots, oldest first. Empty before migration 0007 is applied. */
export async function seoHistory(db, days = SEO_HISTORY_DAYS) {
  try {
    const {results} = await db.prepare('SELECT * FROM seo_snapshots ORDER BY day DESC LIMIT ?').bind(days).all();
    return (results ?? []).reverse();
  } catch {
    return [];
  }
}
