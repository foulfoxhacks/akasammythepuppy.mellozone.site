import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';

// LIGHTHOUSE_REPORT_DIR lets the regression test point the script at fixtures instead of the
// real report directory.
const outDir=process.env.LIGHTHOUSE_REPORT_DIR||'.reports/lighthouse';
const rawDir=`${outDir}/raw`;
await mkdir(outDir,{recursive:true});

// The weekly report has to be able to fail, or a regression produces a tidy table and no signal.
// MIN_SCORE matches the pre-deploy bar in tools/test-lighthouse.mjs so the two cannot disagree.
const MIN_SCORE=Number(process.env.LIGHTHOUSE_MIN_SCORE||90);
const CATEGORIES=[['performance','Performance'],['accessibility','Accessibility'],['best-practices','Best practices'],['seo','SEO']];

const files=(await readdir(rawDir)).filter((file)=>file.endsWith('.json')).sort();
if(!files.length) throw new Error('No Lighthouse JSON reports found');

const problems=[];
const rows=[];
for(const file of files){
  const report=JSON.parse(await readFile(path.join(rawDir,file),'utf8'));
  const categories=report.categories||{};
  const audits=report.audits||{};
  const url=report.finalDisplayedUrl||report.finalUrl||report.requestedUrl||file;
  // A missing category is not a zero. Reporting it as 0 turns "Lighthouse could not measure this
  // page" into "this page scores 0", which reads like a site problem and hides the real one.
  const score=(name)=>{
    const raw=categories[name]?.score;
    return raw===null||raw===undefined?null:Math.round(Number(raw)*100);
  };
  if(report.runtimeError?.code) problems.push(`${url}: Lighthouse runtime error ${report.runtimeError.code} — ${report.runtimeError.message||'no message'}`);
  for(const [key,label] of CATEGORIES){
    const value=score(key);
    if(value===null) problems.push(`${url}: ${label} was not measured`);
    else if(value<MIN_SCORE) problems.push(`${url}: ${label} ${value} is below the ${MIN_SCORE} threshold`);
  }
  rows.push({
    slug:file.replace(/\.json$/,''),
    url,
    performance:score('performance'),
    accessibility:score('accessibility'),
    bestPractices:score('best-practices'),
    seo:score('seo'),
    fcp:audits['first-contentful-paint']?.displayValue||'',
    lcp:audits['largest-contentful-paint']?.displayValue||'',
    tbt:audits['total-blocking-time']?.displayValue||'',
    cls:audits['cumulative-layout-shift']?.displayValue||'',
    speedIndex:audits['speed-index']?.displayValue||'',
    transferSize:audits['total-byte-weight']?.displayValue||'',
  });
}

const esc=(value)=>String(value??'').replaceAll('|','\\|');
const show=(value)=>value===null?'not measured':String(value);
let md='# Lighthouse site health report\n\n';
md+=`Generated: ${new Date().toISOString()}\n\n`;
md+=problems.length
  ? `**${problems.length} problem(s) found.** Threshold: every category at or above ${MIN_SCORE}.\n\n${problems.map((problem)=>`- ${problem}`).join('\n')}\n\n`
  : `All ${rows.length} page(s) at or above ${MIN_SCORE} in every category.\n\n`;
md+='## Category scores\n\n';
md+='| Page | Performance | Accessibility | Best practices | SEO |\n|---|---:|---:|---:|---:|\n';
for(const row of rows) md+=`| ${esc(row.url)} | ${show(row.performance)} | ${show(row.accessibility)} | ${show(row.bestPractices)} | ${show(row.seo)} |\n`;
md+='\n## Core lab metrics\n\n';
md+='| Page | FCP | LCP | TBT | CLS | Speed index | Transfer size |\n|---|---:|---:|---:|---:|---:|---:|\n';
for(const row of rows) md+=`| ${esc(row.url)} | ${esc(row.fcp)} | ${esc(row.lcp)} | ${esc(row.tbt)} | ${esc(row.cls)} | ${esc(row.speedIndex)} | ${esc(row.transferSize)} |\n`;

const csv=['url,performance,accessibility,best_practices,seo,fcp,lcp,tbt,cls,speed_index,transfer_size'];
for(const row of rows){
  const quote=(value)=>`"${String(value??'').replaceAll('"','""')}"`;
  csv.push([row.url,row.performance,row.accessibility,row.bestPractices,row.seo,row.fcp,row.lcp,row.tbt,row.cls,row.speedIndex,row.transferSize].map(quote).join(','));
}

function makeSvg(data){
  const width=1200,rowH=64,left=300,right=50,top=90,bottom=50;
  const height=top+bottom+rowH*data.length;
  const plotW=width-left-right;
  const metrics=[['performance','Perf'],['accessibility','A11y'],['bestPractices','Best'],['seo','SEO']];
  const barH=10,gap=4;
  const safe=(text)=>String(text).replace(/[&<>]/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  let svg=`<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#fff"/><text x="40" y="38" font-family="Arial,sans-serif" font-size="24" font-weight="700">Lighthouse category scores</text><text x="40" y="62" font-family="Arial,sans-serif" font-size="14">Weekly lab snapshot. Scores range from 0 to 100.</text>`;
  for(let tick=0;tick<=100;tick+=25){const x=left+(tick/100)*plotW;svg+=`<line x1="${x}" y1="${top-20}" x2="${x}" y2="${height-bottom}" stroke="#ddd"/><text x="${x}" y="${top-28}" text-anchor="middle" font-family="Arial,sans-serif" font-size="12">${tick}</text>`;}
  data.forEach((row,index)=>{
    const y=top+index*rowH;
    const label=new URL(row.url).pathname||'/';
    svg+=`<text x="40" y="${y+24}" font-family="Arial,sans-serif" font-size="14" font-weight="700">${safe(label)}</text>`;
    metrics.forEach(([key,labelName],metricIndex)=>{
      const by=y+metricIndex*(barH+gap);
      const score=row[key]===null?0:Number(row[key]);
      const caption=row[key]===null?'n/a':String(score);
      svg+=`<rect x="${left}" y="${by}" width="${(score/100)*plotW}" height="${barH}" fill="#222"/><text x="${left-10}" y="${by+9}" text-anchor="end" font-family="Arial,sans-serif" font-size="10">${labelName}</text><text x="${left+(score/100)*plotW+6}" y="${by+9}" font-family="Arial,sans-serif" font-size="10">${caption}</text>`;
    });
  });
  svg+='</svg>\n';
  return svg;
}

await writeFile(`${outDir}/report.md`,md);
await writeFile(`${outDir}/summary.csv`,csv.join('\n')+'\n');
await writeFile(`${outDir}/summary.json`,JSON.stringify({generatedAt:new Date().toISOString(),rows},null,2)+'\n');
await writeFile(`${outDir}/scores.svg`,makeSvg(rows));
console.log(`[lighthouse] summarized ${rows.length} page(s)`);
if(problems.length){
  for(const problem of problems) console.error(`FAIL ${problem}`);
  console.error(`[lighthouse] ${problems.length} problem(s); threshold is ${MIN_SCORE} per category`);
  process.exitCode=1;
}
