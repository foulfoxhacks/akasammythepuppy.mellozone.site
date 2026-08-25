#!/usr/bin/env python3
"""Dependency-free static SEO/accessibility/llms/regression audit for Sammy creator site V18."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
import re, xml.etree.ElementTree as ET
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
    super().__init__(convert_charrefs=True); self.title=[]; self.it=False; self.headings={f'h{i}':[] for i in range(1,7)}; self.h=None; self.ht=[]; self.metas=[]; self.links=[]; self.images=[]; self.canon=[]; self.headlinks=[]; self.lang=None; self.foot=0; self.text=[]; self.in_script=False; self.in_style=False; self.inline_styles=[]
  def handle_starttag(self,t,a):
    d=dict(a)
    if 'style' in d: self.inline_styles.append((t,d.get('style')))
    if t=='html': self.lang=d.get('lang')
    if t=='title': self.it=True
    if t in self.headings: self.h=t; self.ht=[]
    if t=='meta': self.metas.append(d)
    if t=='a': self.links.append(d)
    if t=='img': self.images.append(d)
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
  p=parse(path); name=relname(path); errs=[]
  title=' '.join(''.join(p.title).split())
  if not title: errs.append('missing title')
  if not p.lang: errs.append('missing lang')
  if not mval(p,'name','description'): errs.append('missing description')
  if name!='404.html' and len(p.canon)!=1: errs.append(f'expected 1 canonical, got {len(p.canon)}')
  if len(p.headings['h1'])!=1: errs.append(f'expected 1 H1, got {len(p.headings["h1"])}')
  if p.foot!=1: errs.append(f'expected 1 footer, got {p.foot}')
  for i,img in enumerate(p.images,1):
    if 'alt' not in img: errs.append(f'image {i} missing alt attribute')
  if p.inline_styles: errs.append(f'inline style attributes forbidden: {len(p.inline_styles)}')
  if name=='index.html':
    if len(p.headings['h2'])!=6: errs.append(f'homepage expected 6 H2, got {len(p.headings["h2"])}')
    words=re.findall(r"\b[\w’'-]+\b",' '.join(p.text))
    if len(words)<1000: errs.append(f'homepage static word count too low for V17 target: {len(words)}')
    source=path.read_text(encoding='utf-8')
    for marker in ['GTM-WTGQCKMT','y7m4r2kc59','1366628518782776','https://www.linkedin.com/in/foulfoxhacks/']:
      if marker not in source: errs.append(f'missing analytics marker {marker}')
    if 'site-logo-96.webp" alt=""' in source: errs.append('homepage still has empty site-logo alt')
  if name=='connect/index.html':
    source=path.read_text(encoding='utf-8')
    for marker in ['id="professional"','682 Deer Lane Extension','Rochester, Pennsylvania 15074','+1 (614) 924-0610','https://www.linkedin.com/in/foulfoxhacks/','PostalAddress']:
      if marker not in source: errs.append(f'connect page missing professional/local marker {marker}')
    if 'connect.html</code>' in source: errs.append('connect page still displays legacy .html canonical')
  if name in INDEXABLE:
    md,route=INDEXABLE[name]
    expected=f'{BASE}/{md}'
    alts=[x for x in rels(p,'alternate') if x.get('type')=='text/markdown']
    if not any(x.get('href')==expected for x in alts): errs.append(f'missing markdown alternate {expected}')
    expected_canonical=BASE+route
    if p.canon and p.canon[0]!=expected_canonical: errs.append(f'canonical mismatch {p.canon[0]} != {expected_canonical}')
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
# Legacy routes must be noindex compatibility stubs.
for f in ['about.html','work.html','community.html','schedule.html','connect.html','live.html']:
  s=(ROOT/f).read_text(encoding='utf-8')
  if 'noindex, follow' not in s or 'http-equiv="refresh"' not in s: print(f'\nERROR: legacy stub invalid {f}'); failed=True
# Markdown and llms.
for md,_ in INDEXABLE.values():
  if not (ROOT/md).exists(): print(f'\nERROR: missing {md}'); failed=True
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
for required in ['edge/src/worker.js','edge/wrangler.toml','META-CAPI-V17.md','video-sitemap.xml','tools/submit-indexnow.mjs','tools/search-console-watch.mjs','tools/update-live-status.mjs','.github/workflows/indexnow.yml','.github/workflows/search-console-watch.yml','.github/workflows/update-live-status.yml']:
  if not (ROOT/required).exists(): print(f'\nERROR: missing V17 file {required}'); failed=True
worker=(ROOT/'edge/src/worker.js').read_text(encoding='utf-8')
headers=(ROOT/'_headers').read_text(encoding='utf-8') if (ROOT/'_headers').exists() else ''
for marker in ['META_CAPI_ACCESS_TOKEN','event_id','action_source','PageView','ViewContent']:
  if marker not in worker: print(f'\nERROR: edge worker missing {marker}'); failed=True
for marker in ['X-Robots-Tag: noindex, follow','rel="canonical"']:
  if marker not in headers: print(f'\nERROR: _headers missing {marker}'); failed=True
for path in [ROOT/'index.html',ROOT/'about/index.html',ROOT/'work/index.html',ROOT/'community/index.html',ROOT/'schedule/index.html',ROOT/'connect/index.html',ROOT/'live/index.html']:
  src=path.read_text(encoding='utf-8')
  for marker in ['META_CAPI_ENDPOINT','eventID','ViewContent']:
    if marker not in src: print(f'\nERROR: {relname(path)} missing CAPI marker {marker}'); failed=True
raise SystemExit(1 if failed else 0)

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
if not (ROOT/'assets/js/site-v18.js').exists(): print('\nERROR: missing site-v18.js'); failed=True

raise SystemExit(1 if failed else 0)
