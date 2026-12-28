// Permissions as resource:action:scope strings (spec §5.1). A role is a set of them; absence is
// denial, so there are no deny rules and evaluation order never matters.
//
// One person runs this site, so the only role is Owner. The grammar and the route map are here from
// the start so that adding people later means adding roles, not reworking every check.

export const RESOURCES = ['content', 'media', 'users', 'settings', 'forms', 'seo', 'deploys', 'audit', 'api'];
export const ACTIONS = ['read', 'create', 'update', 'delete', 'publish', 'moderate', 'manage'];

export const ROLES = {
  owner: ['*:*:*']
};

const matches = (granted, needed) => granted === '*' || granted === needed;

/** Whether a set of permissions covers one needed permission. A granted scope of `all` covers any. */
export function allows(permissions, needed) {
  const [resource, action, scope = 'all'] = needed.split(':');
  return permissions.some((permission) => {
    const [r, a, s = 'all'] = permission.split(':');
    return matches(r, resource) && matches(a, action) && (s === '*' || s === 'all' || s === scope);
  });
}

export const can = (identity, needed) => Boolean(identity) && allows(ROLES[identity.role] ?? [], needed);

/**
 * Every console route and the permission each method needs (spec §5.4, layer 1). A route that is
 * not listed is refused. `token` routes check their own bearer token instead of a session.
 */
