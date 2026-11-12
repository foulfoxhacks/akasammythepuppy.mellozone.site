// The files behind the console's Backup and export page (../admin): a copy of what the site stores.
//
// The settings live in D1, the guestbook in D1 and the reports in sealed KV, and until now the only
// way to read them was the admin pages one item at a time. These exports make the site's data
// portable without opening another service. Nothing here writes: every route is a download, so a
// mistaken request can only read.
//
// Reports can contain a visitor's email address and what happened to them. The page says so, and
// every response is no-store, noindex and attachment-only.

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
