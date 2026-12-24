// Line icons for the console's sidebar: 24×24, drawn with a 1.75 stroke in currentColor by
// admin.css (.nav-icon), so they follow the text colour and theme. Each is one SVG path, rendered on
// the server; no icon font or extra request. A page without its own icon gets the dot.

export const ICONS = {
  '/admin/': 'M4 4h7v7H4z M13 4h7v4h-7z M13 10h7v10h-7z M4 13h7v7H4z',
  '/admin/notifications': 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20a2 2 0 0 0 4 0',
  '/admin/search': 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z M16.5 16.5L20 20',
  '/admin/events': 'M13 3L5 14h6l-1 7 8-11h-6z',
  '/admin/activity': 'M3 12h4l3-7 4 14 3-7h4',
  '/admin/content': 'M6 3h8l4 4v14H6z M14 3v4h4 M9 12h6 M9 16h6',
  '/admin/records': 'M12 4c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3z M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  '/admin/records/projects': 'M3 6h6l2 2h10v11H3z',
  '/admin/content/taxonomy': 'M3 12V4h8l10 10-8 8z M7.5 8h.01',
  '/admin/media': 'M3 5h18v14H3z M8 9.5a1.5 1.5 0 1 0 0 .01 M3 16l5-5 4 4 3-3 6 6',
  '/admin/media/orphans': 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  '/admin/media/settings': 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  '/admin/guestbook': 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z M5 17a3 3 0 0 1 3-3h11',
  '/admin/reports': 'M5 21V4 M5 4h12l-2 4 2 4H5',
  '/admin/inbox': 'M3 13l3-8h12l3 8v6H3z M3 13h5l1 3h6l1-3h5',
  '/admin/forms': 'M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h4',
  '/admin/forms/blocklists': 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M5.6 5.6l12.8 12.8',
  '/admin/inbox/settings': 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 10h6 M9 14h6',
  '/admin/alerts': 'M12 12h.01 M8.5 8.5a5 5 0 0 0 0 7 M15.5 8.5a5 5 0 0 1 0 7 M5.6 5.6a9 9 0 0 0 0 12.8 M18.4 5.6a9 9 0 0 1 0 12.8',
  '/admin/social': 'M5 5a14 14 0 0 1 14 14 M5 11a8 8 0 0 1 8 8 M6 18h.01',
  '/admin/audience': 'M9 4a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z M2.5 20a6.5 6.5 0 0 1 13 0 M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 14a6.5 6.5 0 0 1 3.5 6',
  '/admin/status': 'M3 5h18v11H3z M8 20h8 M12 16v4 M6 11h3l1.5-3 3 6 1.5-3h3',
  '/admin/status/incidents': 'M12 3l10 18H2z M12 10v4 M12 17.5h.01',
  '/admin/status/maintenance': 'M4 5h16v15H4z M4 10h16 M8 3v4 M16 3v4',
  '/admin/webhooks': 'M21 3L10 14 M21 3l-7 18-4-7-7-4z',
  '/admin/webhooks/schedules': 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 7v5l3 2',
  '/admin/webhooks/rules': 'M3 5h18l-7 8v6l-4 2v-8z',
  '/admin/webhooks/github': 'M6 3v12 M6 15a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M18 3a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M18 9a9 9 0 0 1-9 9',
  '/admin/settings': 'M4 6h10 M18 6h2 M4 12h4 M12 12h8 M4 18h12 M16 4v4 M10 10v4 M18 16v4',
  '/admin/redirects': 'M4 4v7a4 4 0 0 0 4 4h12 M16 11l4 4-4 4',
  '/admin/seo': 'M4 20h16 M7 16v-4 M12 16V8 M17 16V5',
  '/admin/seo/quality': 'M4 6h16 M4 12h10 M4 18h7 M15 16l2 2 4-4',
  '/admin/seo/structured-data': 'M8 4c-2 0-3 1-3 3v2c0 1.5-1 3-2 3 1 0 2 1.5 2 3v2c0 2 1 3 3 3 M16 4c2 0 3 1 3 3v2c0 1.5 1 3 2 3-1 0-2 1.5-2 3v2c0 2-1 3-3 3',
  '/admin/seo/sitemap': 'M10 3h4v4h-4z M3 17h4v4H3z M10 17h4v4h-4z M17 17h4v4h-4z M12 7v6 M5 17v-4h14v4',
  '/admin/seo/links': 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1 M4 4l3 3',
  '/admin/backup': 'M3 4h18v4H3z M5 8v12h14V8 M10 12h4',
  '/admin/sessions': 'M3 5h18v14H3z M8 9a2 2 0 1 0 0 4a2 2 0 1 0 0-4z M5.5 16a3 3 0 0 1 5 0 M14 10h4 M14 14h4',
  '/admin/system': 'M7 7h10v10H7z M10 10h4v4h-4z M10 3v4 M14 3v4 M10 17v4 M14 17v4 M3 10h4 M3 14h4 M17 10h4 M17 14h4',
  '/admin/security': 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4',
  '/admin/deploys': 'M12 16V9 M8.5 12.5L12 9l3.5 3.5 M7 19a5 5 0 0 1-.5-10 6 6 0 0 1 11.5 1.5A4 4 0 0 1 17 19',
  '/admin/maintenance': 'M15 4a5 5 0 0 0-4.6 6.9L4 17.3V20h2.7l6.4-6.4A5 5 0 0 0 20 9l-3 1-2-2 1-3z',
  '/admin/flags': 'M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7z M16 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z',
  '/admin/connections': 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  '/admin/integrations': 'M4 5h16v4H4z M4 15h16v4H4z M7 7h.01 M7 17h.01 M12 9v6',
  '/admin/connections/instances':'M12 3l9 5-9 5-9-5z M3 12.5l9 5 9-5 M3 16.5l9 5 9-5',
  '/admin/keys': 'M8 7a4 4 0 1 0 0 8a4 4 0 1 0 0-8z M12 11h9 M17 11v3 M20 11v2'
};
const DOT = 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z';

/** The path data for a sidebar item. */
export const iconFor = (href) => ICONS[href] ?? DOT;
