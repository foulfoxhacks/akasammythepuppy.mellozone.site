// The console's navigation (spec §6.2) and the command palette's entries (spec §6.3).
//
// During the move to this console (admin/README.md, phase 2) some pages are still served by the
// creator site's Worker. They are listed here all the same, so the sidebar is the whole console.
// `count` names a figure from the site Worker's /counts, shown as a badge beside the item.

import { can } from './permissions.js';

export const GROUPS = [
  {label: 'Overview', items: [
    {href: '/admin/', label: 'Dashboard', permission: 'content:read:all', keys: 'g d'},
    {href: '/admin/notifications', label: 'Notifications', permission: 'settings:read:all', count: 'notifications', counted: 'need attention', keys: 'g n'},
    {href: '/admin/search', label: 'Global search', permission: 'content:read:all'},
    {href: '/admin/events', label: 'Internal events', permission: 'settings:read:all'},
    {href: '/admin/activity', label: 'Activity', permission: 'audit:read:all'}
  ]},
  {label: 'Content', items: [
    {href: '/admin/content', label: 'Posts and changelog', permission: 'content:read:all', keys: 'g c'},
    {href: '/admin/content/pages', label: 'Pages', permission: 'content:read:all'},
    {href: '/admin/records', label: 'Records', permission: 'content:read:all', keys: 'g r'},
    {href: '/admin/records/projects', label: 'Project manager', permission: 'content:read:all'},
    {href: '/admin/content/taxonomy', label: 'Editorial taxonomy', permission: 'content:read:all'},
    {href: '/admin/media', label: 'Media library', permission: 'media:read:all', keys: 'g m'},
    {href: '/admin/media/orphans', label: 'Unused media', permission: 'media:read:all'},
    {href: '/admin/media/settings', label: 'Media storage', permission: 'media:read:all'},
    {href: '/admin/content/tags', label: 'Tags', permission: 'content:read:all'}
  ]},
  {label: 'Engagement', items: [
    {href: '/admin/inbox', label: 'Inbox', permission: 'forms:read:all', count: 'inbox', counted: 'new', keys: 'g i'},
    {href: '/admin/forms', label: 'Forms', permission: 'forms:read:all'},
    {href: '/admin/forms/blocklists', label: 'Blocklists', permission: 'forms:read:all'},
    {href: '/admin/inbox/settings', label: 'Spam and retention', permission: 'forms:read:all'},
    {href: '/admin/guestbook', label: 'Guestbook', permission: 'forms:read:all', count: 'guestbook', counted: 'waiting'},
    {href: '/admin/reports', label: 'Reports', permission: 'forms:read:all', count: 'reports', counted: 'stored'},
    {href: '/admin/alerts', label: 'Live alerts', permission: 'settings:read:all'},
    {href: '/admin/social', label: 'Social feed', permission: 'settings:read:all'},
    {href: '/admin/autopost', label: 'Autopost', permission: 'content:read:all'},
    {href: '/admin/autopost/feeder', label: 'Feeder', permission: 'content:read:all'},
    {href: '/admin/audience', label: 'Audience', permission: 'settings:read:all'}
  ]},
  {label: 'Status and alerts', items: [
    {href: '/admin/status', label: 'Status monitors', permission: 'settings:read:all', count: 'monitorsDown', counted: 'down', keys: 'g u'},
    {href: '/admin/status/incidents', label: 'Incidents', permission: 'settings:read:all', count: 'incidentsOpen', counted: 'open'},
    {href: '/admin/status/maintenance', label: 'Maintenance windows', permission: 'settings:read:all'},
    {href: '/admin/webhooks', label: 'Webhooks and messages', permission: 'settings:read:all', count: 'deliveriesDead', counted: 'failed', keys: 'g w'},
    {href: '/admin/webhooks/schedules', label: 'Timed messages', permission: 'settings:read:all'},
    {href: '/admin/webhooks/rules', label: 'Alert rules', permission: 'settings:read:all'},
    {href: '/admin/webhooks/github', label: 'GitHub webhook', permission: 'settings:read:all'}
  ]},
  {label: 'Site', items: [
    {href: '/admin/settings', label: 'Settings', permission: 'settings:read:all'},
    {href: '/admin/settings/theme', label: 'Theme', permission: 'settings:read:all'},
    {href: '/admin/records/links', label: 'Platform links', permission: 'content:read:all'},
    {href: '/admin/restricted', label: 'Restricted section', permission: 'settings:read:all'},
    {href: '/admin/redirects', label: 'Redirects', permission: 'settings:read:all'},
    {href: '/admin/menu', label: 'Menu builder', permission: 'settings:read:all'},
    {href: '/admin/seo', label: 'SEO', permission: 'seo:read:all'},
    {href: '/admin/analytics', label: 'Analytics', permission: 'settings:read:all'},
    {href: '/admin/seo/quality', label: 'Content quality', permission: 'seo:read:all'},
    {href: '/admin/seo/structured-data', label: 'Structured data', permission: 'seo:read:all'},
    {href: '/admin/seo/sitemap', label: 'Sitemap', permission: 'seo:read:all'},
    {href: '/admin/seo/links', label: 'Link checker', permission: 'seo:read:all'},
    {href: '/admin/seo/crawlers', label: 'Crawlers', permission: 'seo:read:all'},
    {href: '/admin/backup', label: 'Backup and export', permission: 'settings:read:all'}
  ]},
  {label: 'People', items: [
    {href: '/admin/sessions', label: 'Sessions', permission: 'users:read:all'}
  ]},
  {label: 'System', items: [
    {href: '/admin/system', label: 'System', permission: 'settings:read:all'},
    {href: '/admin/security', label: 'Security', permission: 'settings:read:all'},
    {href: '/admin/deploys', label: 'Deploys', permission: 'deploys:read:all'},
    {href: '/admin/maintenance', label: 'Maintenance', permission: 'settings:read:all'},
    {href: '/admin/flags', label: 'Feature flags', permission: 'settings:read:all'},
    {href: '/admin/integrations', label: 'Platform integrations', permission: 'settings:read:all'},
    {href: '/admin/connections', label: 'Connections', permission: 'settings:read:all'},
    {href: '/admin/connections/instances', label: 'Integration catalogue', permission: 'settings:read:all'},
    {href: '/admin/keys', label: 'Keys', permission: 'settings:manage:all'}
  ]}
];

