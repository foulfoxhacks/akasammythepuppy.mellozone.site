#!/usr/bin/env python3
"""Dependency-free static SEO/accessibility/llms/regression audit for Sammy creator site V18."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
import json, re, xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[1]
BASE="https://akasammythepuppy.mellozone.site"
INDEXABLE={
  "index.html":("index.md","/"),
  "about/index.html":("about.md","/about/"),
  "work/index.html":("work.md","/work/"),
  "community/index.html":("community.md","/community/"),
  "schedule/index.html":("schedule.md","/schedule/"),
  "connect/index.html":("connect.md","/connect/"),
  "live/index.html":("live.md","/live/"),
}
CANONICAL_FILES=[ROOT/k for k in INDEXABLE]+[ROOT/'404.html']
class P(HTMLParser):
  def __init__(self):
    super().__init__(convert_charrefs=True); self.title=[]; self.it=False; self.headings={f'h{i}':[] for i in range(1,7)}; self.h=None; self.ht=[]; self.metas=[]; self.links=[]; self.images=[]; self.sources=[]; self.canon=[]; self.headlinks=[]; self.lang=None; self.foot=0; self.text=[]; self.in_script=False; self.in_style=False; self.inline_styles=[]
  def handle_starttag(self,t,a):
    d=dict(a)
    if 'style' in d: self.inline_styles.append((t,d.get('style')))
    if t=='html': self.lang=d.get('lang')
    if t=='title': self.it=True
    if t in self.headings: self.h=t; self.ht=[]
    if t=='meta': self.metas.append(d)
    if t=='a': self.links.append(d)
    if t=='img': self.images.append(d)
    if t=='source': self.sources.append(d)
    if t=='footer': self.foot+=1
    if t=='script': self.in_script=True
    if t=='style': self.in_style=True
    if t=='link':
      self.headlinks.append(d); rel=(d.get('rel') or '').split()
      if 'canonical' in rel: self.canon.append(d.get('href'))
  def handle_endtag(self,t):
    if t=='title': self.it=False
    if t=='script': self.in_script=False
    if t=='style': self.in_style=False
    if self.h==t: self.headings[t].append(' '.join(''.join(self.ht).split())); self.h=None; self.ht=[]
  def handle_data(self,d):
    if self.it: self.title.append(d)
    if self.h: self.ht.append(d)
    if not self.in_script and not self.in_style: self.text.append(d)
def mval(p,k,v):
  for x in p.metas:
    if x.get(k)==v:return x.get('content')
def rels(p,r): return [x for x in p.headlinks if r in (x.get('rel') or '').split()]
def parse(path): p=P(); p.feed(path.read_text(encoding='utf-8')); return p
def relname(path): return path.relative_to(ROOT).as_posix()
def target_exists(href):
  if href.startswith('/'):
    q=href.split('#',1)[0].split('?',1)[0]
    if q=='/': return (ROOT/'index.html').exists()
    p=ROOT/q.lstrip('/')
    if q.endswith('/'): p=p/'index.html'
    return p.exists()
  q=href.split('#',1)[0].split('?',1)[0]
  return (ROOT/q).exists()
failed=False
footers=[]
for path in CANONICAL_FILES:
  p=parse(path); name=relname(path); errs=[]; html=path.read_text(encoding='utf-8')
  title=' '.join(''.join(p.title).split())
  if not title: errs.append('missing title')
  if not p.lang: errs.append('missing lang')
  if not mval(p,'name','description'): errs.append('missing description')
  if name!='404.html' and len(p.canon)!=1: errs.append(f'expected 1 canonical, got {len(p.canon)}')
  if len(p.headings['h1'])!=1: errs.append(f'expected 1 H1, got {len(p.headings["h1"])}')
  if p.foot!=1: errs.append(f'expected 1 footer, got {p.foot}')
  for i,img in enumerate(p.images,1):
    if 'alt' not in img: errs.append(f'image {i} missing alt attribute')
    src=img.get('src','')
    if src.startswith('/') and not target_exists(src): errs.append(f'image {i} missing asset {src}')
    for candidate in img.get('srcset','').split(','):
      candidate_src=candidate.strip().split(' ',1)[0]
      if candidate_src.startswith('/') and not target_exists(candidate_src): errs.append(f'image {i} missing srcset asset {candidate_src}')
  for i,source in enumerate(p.sources,1):
    for candidate in source.get('srcset','').split(','):
      src=candidate.strip().split(' ',1)[0]
      if src.startswith('assets/'): errs.append(f'source {i} must use root-relative asset URL: {src}')
      if src.startswith('/') and not target_exists(src): errs.append(f'source {i} missing asset {src}')
  if p.inline_styles: errs.append(f'inline style attributes forbidden: {len(p.inline_styles)}')
  if html.count('https://www.clarity.ms/tag/y7m4r2kc59')!=1: errs.append('expected one direct Clarity loader')
  if 'googletagmanager.com' in html or 'GTM-WTGQCKMT' in html: errs.append('obsolete Clarity-only GTM container still present')
  if html.count('https://connect.facebook.net/en_US/fbevents.js')!=1: errs.append('expected one browser Meta Pixel loader')
  if name=='404.html' and 'isTrackingOptOut' not in html: errs.append('404 analytics missing GPC/DNT guard')
  if name=='index.html':
    if len(p.headings['h2'])!=6: errs.append(f'homepage expected 6 H2, got {len(p.headings["h2"])}')
    words=re.findall(r"\b[\w’'-]+\b",' '.join(p.text))
    if len(words)<1000: errs.append(f'homepage static word count too low for V17 target: {len(words)}')
    for marker in ['y7m4r2kc59','1366628518782776','https://www.linkedin.com/in/foulfoxhacks/']:
      if marker not in html: errs.append(f'missing analytics marker {marker}')
    if 'site-logo-96.webp" alt=""' in html: errs.append('homepage still has empty site-logo alt')
  if name=='connect/index.html':
    for marker in ['id="professional"','682 Deer Lane Extension','Rochester, Pennsylvania 15074','+1 (614) 924-0610','https://www.linkedin.com/in/foulfoxhacks/','PostalAddress']:
      if marker not in html: errs.append(f'connect page missing professional/local marker {marker}')
    if 'connect.html</code>' in html: errs.append('connect page still displays legacy .html canonical')
  if name in INDEXABLE:
    md,route=INDEXABLE[name]
    expected=f'{BASE}/{md}'
    alts=[x for x in rels(p,'alternate') if x.get('type')=='text/markdown']
    if not any(x.get('href')==expected for x in alts): errs.append(f'missing markdown alternate {expected}')
    expected_canonical=BASE+route
    if p.canon and p.canon[0]!=expected_canonical: errs.append(f'canonical mismatch {p.canon[0]} != {expected_canonical}')
    if name!='index.html':
      primary=re.search(r'<nav aria-label="Primary navigation"[\s\S]*?</nav>',html,re.I)
      if not primary: errs.append('missing primary navigation')
      else:
        for nav_route in ['/','/about/','/work/','/community/','/schedule/','/live/','/connect/']:
          if f'href="{nav_route}"' not in primary.group(0): errs.append(f'primary navigation missing {nav_route}')
        if primary.group(0).count('aria-current="page"')!=1: errs.append('primary navigation needs exactly one current page')
  for link in p.links:
    href=link.get('href','')
    if not href: errs.append('link missing href'); continue
    if href.startswith(('#','mailto:','tel:','http://','https://')): continue
    if '.html' in href and name!='404.html': errs.append(f'canonical page still links to .html URL: {href}')
    if not target_exists(href): errs.append(f'missing internal target {href}')
  if name!='404.html':
    s=path.read_text(encoding='utf-8'); mm=re.search(r'<footer\b[\s\S]*?</footer>',s,re.I); footers.append(re.sub(r'\s+',' ',mm.group(0)).strip() if mm else '')
  print(f'\n{name}: {title}')
  print('  headings:',', '.join(f'{k.upper()}={len(v)}' for k,v in p.headings.items() if v),f'images={len(p.images)} links={len(p.links)}')
  for e in errs: print('  ERROR:',e); failed=True
if len(set(footers))!=1: print('\nERROR: canonical footer markup differs'); failed=True
elif footers:
  for route in ['/','/about/','/work/','/community/','/schedule/','/live/','/connect/']:
    if f'href="{route}"' not in footers[0]: print(f'\nERROR: canonical footer missing {route}'); failed=True
# Legacy routes must be noindex compatibility stubs.
for f in ['about.html','work.html','community.html','schedule.html','connect.html','live.html']:
  s=(ROOT/f).read_text(encoding='utf-8')
  if 'noindex, follow' not in s or 'http-equiv="refresh"' not in s: print(f'\nERROR: legacy stub invalid {f}'); failed=True
redirects=(ROOT/'_redirects').read_text(encoding='utf-8')
for route in ['about','work','community','schedule','connect','live']:
  if f'/{route} /{route}/ 301' not in redirects: print(f'\nERROR: slashless route is not an explicit 301: /{route}'); failed=True
# Markdown and llms.
for md,route in INDEXABLE.values():
  md_path=ROOT/md
  if not md_path.exists(): print(f'\nERROR: missing {md}'); failed=True; continue
  markdown=md_path.read_text(encoding='utf-8')
  if not re.match(r'^#\s+\S',markdown): print(f'\nERROR: {md} missing H1'); failed=True
  if f'Canonical page: {BASE}{route}' not in markdown: print(f'\nERROR: {md} missing canonical declaration'); failed=True
llms=(ROOT/'llms.txt').read_text(encoding='utf-8')
if not re.match(r'^#\s+\S',llms): print('\nERROR: llms H1'); failed=True
if not re.search(r'^>\s+\S',llms,re.M): print('\nERROR: llms blockquote'); failed=True
if len(re.findall(r'^-\s+\[[^\]]+\]\(https?://[^)]+\)',llms,re.M))<6: print('\nERROR: llms links'); failed=True
# Sitemap clean route metadata.
try:
  tree=ET.parse(ROOT/'sitemap.xml'); ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9'}
  expected={BASE+'/':('weekly','1.0'),BASE+'/about/':('monthly','0.85'),BASE+'/work/':('weekly','0.90'),BASE+'/community/':('weekly','0.90'),BASE+'/schedule/':('daily','0.80'),BASE+'/connect/':('monthly','0.80'),BASE+'/live/':('daily','0.85')}
  found={}
  for u in tree.getroot().findall('s:url',ns):
    loc=u.findtext('s:loc',default='',namespaces=ns); found[loc]=(u.findtext('s:lastmod',default='',namespaces=ns),u.findtext('s:changefreq',default='',namespaces=ns),u.findtext('s:priority',default='',namespaces=ns))
  for loc,(freq,prio) in expected.items():
    if loc not in found: print(f'\nERROR: sitemap missing {loc}'); failed=True; continue
    lm,f,p=found[loc]
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',lm) or f!=freq or p!=prio: print(f'\nERROR: sitemap metadata {loc}: {lm} {f} {p}'); failed=True
  if any('.html</loc>' in line for line in (ROOT/'sitemap.xml').read_text(encoding='utf-8').splitlines()): print('\nERROR: sitemap has legacy .html loc'); failed=True
except Exception as e: print('\nERROR sitemap:',e); failed=True
# V17 edge/CAPI/discovery checks.
for required in ['edge/src/worker.js','wrangler.jsonc','META-CAPI-V17.md','video-sitemap.xml','tools/test-worker.mjs','tools/submit-indexnow.mjs','tools/search-console-watch.mjs','tools/update-live-status.mjs','.github/workflows/indexnow.yml','.github/workflows/search-console-watch.yml','.github/workflows/update-live-status.yml']:
  if not (ROOT/required).exists(): print(f'\nERROR: missing V17 file {required}'); failed=True
worker=(ROOT/'edge/src/worker.js').read_text(encoding='utf-8')
headers=(ROOT/'_headers').read_text(encoding='utf-8') if (ROOT/'_headers').exists() else ''
wrangler=(ROOT/'wrangler.jsonc').read_text(encoding='utf-8')
for marker in ['META_CAPI_ACCESS_TOKEN','event_id','action_source','PageView','ViewContent']:
  if marker not in worker: print(f'\nERROR: edge worker missing {marker}'); failed=True
for marker in ['X-Robots-Tag: noindex, follow','rel="canonical"']:
  if marker not in headers: print(f'\nERROR: _headers missing {marker}'); failed=True
expected_hsts='max-age=63072000; includeSubDomains; preload'
if f'Strict-Transport-Security: {expected_hsts}' not in headers:
  print('\nERROR: _headers must define the strong HSTS policy'); failed=True
if f"headers.set('Strict-Transport-Security', '{expected_hsts}')" not in worker:
  print('\nERROR: Worker and static-asset HSTS policies must match'); failed=True
for marker in ['"name": "akasammythepuppy-mellozone-site"','"workers_dev": false','"binding": "ASSETS"']:
  if marker not in wrangler: print(f'\nERROR: production wrangler config missing {marker}'); failed=True
if (ROOT/'edge/wrangler.toml').exists(): print('\nERROR: second deployable edge/wrangler.toml must not exist'); failed=True
try:
  package=json.loads((ROOT/'package.json').read_text(encoding='utf-8'))
  edge_package=json.loads((ROOT/'edge'/'package.json').read_text(encoding='utf-8'))
  package_lock=json.loads((ROOT/'package-lock.json').read_text(encoding='utf-8'))
  wrangler_version=package['devDependencies']['wrangler']
  if edge_package['devDependencies']['wrangler']!=wrangler_version: print('\nERROR: root and edge Wrangler versions differ'); failed=True
  if package_lock['packages']['']['devDependencies']['wrangler']!=wrangler_version: print('\nERROR: package lock does not match Wrangler pin'); failed=True
except Exception as e: print(f'\nERROR: dependency lock validation failed: {e}'); failed=True
for path in [ROOT/'index.html',ROOT/'about/index.html',ROOT/'work/index.html',ROOT/'community/index.html',ROOT/'schedule/index.html',ROOT/'connect/index.html',ROOT/'live/index.html']:
  src=path.read_text(encoding='utf-8')
  for marker in ['META_CAPI_ENDPOINT','eventID','ViewContent']:
    if marker not in src: print(f'\nERROR: {relname(path)} missing CAPI marker {marker}'); failed=True

# V18 regression gates.
for path in ROOT.rglob('*.html'):
  src=path.read_text(encoding='utf-8')
  if re.search(r'\sstyle\s*=',src,re.I):
    print(f'\nERROR: inline style attribute remains in {relname(path)}'); failed=True
for stale in ['site-v17.min.css','site-v17.js']:
  for path in ROOT.rglob('*.html'):
    if stale in path.read_text(encoding='utf-8'):
      print(f'\nERROR: stale V17 asset ref {stale} in {relname(path)}'); failed=True
if not (ROOT/'assets/css/site-v18.min.css').exists(): print('\nERROR: missing site-v18.min.css'); failed=True
home_css_path=ROOT/'assets/css/site-home-v19.min.css'
if not home_css_path.exists(): print('\nERROR: missing site-home-v19.min.css'); failed=True
else:
  home_css=home_css_path.read_text(encoding='utf-8')
  if len(home_css)>40000: print(f'\nERROR: homepage CSS exceeds 40 KB regression budget: {len(home_css)}'); failed=True
  for marker in ['.creator-home','.site-nav.open','.js .reveal.is-visible','.social-feed-card','.status-pill.online','@media(max-width: 58rem)']:
    if marker not in home_css: print(f'\nERROR: homepage CSS missing dynamic/responsive marker {marker}'); failed=True
if not (ROOT/'assets/js/site-v18.js').exists(): print('\nERROR: missing site-v18.js'); failed=True

# Repository-root Static Assets must never publish source, automation, secrets,
# local agent metadata, deployment scripts, or internal audit/setup documents.
assetsignore=(ROOT/'.assetsignore').read_text(encoding='utf-8')
for marker in ['.git/','.github/','.agents/','.codex/','.wrangler/','node_modules/','edge/','tools/','.env*','.dev.vars*','*.log','*.ps1','assets/data/social-token-state.enc.json','BACKLINK-*.md','EMAIL-*.md','V*-AUDIT-OUTPUT.txt']:
  if marker not in assetsignore: print(f'\nERROR: .assetsignore missing private/deployment pattern {marker}'); failed=True

# Scheduled content writers share one non-cancelling queue and rebase before
# pushing; IndexNow needs full history to honor the complete push range.
for workflow_name in ['indexnow.yml','update-social-feed.yml','update-community-feed.yml','update-live-status.yml']:
  workflow=(ROOT/'.github'/'workflows'/workflow_name).read_text(encoding='utf-8')
  if 'fetch-depth: 0' not in workflow: print(f'\nERROR: {workflow_name} does not fetch full history'); failed=True
  if workflow_name.startswith('update-'):
    for marker in ['group: sammy-content-feed-writes','cancel-in-progress: false','git pull --rebase origin main','git push origin HEAD:main']:
      if marker not in workflow: print(f'\nERROR: {workflow_name} missing writer safety marker {marker}'); failed=True

gsc_watch=(ROOT/'tools'/'search-console-watch.mjs').read_text(encoding='utf-8')
for marker in ['coverageState','indexingState','pageFetchState','robotsTxtState','lastCrawlTime','userCanonical','googleCanonical','crawledAs','User canonical mismatch','Google canonical mismatch']:
  if marker not in gsc_watch: print(f'\nERROR: Search Console watchdog missing {marker}'); failed=True

# Directory routes require cached feed media to be root-relative.
for data_file,prefix in [('assets/data/social-feed.json','/assets/social-cache/'),('assets/data/mellozone-blog.json','/assets/community-cache/')]:
  try:
    payload=json.loads((ROOT/data_file).read_text(encoding='utf-8'))
    for i,item in enumerate(payload.get('items',[]),1):
      image=item.get('image')
      if not image: continue
      if not image.startswith(prefix): print(f'\nERROR: {data_file} item {i} media is not root-relative: {image}'); failed=True
      elif not target_exists(image): print(f'\nERROR: {data_file} item {i} media target missing: {image}'); failed=True
  except Exception as e: print(f'\nERROR: invalid feed cache {data_file}: {e}'); failed=True

raise SystemExit(1 if failed else 0)
