import {getGoogleAccessToken} from './google-service-account.mjs';
const raw=process.env.GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON;
if(!raw){console.log('[gsc] GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON not configured; skipping.');process.exit(0)}
const siteUrl=process.env.GSC_SITE_URL||'https://akasammythepuppy.mellozone.site/';
const urls=['/','/about/','/work/','/community/','/schedule/','/live/','/connect/'].map(p=>new URL(p,'https://akasammythepuppy.mellozone.site').href);
const token=await getGoogleAccessToken(raw,['https://www.googleapis.com/auth/webmasters.readonly']);
for(const inspectionUrl of urls){
  const res=await fetch('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify({inspectionUrl,siteUrl,languageCode:'en-US'})});
  if(!res.ok){console.log(`::warning title=GSC inspection failed::${inspectionUrl} ${res.status} ${(await res.text()).slice(0,250)}`);continue}
  const data=await res.json(); const r=data?.inspectionResult?.indexStatusResult||{};
  const out={url:inspectionUrl,coverageState:r.coverageState,indexingState:r.indexingState,pageFetchState:r.pageFetchState,robotsTxtState:r.robotsTxtState,lastCrawlTime:r.lastCrawlTime,userCanonical:r.userCanonical,googleCanonical:r.googleCanonical,crawledAs:r.crawledAs};
  console.log(JSON.stringify(out));
  if(r.userCanonical&&r.googleCanonical&&r.userCanonical!==r.googleCanonical) console.log(`::warning title=Canonical mismatch::${inspectionUrl} user=${r.userCanonical} google=${r.googleCanonical}`);
  if(r.indexingState&&r.indexingState!=='INDEXING_ALLOWED') console.log(`::warning title=Indexing state::${inspectionUrl} ${r.indexingState}`);
}
