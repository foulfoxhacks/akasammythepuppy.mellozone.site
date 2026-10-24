// Read-only public-repository review. Evidence stays private to the local build;
// publishing reviewed prose/dates is a separate, explicit editorial change.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
const repositories = {
  'seo-index-variscripts':'SEO-INDEX-VariScripts',
  pearconnect:'PearConnect-Song-Requests',
  tikcord:'TikCord-Presence',
  unitycord:'UnityCord-Presence',
  'rank-math-nextjs':'Rank-Math-for-NextJS'
};
const gh = process.platform === 'win32' ? 'C:/Program Files/GitHub CLI/gh.exe' : 'gh';
const api = endpoint => JSON.parse(execFileSync(gh,['api',endpoint],{encoding:'utf8',maxBuffer:12*1024*1024}));
const root = new URL('../.astro/project-review/',import.meta.url);
await fs.mkdir(root,{recursive:true});
for(const [slug,name] of Object.entries(repositories)) {
  const endpoint=`repos/foulfoxhacks/${name}`;
  const repo=api(endpoint);
  if(repo.private) throw Error(`${name} is not public; do not publish its contents`);
  const commit=api(`${endpoint}/commits/${repo.default_branch}`);
  const readme=api(`${endpoint}/readme?ref=${commit.sha}`);
  const tree=api(`${endpoint}/git/trees/${commit.sha}?recursive=1`);
  if(tree.truncated) throw Error(`${name}: incomplete source inventory`);
  const releases=api(`${endpoint}/releases?per_page=5`).filter(r=>!r.draft).map(r=>({tag:r.tag_name,url:r.html_url,date:r.published_at,prerelease:r.prerelease,body:r.body}));
  const files=tree.tree.filter(e=>e.type==='blob').map(e=>e.path);
  const evidence={reviewedAt:new Date().toISOString(),slug,name,url:repo.html_url,description:repo.description,archived:repo.archived,fork:repo.fork,license:repo.license,defaultBranch:repo.default_branch,commit:commit.sha,commitDate:commit.commit.committer.date,readmePath:readme.path,readme:Buffer.from(readme.content,'base64').toString('utf8'),releases,files};
  await fs.writeFile(new URL(`${slug}.json`,root),JSON.stringify(evidence,null,2));
  console.log(JSON.stringify({slug,commit:commit.sha,license:repo.license?.spdx_id,releases:releases.map(r=>({tag:r.tag,date:r.date,prerelease:r.prerelease})),docs:files.filter(f=>/readme|license|changelog|install|docs\//i.test(f)).slice(0,55),images:files.filter(f=>/\.(png|jpg|webp|gif)$/i.test(f)).slice(0,25)}));
}
