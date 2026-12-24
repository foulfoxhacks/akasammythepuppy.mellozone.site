// Environment inspection (spec §11.5): which bindings and settings this Worker expects, and whether
// each is present. Never a value: a variable shows only that it is set.

export const EXPECTED = [
  {name: 'SITE_DB', kind: 'D1 database', required: true, use: 'Audit log, sessions, preferences, jobs, and the site\'s own data'},
  {name: 'ADMIN_GRANTS', kind: 'KV namespace', required: true, use: 'Scheduler token and admin state shared with the site\'s Worker'},
  {name: 'MEDIA', kind: 'R2 bucket', required: false, use: 'The media library\'s images (bucket creator-media); the Media pages say what is missing without it'},
  {name: 'SITE_ORIGIN', kind: 'Variable', required: true, use: 'The public site\'s address'},
  {name: 'ADMIN_ENVIRONMENT', kind: 'Variable', required: false, use: 'The badge in the top bar'}
];

const kindOf = (value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') return 'Variable';
  if (typeof value?.prepare === 'function') return 'D1 database';
  if (typeof value?.createMultipartUpload === 'function') return 'R2 bucket';
  if (typeof value?.get === 'function' && typeof value?.put === 'function') return 'KV namespace';
  if (typeof value?.fetch === 'function') return 'Service';
  return 'Binding';
};

export function inspectEnvironment(env) {
  return EXPECTED.map((item) => {
    const found = kindOf(env?.[item.name]);
    return {...item, present: Boolean(found), found, matches: !found || found === item.kind};
  });
}

/** How long a trivial read takes on each store, in milliseconds, or null when it fails. */
export async function measureHealth(env) {
  const time = async (work) => {
    const start = Date.now();
    try { await work(); return Date.now() - start; } catch { return null; }
  };
  const [d1, kv] = await Promise.all([
    time(() => env.SITE_DB.prepare('SELECT 1').first()),
    time(() => env.ADMIN_GRANTS.get('health:probe'))
  ]);
  return {d1, kv};
}
