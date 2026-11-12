// The admin panel's Backup & export page: a copy of what the site stores, in plain files.
//
// The settings live in D1, the guestbook in D1 and the reports in sealed KV, and until now the only
// way to read them was the admin pages one item at a time. These exports make the site's data
// portable without opening another service. Nothing here writes: every route is a download, so a
// mistaken request can only read.
//
// Reports can contain a visitor's email address and what happened to them. The page says so, and
// every response is no-store, noindex and attachment-only.

import { page } from './admin-ui.js';

// Excel, Numbers and Google Sheets run a cell that starts with =, +, -, @, a tab or a carriage
// return as a formula. Guestbook messages and reports are written by the public, so a backup opened
// in a spreadsheet could run a visitor's formula. Such a cell gets a leading apostrophe, which
// spreadsheets treat as "this is text" and don't show.
const FORMULA = /^[=+\-@\t\r]/;

const cell = (value) => {
  let text = value === null || value === undefined ? '' : String(value);
  if (FORMULA.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const csv = (columns, rows) => `${[columns.join(','), ...rows.map((row) => columns.map((column) => cell(row[column])).join(','))].join('\r\n')}\r\n`;

export const guestbookCsv = (entries) => csv(['id', 'date', 'name', 'message', 'status'], entries);

export const reportsCsv = (reports) => csv(
  ['handle', 'receivedAt', 'topic', 'place', 'when', 'link', 'email', 'details', 'unreadable'],
  reports.map((report) => report.unreadable ? { handle: report.handle, unreadable: 'yes' } : report)
);

export const settingsBackup = (settings) => `${JSON.stringify(settings, null, 2)}\n`;

export const fullBackup = ({ settings, guestbook, reports }, now = Date.now()) => `${JSON.stringify({
  site: 'https://akasammythepuppy.me',
  exportedAt: new Date(now).toISOString(),
  settings,
  guestbook,
  reports
}, null, 2)}\n`;

export function backupPage({ guestbook, reports }, { counts } = {}) {
  return page('Backup and export', `
<h1>Backup and export</h1>
<p class="sub">A copy of what this site stores, as files you can keep. Nothing here changes the site.</p>
<article>
<h2>Settings</h2>
<p>The announcement bar, search verification, ads and guestbook moderation, with the site's defaults filled in.</p>
<p><a class="button-link" download href="/admin/backup/settings.json">Download settings.json</a></p>
</article>
<article>
<h2>Guestbook</h2>
<p>${guestbook} ${guestbook === 1 ? 'message' : 'messages'}, including the ones waiting for review.</p>
<p><a class="button-link" download href="/admin/backup/guestbook.csv">Download guestbook.csv</a></p>
</article>
<article>
<h2>Reports</h2>
<p>${reports} ${reports === 1 ? 'report' : 'reports'}. Reports can contain a visitor's email address and what happened to them, so keep this file private.</p>
<p><a class="button-link" download href="/admin/backup/reports.csv">Download reports.csv</a></p>
</article>
<article>
<h2>Everything</h2>
<p>Settings, guestbook and reports in one JSON file, for a complete copy.</p>
<p><a class="button-link" download href="/admin/backup/all.json">Download backup.json</a></p>
</article>`, { current: '/admin/backup', counts });
}

// A filename cannot choose a path or a header, and every download says what it is.
export const downloadHeaders = (filename, type) => ({
  'content-type': `${type}; charset=utf-8`,
  'content-disposition': `attachment; filename="${filename}"`
});

export const isBackupDownload = (path) => [
  '/admin/backup/settings.json',
  '/admin/backup/guestbook.csv',
  '/admin/backup/reports.csv',
  '/admin/backup/all.json'
].includes(path);
