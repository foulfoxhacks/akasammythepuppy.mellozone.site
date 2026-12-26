// Where the site reads Sammy's public X profile and recent posts from, chosen on the console's
// Settings page. X has no free API, so the site reads a public mirror of it. Each mirror speaks one of
// two dialects:
//   - "fx": FxEmbed's API (api.fxtwitter.com, or Sammy's own copy, whose API host is embed-api.foulfoxhacks.dev):
//     /2/profile/<handle> for the counts, /2/profile/<handle>/statuses for recent posts.
//   - "vx": vxTwitter's API (api.vxtwitter.com): /<handle> for the counts. It has no list of posts.
// No source ever gets an X login or cookie from this site: they read what X shows logged out.
// The setting is kept in D1 (site-settings.js, key xSource) and read by public-counters.js and the
// content collector (tools/content-collectors.mjs, through social-metrics.js).

export const X_HANDLE = 'akasammythepup';
export const X_ID = '1818144246383149056';

export const BUILT_IN_SOURCES = [
  {id: 'self', label: 'embed.foulfoxhacks.dev', note: 'Your own FxEmbed Worker, with no X login (its API host is embed-api.foulfoxhacks.dev).', base: 'https://embed-api.foulfoxhacks.dev', style: 'fx'},
  {id: 'fxtwitter', label: 'fxtwitter.com', note: 'The public FxEmbed instance.', base: 'https://api.fxtwitter.com', style: 'fx'},
  {id: 'vxtwitter', label: 'vxtwitter.com', note: 'Counts only: vxTwitter has no list of posts.', base: 'https://api.vxtwitter.com', style: 'vx'}
];
export const DEFAULT_SOURCE = 'fxtwitter';
export const STYLES = {fx: 'FxEmbed (fxtwitter) API', vx: 'vxTwitter API'};
export const MAX_CUSTOM = 5;
const ID = /^custom-[a-z0-9]{1,24}$/;

/**
 * An https origin that may be read from, or null. Only a public hostname: no IP literal, no
 * localhost, no port, path, query or credentials, so a saved source cannot point the Worker inward.
 */
export function cleanBase(value) {
  let url;
  try { url = new URL(String(value ?? '').trim()); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return null;
  if (url.pathname !== '/' && url.pathname !== '') return null;
  const host = url.hostname.toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return null;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return null;
  return `https://${host}`;
}

/** Every source the console offers: the built-in ones, then the saved custom ones. */
export function allSources(setting) {
  const custom = (Array.isArray(setting?.custom) ? setting.custom : [])
    .filter((item) => ID.test(item?.id ?? '') && cleanBase(item.base) && STYLES[item.style])
    .slice(0, MAX_CUSTOM)
    .map((item) => ({id: item.id, label: String(item.label || cleanBase(item.base).slice(8)).slice(0, 60), base: cleanBase(item.base), style: item.style, custom: true}));
  return [...BUILT_IN_SOURCES, ...custom];
}

/** The source in use. An unknown or removed selection falls back to the default. */
export function activeSource(setting) {
  const sources = allSources(setting);
  return sources.find((item) => item.id === setting?.selected) ?? sources.find((item) => item.id === DEFAULT_SOURCE);
}

export const profileUrl = (source) => source.style === 'vx' ? `${source.base}/${X_HANDLE}` : `${source.base}/2/profile/${X_HANDLE}`;
export const statusesUrl = (source) => source.style === 'fx' ? `${source.base}/2/profile/${X_HANDLE}/statuses?count=20` : null;

/**
 * The counts from a profile answer, after checking it is Sammy's public account. Throws a short code
 * (profile_not_public, identity_mismatch) when it isn't.
 */
export function readProfile(source, body) {
  if (source.style === 'vx') {
    if (body?.protected !== false) throw new Error('profile_not_public');
    // vxTwitter sends the ID as a bare JSON number, which is past exact integers for this account, so
    // compare it at the same precision JSON.parse gave it: the same rounding of the same ID.
    if (String(body?.screen_name ?? '').toLowerCase() !== X_HANDLE || body?.id !== Number(X_ID)) throw new Error('identity_mismatch');
    return {followers: body.followers_count, following: body.following_count, posts: body.tweet_count};
  }
  const user = body?.user ?? {};
  if (body?.code !== 200 || user.protected !== false) throw new Error('profile_not_public');
  if (String(user.screen_name ?? '').toLowerCase() !== X_HANDLE || String(user.id ?? '') !== X_ID) throw new Error('identity_mismatch');
  return {followers: user.followers, following: user.following, posts: user.statuses};
}

/**
 * Reads the console's form for the X source section. Returns {value} to save, or {error}.
 * intent: select (radio `selected`), add (`label`, `base`, `style`), edit (`id` plus those), remove (`id`).
 */
export function readXSourceForm(form, saved = {}) {
  const custom = allSources(saved).filter((item) => item.custom).map(({id, label, base, style}) => ({id, label, base, style}));
  const intent = String(form.get('intent') ?? '');
  const field = (name) => String(form.get(name) ?? '').trim();
  const describe = () => {
    const base = cleanBase(field('base'));
    if (!base) return {error: 'The address is an https address with only a hostname, like https://embed.example.com.'};
    const style = field('style');
    if (!STYLES[style]) return {error: 'Choose which API the source speaks.'};
    const label = field('label').slice(0, 60) || base.slice(8);
    return {base, style, label};
  };
  if (intent === 'select') {
    const selected = field('selected');
    if (!allSources(saved).some((item) => item.id === selected)) return {error: 'That source isn’t in the list.'};
    return {value: {selected, custom}, message: `The site now reads X from ${allSources(saved).find((item) => item.id === selected).label}.`};
  }
  if (intent === 'add') {
    if (custom.length >= MAX_CUSTOM) return {error: `Up to ${MAX_CUSTOM} sources of your own.`};
    const described = describe();
    if (described.error) return described;
    if (allSources(saved).some((item) => item.base === described.base)) return {error: 'That address is already in the list.'};
    const id = `custom-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
    return {value: {selected: saved?.selected ?? DEFAULT_SOURCE, custom: [...custom, {id, ...described}]}, message: `Added ${described.label}. Choose it above to use it.`};
  }
  if (intent === 'edit' || intent === 'remove') {
    const id = field('id');
    const index = custom.findIndex((item) => item.id === id);
    if (index < 0) return {error: 'Only a source you added can be changed.'};
    if (intent === 'remove') {
      const selected = saved?.selected === id ? DEFAULT_SOURCE : (saved?.selected ?? DEFAULT_SOURCE);
      return {value: {selected, custom: custom.filter((item) => item.id !== id)}, message: saved?.selected === id ? `Removed it. The site reads X from ${BUILT_IN_SOURCES.find((item) => item.id === DEFAULT_SOURCE).label} again.` : 'Removed it.'};
    }
    const described = describe();
    if (described.error) return described;
    if (allSources(saved).some((item) => item.base === described.base && item.id !== id)) return {error: 'That address is already in the list.'};
    const next = custom.slice();
    next[index] = {id, ...described};
    return {value: {selected: saved?.selected ?? DEFAULT_SOURCE, custom: next}, message: `Saved ${described.label}.`};
  }
  return {error: 'That change wasn’t recognised.'};
}

/** The collector settings (tools/content-collectors.mjs reads them like process.env) for the source in use. */
export function xSourceSettings(setting) {
  const source = activeSource(setting);
  return {X_SOURCE_BASE: source.base, X_SOURCE_STYLE: source.style};
}
