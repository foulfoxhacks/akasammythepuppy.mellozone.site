import {getGoogleAccessToken} from './google-service-account.mjs';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import { toolFetch } from './lib/http.mjs';

const raw=process.env.GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON;
const siteUrl=process.env.GSC_SITE_URL||'sc-domain:akasammythepuppy.me';
const canonicalOrigin='https://akasammythepuppy.me';
const reportDir='.reports/search-console';
const sitemap=await readFile(new URL('../public/sitemap.xml',import.meta.url),'utf8');
const urls=[...new Set([...sitemap.matchAll(/<loc>(https:\/\/akasammythepuppy\.me\/[^<]*)<\/loc>/g)].map((match)=>match[1]))]
  .filter((url)=>new URL(url).origin===canonicalOrigin);

const priorityUrls=[
  `${canonicalOrigin}/`,
  `${canonicalOrigin}/about/`,
  `${canonicalOrigin}/work/`,
  `${canonicalOrigin}/community/`,
  `${canonicalOrigin}/live/`,
  `${canonicalOrigin}/press/`,
  `${canonicalOrigin}/projects/`,
];

if(!urls.length) throw new Error('[gsc] sitemap.xml contains no canonical URLs to inspect');
if(process.env.GSC_DRY_RUN==='1'){
  console.log(`[gsc] dry run ${urls.length} canonical URL(s):\n${urls.join('\n')}`);
  process.exit(0);
}
if(!raw){console.log('[gsc] GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON not configured; skipping.');process.exit(0)}

await mkdir(reportDir,{recursive:true});
const token=await getGoogleAccessToken(raw,['https://www.googleapis.com/auth/webmasters.readonly']);
const authHeaders={authorization:`Bearer ${token}`,'content-type':'application/json'};

function classify(result){
  const coverage=String(result.coverageState||'').toLowerCase();
  const indexing=String(result.indexingState||'').toLowerCase();
  if(indexing&&indexing!=='indexing_allowed') return 'blocked';
  if(coverage.includes('unknown')) return 'unknown';
  if(coverage.includes('crawled')&&coverage.includes('not indexed')) return 'crawled_not_indexed';
  if(coverage.includes('discovered')&&coverage.includes('not indexed')) return 'discovered_not_indexed';
  if(coverage.includes('not indexed')) return 'not_indexed';
  if(coverage.includes('indexed')) return 'indexed';
  return 'other';
}

const inspections=[];
for(const inspectionUrl of urls){
  const res=await toolFetch('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',{
    method:'POST',
    headers:authHeaders,
    body:JSON.stringify({inspectionUrl,siteUrl,languageCode:'en-US'}),
  });
  if(!res.ok){
    const error=(await res.text()).slice(0,250);
    console.log(`::warning title=GSC inspection failed::${inspectionUrl} ${res.status} ${error}`);
    inspections.push({url:inspectionUrl,category:'inspection_failed',httpStatus:res.status,error});
    continue;
  }
  const data=await res.json();
  const r=data?.inspectionResult?.indexStatusResult||{};
  const out={
    url:inspectionUrl,
    category:classify(r),
    coverageState:r.coverageState||null,
    indexingState:r.indexingState||null,
    pageFetchState:r.pageFetchState||null,
    robotsTxtState:r.robotsTxtState||null,
    lastCrawlTime:r.lastCrawlTime||null,
    userCanonical:r.userCanonical||null,
    googleCanonical:r.googleCanonical||null,
    crawledAs:r.crawledAs||null,
  };
  inspections.push(out);
  console.log(JSON.stringify(out));
  if(r.userCanonical&&r.userCanonical!==inspectionUrl) console.log(`::warning title=User canonical mismatch::${inspectionUrl} user=${r.userCanonical}`);
  if(r.googleCanonical&&r.googleCanonical!==inspectionUrl) console.log(`::warning title=Google canonical mismatch::${inspectionUrl} google=${r.googleCanonical}`);
  if(r.indexingState&&r.indexingState!=='INDEXING_ALLOWED') console.log(`::warning title=Indexing state::${inspectionUrl} ${r.indexingState}`);
  if(r.pageFetchState&&r.pageFetchState!=='SUCCESSFUL') console.log(`::warning title=Page fetch state::${inspectionUrl} ${r.pageFetchState}`);
  if(r.robotsTxtState&&r.robotsTxtState!=='ALLOWED') console.log(`::warning title=Robots state::${inspectionUrl} ${r.robotsTxtState}`);
}

