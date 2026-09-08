// Approved profile destinations. Metric definitions are shared by build and browser.
const account = (id, name, handle, url, code, metrics, access) => ({id, name, handle, url, code, metrics, access});
const metric = (key, label, note = 'Account total at the time checked') => ({key, label, note});
const followers = metric('followers', 'Followers');
const following = metric('following', 'Following');
const sample = (key, label) => metric(key, label, 'Lifetime counts on a sample of recent posts; not a 30-day total');
export const PLATFORMS = [
  account('instagram','Instagram','@akasammythepuppy','https://www.instagram.com/akasammythepuppy','IG',[followers,following,metric('posts','Posts'),sample('sampleLikes','Sample likes'),sample('averageLikes','Average likes'),sample('averageComments','Average comments')],'Official Instagram API. Likes cover the labeled recent-post sample, not every post on the account.'),
  account('tiktok','TikTok','@akasammythepuppy','https://www.tiktok.com/@akasammythepuppy','TT',[followers,following,metric('posts','Public videos'),metric('likes','Lifetime likes'),sample('averageViews','Average video views'),sample('averageLikes','Average likes'),sample('averageComments','Average comments')],'Official TikTok Display API. Account statistics and video metrics require different authorization scopes.'),
  account('youtube','YouTube','@akasammythepuppy','https://www.youtube.com/@akasammythepuppy','YT',[metric('followers','Subscribers','Public subscriber total, rounded down by YouTube'),metric('posts','Public videos'),metric('views','Lifetime channel views')],'YouTube Data API public totals are fetched separately and are not included in combined totals. Owner-only watch time, reach and demographics need separate authorization.'),
  account('twitch','Twitch','@akasammythepuppy','https://www.twitch.tv/akasammythepuppy','TW',[followers,metric('viewers','Live viewers','Concurrent viewers when checked; zero means the channel was offline or had no viewers')],'DecAPI public counters refresh through Social Poller on a five-minute schedule. Upstream caching can add delay. This is not instantaneous analytics; the existing authorized stream connection remains available.'),
  account('bluesky','Bluesky','@akasammythepuppy.me','https://bsky.app/profile/akasammythepuppy.me','BS',[followers,metric('posts','Posts'),metric('following','Following')],'Public Bluesky profile API; no private audience analytics.'),
  account('x','X','@akasammythepup','https://x.com/akasammythepup','X',[followers,following,metric('posts','Posts')],'Public X counts for this enrolled profile are collected through FxEmbed on a bounded schedule. These are cached third-party snapshots, not private analytics or paid X API reads.'),
  account('github','GitHub','@foulfoxhacks','https://github.com/foulfoxhacks','GH',[followers,metric('repositories','Public repositories'),following,metric('stars','Public repository stars','Sum of stars on public repositories owned by this account; not likes or unique people')],'Public GitHub API; repository stars are not audience counts.'),
];
export const OTHER_PROFILES = [
  ['Kick','https://kick.com/akasammythepuppy','Read-only channel connection; follower totals are not returned by the current connector.'],
  ['Facebook','https://www.facebook.com/akasammythepuppy','Personal profile; Facebook Page analytics do not apply.'],
  ['TikTok · AlphaPupSammy','https://www.tiktok.com/@alphapupsammy','Separate account; its own authorization is required.'],
  ['Reddit','https://www.reddit.com/user/LuvzFurrz01998/','Audience analytics are not connected.'],
  ['VRChat','https://vrchat.com/home/user/usr_bd9e07ff-9706-42ca-9715-1cb5a76e3c72','Profile destination; private friends are not public audience metrics.'],
  ['Steam','https://steamcommunity.com/id/akasammythepuppy/','Profile destination; gaming activity is not an audience total.'],
  ['PlayStation','https://profile.playstation.com/itscutiesammyowo','Profile destination; private friends are not public audience metrics.'],
  ['Spotify','https://open.spotify.com/user/2z4kruowiuhpf3w0vvhmhdpoz','Listener profile, not an artist page; monthly listeners do not apply.'],
];
// Separate from the seven automated collectors: owner exports can fill these.
export const KIT_PLATFORMS = [...PLATFORMS,
  account('facebook','Facebook','@akasammythepuppy','https://www.facebook.com/akasammythepuppy','FB',[followers],'Personal profile, not a Facebook Page. No supported personal-profile analytics grant is connected; Page likes and Page Insights do not apply.'),
  account('kick','Kick','@akasammythepuppy','https://kick.com/akasammythepuppy','KI',[followers,metric('viewers','Live viewers','Concurrent viewers at observation')],'The read-only Kick channel connector reports live viewers. Follower totals are unavailable from this connector; paid subscriptions are not treated as followers.'),
  account('reddit','Reddit','@luvzFurrz01998','https://www.reddit.com/user/LuvzFurrz01998/','RE',[metric('karma','Karma','Platform reputation score; not followers, likes, or unique people')],'Owner-exported karma can be published through Social Poller. It is excluded from the follower/subscriber audience total.'),
];
export const AUDIENCE_PLATFORM_COUNT=KIT_PLATFORMS.filter(p=>p.id!=='youtube'&&p.metrics.some(m=>m.key==='followers')).length;
export const REPORT_METRICS={periodViews:'Views',reach:'Accounts reached',impressions:'Impressions',engagements:'Interactions',watchSeconds:'Watch time (seconds)',linkClicks:'Link clicks',shares:'Shares',saves:'Saves'};
export const MAX_AGE = 6 * 60 * 60 * 1000;
export const DEMOGRAPHICS = [['age','Age groups'],['gender','Gender'],['country','Countries']];
export const numberValue = value => (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))) && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
export const formatNumber = value => numberValue(value) === null ? '—' : new Intl.NumberFormat('en-US', {maximumFractionDigits:1}).format(Number(value));
export const formatDate = value => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(new Date(value)) + ' UTC' : 'Not available yet';
export const fresh = (value, now = Date.now()) => numberValue(value?.value) !== null && Number.isFinite(Date.parse(value?.sampledAt)) && now - Date.parse(value.sampledAt) >= 0 && now - Date.parse(value.sampledAt) <= (value.source?.kind==='third_party_api'?600000:MAX_AGE) && value.current === true;
export const sourceLabel = value => value?.source?.kind==='third_party_api'?'Third-party public counter (cached)':value?.source?.kind==='owner_export'?'Owner-supplied snapshot':value?.value!=null?'Connected snapshot':'Source not available';
export const reportMetrics=source=>Object.entries(REPORT_METRICS).filter(([key])=>numberValue(source?.metrics?.[key]?.value)!==null).map(([key,label])=>({key,label,metric:source.metrics[key]}));
export function historyMetrics(definition,source) {
  return [...definition.metrics,...reportMetrics(source).filter(m=>!definition.metrics.some(d=>d.key===m.key)).map(m=>({key:m.key,label:m.label+' · Reported period'}))].map(m=>({...m,available:numberValue(source?.metrics?.[m.key]?.value)!==null&&Boolean(source?.metrics?.[m.key]?.sampledAt)})).sort((a,b)=>Number(b.available)-Number(a.available));
}
export function audience(snapshot, now = Date.now()) {
  const values = KIT_PLATFORMS.filter(p=>p.id!=='youtube').map(p => snapshot?.platforms?.[p.id]?.metrics?.followers).filter(m => fresh(m,now));
  return {value:values.length ? values.reduce((sum,m)=>sum + Number(m.value),0) : null, count:values.length};
}
// Keep raw available numbers separate from comparable current bar values.
// A failed refresh must not erase a dated number or turn another metric into followers.
export function audienceBreakdown(snapshot, now = Date.now()) {
  const rows = KIT_PLATFORMS.filter(p=>p.metrics.some(m=>m.key==='followers')).map(p=>{
    const metric=snapshot?.platforms?.[p.id]?.metrics?.followers;
    const age=now-Date.parse(metric?.sampledAt),known=numberValue(metric?.value)!==null&&Number.isFinite(age)&&age>=0&&(p.id!=='youtube'||age<=30*86400000);
    const value=known?Number(metric.value):null,barValue=p.id!=='youtube'&&fresh(metric,now)?Number(metric.value):null;
    const supplementKey={tiktok:'averageViews',kick:'viewers'}[p.id];
    const supplement=snapshot?.platforms?.[p.id]?.metrics?.[supplementKey];
    const supplemental=supplementKey&&fresh(supplement,now)?`${p.metrics.find(m=>m.key===supplementKey).label}: ${formatNumber(supplement.value)}${supplementKey==='averageViews'?` · ${supplement.sampleSize??'Unknown'} videos sampled`:''} · ${sourceLabel(supplement)} · ${formatDate(supplement.sampledAt)}`:null;
    const missing={tiktok:'Follower totals require TikTok account-statistics authorization.',facebook:'Personal profile; Facebook Page analytics do not apply.',kick:'The connected channel API does not return follower totals.'};
    return {id:p.id,name:p.name,label:p.id==='youtube'?'Subscribers':'Followers',value,barValue,supplemental,
      observedAt:metric?.sampledAt||null,source:sourceLabel(metric),precision:metric?.precision||null,
      state:(p.id==='youtube'?'Subscribers · ':'')+(fresh(metric,now)?'Current snapshot':known?'Older snapshot':'Unavailable')+(p.id==='youtube'?' · Excluded from combined totals':!known&&missing[p.id]?` · ${missing[p.id]}`:'')};
  });
  return {rows,max:Math.max(1,...rows.map(r=>r.barValue??0))};
}
export function status(source, now = Date.now(), expected = Object.keys(source?.metrics || {}).length) {
  const values = Array.isArray(expected)?expected.map(m=>source?.metrics?.[m.key]):Object.values(source?.metrics || {});
  const available = values.filter(m => numberValue(m?.value) !== null);
  const current = available.filter(m => fresh(m,now));
  if (current.length) return current.length === (Array.isArray(expected)?expected.length:expected) ? 'Updated snapshot' : 'Partial metrics';
  return available.length ? 'Older snapshot' : source?.checkedAt ? 'Metrics unavailable' : 'Not connected';
}

