// The Platform Integrations export: a sanitized configuration template (lib/integrations.js
// exportTemplate). It carries registry metadata, states, scopes, callback addresses and which
// credential fields are configured, never a client ID, secret, token or grant.
import { env } from 'cloudflare:workers';
import { backendJson } from '../../../lib/backend.js';
import { can } from '../../../lib/permissions.js';
import { exportTemplate, integrationRows } from '../../../lib/integrations.js';

export const GET = async ({ request, locals }) => {
  const read = async (path) => { try { return await backendJson(env, request, path); } catch { return null; } };
  const canManage = can(locals.identity, 'settings:manage:all');
  const [connections, keys, social] = await Promise.all([read('/connections'), canManage ? read('/keys') : null, read('/social')]);
  const rows = integrationRows({
    connections: Array.isArray(connections?.platforms) ? connections.platforms : null,
    keys: Array.isArray(keys?.groups) ? keys.groups : null,
    social
  });
  return new Response(`${JSON.stringify(exportTemplate(rows), null, 2)}\n`, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': 'attachment; filename="platform-integrations.json"',
      'cache-control': 'no-store'
    }
  });
};