const today=new Date();
const end=new Date(today); end.setUTCDate(end.getUTCDate()-2);
const start=new Date(end); start.setUTCDate(start.getUTCDate()-27);
const iso=(date)=>date.toISOString().slice(0,10);
const encodedSite=encodeURIComponent(siteUrl);
const analyticsEndpoint=`https://www.googleapis.com/webmasters/v3/sites/${encodedSite}/searchAnalytics/query`;

async function searchAnalytics(body){
  const res=await toolFetch(analyticsEndpoint,{method:'POST',headers:authHeaders,body:JSON.stringify(body)});
  if(!res.ok){
    const message=(await res.text()).slice(0,500);
    console.log(`::warning title=GSC Search Analytics failed::${res.status} ${message}`);
    return [];
  }
  return (await res.json()).rows||[];
}

const dailyRows=await searchAnalytics({startDate:iso(start),endDate:iso(end),dimensions:['date'],rowLimit:25000,dataState:'final'});
const topPageRows=await searchAnalytics({startDate:iso(start),endDate:iso(end),dimensions:['page'],rowLimit:10,dataState:'final'});
const daily=dailyRows.map((row)=>({date:row.keys?.[0]||'',clicks:Number(row.clicks||0),impressions:Number(row.impressions||0),ctr:Number(row.ctr||0),position:Number(row.position||0)})).sort((a,b)=>a.date.localeCompare(b.date));
const totals=daily.reduce((acc,row)=>{acc.clicks+=row.clicks;acc.impressions+=row.impressions;acc.positionWeighted+=row.position*row.impressions;return acc;},{clicks:0,impressions:0,positionWeighted:0});
const totalCtr=totals.impressions?totals.clicks/totals.impressions:0;
const averagePosition=totals.impressions?totals.positionWeighted/totals.impressions:0;
const counts={};
for(const item of inspections) counts[item.category]=(counts[item.category]||0)+1;
const canonicalMismatches=inspections.filter((item)=>(item.userCanonical&&item.userCanonical!==item.url)||(item.googleCanonical&&item.googleCanonical!==item.url));
const esc=(value)=>String(value??'').replaceAll('|','\\|');
const fmt=(value,digits=0)=>Number(value||0).toLocaleString('en-US',{maximumFractionDigits:digits});
const pct=(value)=>`${(Number(value||0)*100).toFixed(2)}%`;

let md='# Search Console daily health report\n\n';
md+=`**Property:** \`${siteUrl}\`  \n**Sitemap URLs inspected:** ${urls.length}  \n**Search performance window:** ${iso(start)} to ${iso(end)}\n\n`;
md+='## Indexing overview\n\n| State | URLs |\n|---|---:|\n';
for(const key of ['indexed','discovered_not_indexed','crawled_not_indexed','unknown','not_indexed','blocked','other','inspection_failed']) if(counts[key]) md+=`| ${key.replaceAll('_',' ')} | ${counts[key]} |\n`;
md+='\n## Priority URLs\n\n| URL | State | Coverage | Last crawl | Google canonical |\n|---|---|---|---|---|\n';
for(const url of priorityUrls){const item=inspections.find((candidate)=>candidate.url===url);md+=`| ${url.replace(canonicalOrigin,'')} | ${esc(item?.category||'not in sitemap')} | ${esc(item?.coverageState||'')} | ${esc(item?.lastCrawlTime||'')} | ${esc(item?.googleCanonical||'')} |\n`;}
md+='\n## Organic search performance\n\n';
md+=`- **Clicks:** ${fmt(totals.clicks)}\n- **Impressions:** ${fmt(totals.impressions)}\n- **CTR:** ${pct(totalCtr)}\n- **Impression-weighted average position:** ${averagePosition?averagePosition.toFixed(2):'n/a'}\n\n`;
md+='### Top pages by Google Search clicks\n\n| Page | Clicks | Impressions | CTR | Position |\n|---|---:|---:|---:|---:|\n';
for(const row of topPageRows) md+=`| ${esc(String(row.keys?.[0]||'').replace(canonicalOrigin,''))} | ${fmt(row.clicks)} | ${fmt(row.impressions)} | ${pct(row.ctr)} | ${Number(row.position||0).toFixed(2)} |\n`;
if(canonicalMismatches.length){md+='\n## Canonical warnings\n\n';for(const item of canonicalMismatches) md+=`- ${item.url}: user=${item.userCanonical||'n/a'}, Google=${item.googleCanonical||'n/a'}\n`;}