/** The groups this identity may see. A group with nothing visible is left out (spec §6.2). */
export function visibleGroups(identity) {
  return GROUPS
    .map((group) => ({...group, items: group.items.filter((item) => can(identity, item.permission))}))
    .filter((group) => group.items.length > 0);
}

const normalise = (path) => path.replace(/\/+$/, '') || '/';
export const isCurrent = (href, pathname) => normalise(href) === normalise(pathname);

/** The palette's entries: every page, then actions. Records come in later phases. */
export function paletteEntries(identity) {
  const pages = visibleGroups(identity).flatMap((group) => group.items.map((item) => ({
    kind: 'page', label: item.label, hint: group.label, href: item.href
  })));
  const actions = [
    {kind: 'action', label: 'New blog post', hint: 'Content', href: '/admin/content/new?collection=blog'},
    {kind: 'action', label: 'New changelog entry', hint: 'Content', href: '/admin/content/new?collection=changelog'},
    {kind: 'action', label: 'New milestone', hint: 'Records', href: '/admin/records/milestones?item=new#record-form'},
    {kind: 'action', label: 'New release', hint: 'Records', href: '/admin/records/releases?item=new#record-form'},
    {kind: 'action', label: 'New account', hint: 'Records', href: '/admin/records/accounts?item=new#record-form'},
    {kind: 'action', label: 'Edit identity and bios', hint: 'Records', href: '/admin/records/identity'},
    {kind: 'action', label: 'New form', hint: 'Forms', href: '/admin/forms/new'},
    {kind: 'action', label: 'Upload an image', hint: 'Media', href: '/admin/media#upload'},
    {kind: 'action', label: 'New status monitor', hint: 'Status', href: '/admin/status/monitors/new'},
    {kind: 'action', label: 'Report an incident', hint: 'Status', href: '/admin/status/incidents#incident-form'},
    {kind: 'action', label: 'Plan maintenance', hint: 'Status', href: '/admin/status/maintenance#maintenance-form'},
    {kind: 'action', label: 'Send a message to a channel', hint: 'Webhooks', href: '/admin/webhooks#send'},
    {kind: 'action', label: 'New webhook channel', hint: 'Webhooks', href: '/admin/webhooks/channels/new'},
    {kind: 'action', label: 'Open the public status page', hint: 'Status', href: '/status/'},
    {kind: 'action', label: 'Switch to light theme', hint: 'Appearance', theme: 'light'},
    {kind: 'action', label: 'Switch to dark theme', hint: 'Appearance', theme: 'dark'},
    {kind: 'action', label: 'Follow the system theme', hint: 'Appearance', theme: 'system'},
    {kind: 'action', label: 'Sign out', hint: 'Account', signOut: true}
  ];
  return [...pages, ...actions];
}