// An independently refreshed public profile must not make older imported
// Instagram/TikTok fields replace newer counts already rendered by the build.
export function mergeSnapshot(previous, next) {
  const older=Date.parse(next.generatedAt)<Date.parse(previous.generatedAt);
  const merged=structuredClone(older?previous:next);
  delete merged.platforms?.linkedin;
  if(older)return merged;
  for(const p of KIT_PLATFORMS) {
    const before=previous.platforms?.[p.id],after=merged.platforms?.[p.id];
    if(before&&!after){merged.platforms[p.id]=structuredClone(before);continue;}
    if(!before||!after||after.withheld===true)continue;
    if(Date.parse(before.checkedAt)>Date.parse(after.checkedAt)) {merged.platforms[p.id]=structuredClone(before);continue;}
    for(const [key,value] of Object.entries(before.metrics||{})) {
      const later=after.metrics?.[key];
      if(value.sampledAt&&(!later?.sampledAt||Date.parse(value.sampledAt)>Date.parse(later.sampledAt)))after.metrics[key]=structuredClone(value);
    }
    for(const [key,value] of Object.entries(before.demographics||{})) {
      const later=after.demographics?.[key];
      if(value.sampledAt&&(!later?.sampledAt||Date.parse(value.sampledAt)>Date.parse(later.sampledAt))) {
        after.demographics||={};after.demographics[key]=structuredClone(value);
      }
    }
  }
  return merged;
}