const csv=['date,clicks,impressions,ctr,position',...daily.map((row)=>[row.date,row.clicks,row.impressions,row.ctr,row.position].join(','))].join('\n')+'\n';
function svgLineChart(rows){
  const width=1200,height=560,padL=80,padR=40,padT=80,padB=65,gap=55,plotW=width-padL-padR,panelH=(height-padT-padB-gap)/2;
  const values=(key)=>rows.map((row)=>Number(row[key]||0));
  const pathFor=(key,yTop)=>{const max=Math.max(1,...values(key));return rows.map((row,index)=>{const x=padL+(rows.length<=1?plotW/2:index*plotW/(rows.length-1));const y=yTop+panelH-(Number(row[key]||0)/max)*panelH;return `${index?'L':'M'}${x.toFixed(1)},${y.toFixed(1)}`;}).join(' ');};
  const maxClicks=Math.max(1,...values('clicks')),maxImpressions=Math.max(1,...values('impressions')),startLabel=rows[0]?.date||iso(start),endLabel=rows.at(-1)?.date||iso(end);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#fff"/><text x="${padL}" y="38" font-family="Arial,sans-serif" font-size="24" font-weight="700">Google Search performance, 28-day window</text><text x="${padL}" y="62" font-family="Arial,sans-serif" font-size="14">${startLabel} to ${endLabel}</text><text x="${padL}" y="${padT-10}" font-family="Arial,sans-serif" font-size="15" font-weight="700">Clicks (max ${maxClicks})</text><line x1="${padL}" y1="${padT+panelH}" x2="${width-padR}" y2="${padT+panelH}" stroke="#999"/><path d="${pathFor('clicks',padT)}" fill="none" stroke="#222" stroke-width="3"/><text x="${padL}" y="${padT+panelH+gap-10}" font-family="Arial,sans-serif" font-size="15" font-weight="700">Impressions (max ${maxImpressions})</text><line x1="${padL}" y1="${padT+panelH+gap+panelH}" x2="${width-padR}" y2="${padT+panelH+gap+panelH}" stroke="#999"/><path d="${pathFor('impressions',padT+panelH+gap)}" fill="none" stroke="#222" stroke-width="3"/><text x="${padL}" y="${height-20}" font-family="Arial,sans-serif" font-size="13">${startLabel}</text><text x="${width-padR}" y="${height-20}" text-anchor="end" font-family="Arial,sans-serif" font-size="13">${endLabel}</text></svg>\n`;
}
await writeFile(`${reportDir}/report.md`,md);
await writeFile(`${reportDir}/indexing.json`,JSON.stringify({generatedAt:new Date().toISOString(),siteUrl,counts,inspections},null,2)+'\n');
await writeFile(`${reportDir}/search-performance.csv`,csv);
await writeFile(`${reportDir}/search-performance.json`,JSON.stringify({generatedAt:new Date().toISOString(),startDate:iso(start),endDate:iso(end),totals:{clicks:totals.clicks,impressions:totals.impressions,ctr:totalCtr,averagePosition},daily,topPages:topPageRows},null,2)+'\n');
await writeFile(`${reportDir}/search-performance.svg`,svgLineChart(daily));
console.log(`\n[gsc] report written to ${reportDir}/report.md`);