export const ROUTES = [
  {pattern: /^\/admin\/connections\/instances\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'connections.instance.update'},
  {pattern: /^\/admin\/connections\/instances\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'connections.instance.create'},
  {pattern: /^\/admin\/content\/taxonomy\/?$/, GET: 'content:read:all', POST: 'content:manage:all', action: 'taxonomy.category.merge'},
  {pattern: /^\/admin\/?$/, GET: 'content:read:all'},
  {pattern: /^\/admin\/guestbook\/?$/, GET: 'forms:read:all', POST: 'forms:moderate:all', action: 'guestbook.moderate'},
  {pattern: /^\/admin\/settings\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'settings.update'},
  {pattern: /^\/admin\/settings\/theme\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'theme.update'},
  {pattern: /^\/admin\/seo\/?$/, GET: 'seo:read:all', POST: 'seo:manage:all', action: 'seo.indexnow'},
  {pattern: /^\/admin\/seo\/(structured-data|sitemap|quality)\/?$/, GET: 'seo:read:all'},
  {pattern: /^\/admin\/seo\/crawlers\/?$/, GET: 'seo:read:all', POST: 'seo:manage:all', action: 'seo.crawlers'},
  {pattern: /^\/admin\/seo\/links\/?$/, GET: 'seo:read:all', POST: 'seo:manage:all', action: 'seo.links'},
  {pattern: /^\/admin\/backup\/?$/, GET: 'settings:read:all'},
  {pattern: /^\/admin\/backup\/(settings\.json|guestbook\.csv|reports\.csv|all\.json)$/, GET: 'settings:read:all'},
  {pattern: /^\/admin\/content\/?$/, GET: 'content:read:all'},
  {pattern: /^\/admin\/content\/(new|edit)\/?$/, GET: 'content:read:all'},
  {pattern: /^\/admin\/content\/(history|diff)\/?$/, GET: 'content:read:all'},
  {pattern: /^\/admin\/content\/save\/?$/, POST: 'content:publish:all', action: 'content.save'},
  // The content workflow (content-workflow.js): review states, saved views, bulk actions, signed
  // draft previews and tags.
  {pattern: /^\/admin\/content\/review\/?$/, POST: 'content:update:all', action: 'content.review'},
  {pattern: /^\/admin\/content\/views\/?$/, POST: 'api:update:own', action: 'content.view'},
  {pattern: /^\/admin\/content\/bulk\/?$/, POST: 'content:publish:all', action: 'content.bulk'},
  {pattern: /^\/admin\/content\/preview\/?$/, GET: 'content:read:all', POST: 'content:update:all', action: 'content.preview'},
  {pattern: /^\/admin\/content\/tags\/?$/, GET: 'content:read:all', POST: 'content:manage:all', action: 'taxonomy.tags'},
  {pattern: /^\/admin\/content\/import\/?$/, GET: 'content:read:all', POST: 'content:create:all', action: 'content.import'},
  // Page Studio (lib/page-studio.js): the page list, and one page's block editor and its draft.
  {pattern: /^\/admin\/content\/pages\/?$/, GET: 'content:read:all'},
  {pattern: /^\/admin\/content\/pages\/[a-z-]+\/?$/, GET: 'content:read:all', POST: 'content:publish:all', action: 'page.edit'},
  {pattern: /^\/admin\/records\/?$/, GET: 'content:read:all'},
  // The media library (phase 4). Uploads are JSON from the page's script; the files the library
  // shows come from /admin/api/media/file/, which skips the sidebar's lookups.
  {pattern: /^\/admin\/media\/?$/, GET: 'media:read:all'},
  {pattern: /^\/admin\/media\/orphans\/?$/, GET: 'media:read:all', POST: 'media:delete:all', action: 'media.delete'},
  {pattern: /^\/admin\/media\/settings\/?$/, GET: 'media:read:all', POST: 'media:manage:all', action: 'media.quota'},
  {pattern: /^\/admin\/media\/[0-9a-f]{64}\/?$/, GET: 'media:read:all', POST: 'media:update:all', action: 'media.alt'},
  {pattern: /^\/admin\/api\/media\/upload\/?$/, POST: 'media:create:all', action: 'media.upload'},
  {pattern: /^\/admin\/api\/media\/file\/[0-9a-f]{64}$/, GET: 'media:read:all'},
  {pattern: /^\/admin\/records\/(identity|accounts|milestones|projects|releases|taxonomy|links)\/?$/, GET: 'content:read:all', POST: 'content:publish:all', action: 'records.save'},
  {pattern: /^\/admin\/reports\/?$/, GET: 'forms:read:all', POST: 'forms:moderate:all', action: 'reports.update'},
  // Forms and moderation (phase 6): one inbox, the form builder, blocklists, spam and retention.
  {pattern: /^\/admin\/inbox\/?$/, GET: 'forms:read:all', POST: 'forms:moderate:all', action: 'inbox.update'},
  {pattern: /^\/admin\/inbox\/settings\/?$/, GET: 'forms:read:all', POST: 'forms:manage:all', action: 'inbox.settings'},
  {pattern: /^\/admin\/forms\/?$/, GET: 'forms:read:all', POST: 'forms:manage:all', action: 'forms.update'},
  {pattern: /^\/admin\/forms\/blocklists\/?$/, GET: 'forms:read:all', POST: 'forms:manage:all', action: 'blocklists.update'},
  {pattern: /^\/admin\/forms\/(new|[a-z0-9]+(?:-[a-z0-9]+)*)\/?$/, GET: 'forms:read:all', POST: 'forms:manage:all', action: 'forms.save'},
  {pattern: /^\/admin\/integrations\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'integrations.update'},
  {pattern: /^\/admin\/integrations\/export\.json$/, GET: 'settings:read:all'},
  {pattern: /^\/admin\/connections\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'connections.update'},
  {pattern: /^\/admin\/keys\/?$/, GET: 'settings:manage:all', POST: 'settings:manage:all', action: 'keys.update'},
  {pattern: /^\/admin\/alerts\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'alerts.update'},
  {pattern: /^\/admin\/social\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'social.update'},
  {pattern: /^\/admin\/autopost\/?$/, GET: 'content:read:all', POST: 'content:publish:all', action: 'autopost.update'},
  {pattern: /^\/admin\/restricted\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'restricted.update'},
  {pattern: /^\/admin\/autopost\/feeder\/?$/, GET: 'content:read:all', POST: 'content:publish:all', action: 'feeder.update'},
  {pattern: /^\/admin\/autopost\/\d{4}-\d{2}-\d{2}\/?$/, GET: 'content:read:all', POST: 'content:publish:all', action: 'autopost.week.update'},
  {pattern: /^\/admin\/audience\/?$/, GET: 'settings:read:all'},
  {pattern: /^\/admin\/security\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'security.run'},
  {pattern: /^\/admin\/deploys\/?$/, GET: 'deploys:read:all', POST: 'deploys:manage:all', action: 'deploys.change'},
  {pattern: /^\/admin\/notifications\/?$/, GET: 'settings:read:all'},
  {pattern: /^\/admin\/search\/?$/, GET: 'content:read:all'},
  {pattern: /^\/admin\/events\/?$/, GET: 'settings:read:all'},
  {pattern: /^\/admin\/activity\/?$/, GET: 'audit:read:all', POST: 'users:manage:all', action: 'auth-access.review'},
  {pattern: /^\/admin\/sessions\/?$/, GET: 'users:read:all', POST: 'users:manage:all', action: 'session.revoke'},
  {pattern: /^\/admin\/system\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'system.update'},
  {pattern: /^\/admin\/redirects\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'redirects.update'},
  {pattern: /^\/admin\/maintenance\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'maintenance.update'},
  {pattern: /^\/admin\/menu\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'menu.update'},
  {pattern: /^\/admin\/analytics\/?$/, GET: 'settings:read:all'},
  {pattern: /^\/admin\/flags\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'flags.update'},
  // Status monitoring, incidents, maintenance, notification channels, timed messages and GitHub.
  {pattern: /^\/admin\/status\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'status.run'},
  {pattern: /^\/admin\/status\/monitors\/(new|[a-z0-9]+(?:-[a-z0-9]+)*)\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'status.monitor'},
  {pattern: /^\/admin\/status\/incidents\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'status.incident.create'},
  {pattern: /^\/admin\/status\/incidents\/[1-9][0-9]{0,9}\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'status.incident.update'},
  {pattern: /^\/admin\/status\/maintenance\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'status.maintenance'},
  {pattern: /^\/admin\/webhooks\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'webhooks.send'},
  {pattern: /^\/admin\/webhooks\/channels\/(new|[a-z0-9]+(?:-[a-z0-9]+)*)\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'webhooks.channel'},
  {pattern: /^\/admin\/webhooks\/schedules\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'webhooks.schedule'},
  {pattern: /^\/admin\/webhooks\/rules\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'webhooks.rule'},
  {pattern: /^\/admin\/webhooks\/github\/?$/, GET: 'settings:read:all', POST: 'settings:manage:all', action: 'webhooks.github'},
  {pattern: /^\/admin\/api\/console\/preferences\/?$/, POST: 'api:update:own', action: 'preferences.update'},
  {pattern: /^\/admin\/api\/cron\/tick\/?$/, POST: 'token', action: 'cron.tick'}
];

export function routeFor(pathname) {
  return ROUTES.find((route) => route.pattern.test(pathname)) ?? null;
}

/** What a request needs: a permission, `token`, or null when the route or method isn't allowed. */
export function requirementFor(pathname, method) {
  const route = routeFor(pathname);
  if (!route) return null;
  const verb = method === 'HEAD' ? 'GET' : method;
  return route[verb] ?? null;
}
