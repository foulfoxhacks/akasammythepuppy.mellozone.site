#!/usr/bin/env python3
"""Dependency-free static SEO/accessibility/llms audit for the Sammy creator site."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
INDEXABLE = {
    "index.html": "index.md",
    "about.html": "about.md",
    "work.html": "work.md",
    "community.html": "community.md",
    "schedule.html": "schedule.md",
    "connect.html": "connect.md",
}
BASE = "https://akasammythepuppy.mellozone.site"

class AuditParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title=[]; self.in_title=False
        self.headings={f"h{i}":[] for i in range(1,7)}
        self._heading=None; self._heading_text=[]
        self.metas=[]; self.links=[]; self.images=[]; self.canonicals=[]; self.head_links=[]
        self.lang=None; self.footers=0
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if tag=="html": self.lang=a.get("lang")
        if tag=="title": self.in_title=True
        if tag in self.headings: self._heading=tag; self._heading_text=[]
        if tag=="meta": self.metas.append(a)
        if tag=="a": self.links.append(a)
        if tag=="img": self.images.append(a)
        if tag=="footer": self.footers += 1
        if tag=="link":
            self.head_links.append(a)
            rel=(a.get("rel") or "").split()
            if "canonical" in rel: self.canonicals.append(a.get("href"))
    def handle_endtag(self, tag):
        if tag=="title": self.in_title=False
        if self._heading==tag:
            self.headings[tag].append(" ".join("".join(self._heading_text).split()))
            self._heading=None; self._heading_text=[]
    def handle_data(self,data):
        if self.in_title: self.title.append(data)
        if self._heading: self._heading_text.append(data)

def meta_value(parser,key,value):
    for item in parser.metas:
        if item.get(key)==value: return item.get("content")
    return None

def link_rel(parser, rel):
    out=[]
    for item in parser.head_links:
        rels=(item.get("rel") or "").split()
        if rel in rels: out.append(item)
    return out

def audit(path):
    p=AuditParser(); p.feed(path.read_text(encoding="utf-8"))
    errors=[]; warnings=[]
    title=" ".join("".join(p.title).split())
    if not title: errors.append("missing <title>")
    if not p.lang: errors.append("missing html lang")
    if not meta_value(p,"name","description"): errors.append("missing meta description")
    robots=meta_value(p,"name","robots")
    if path.name != "404.html" and not robots: warnings.append("robots meta not explicit")
    if path.name != "404.html" and len(p.canonicals) != 1: errors.append(f"expected 1 canonical, found {len(p.canonicals)}")
    if len(p.headings["h1"]) != 1: errors.append(f"expected 1 H1, found {len(p.headings['h1'])}")
    if p.footers != 1: errors.append(f"expected 1 footer, found {p.footers}")
    for i,img in enumerate(p.images,1):
        if "alt" not in img: errors.append(f"image {i} missing alt attribute")
        if img.get("loading")=="lazy" and i==1 and path.name=="index.html": warnings.append("first homepage image is lazy loaded")
    for i,link in enumerate(p.links,1):
        if not link.get("href",""): errors.append(f"link {i} missing href")
    if path.name=="index.html" and len(p.headings["h2"]) != 6:
        errors.append(f"homepage expected 6 H2s, found {len(p.headings['h2'])}")
    if path.name in INDEXABLE:
        alts=[x for x in link_rel(p,"alternate") if x.get("type")=="text/markdown"]
        expected=f"{BASE}/{INDEXABLE[path.name]}"
        if not any(x.get("href")==expected for x in alts): errors.append(f"missing markdown alternate {expected}")
        desc=link_rel(p,"describedby")
        if not any(x.get("href")==f"{BASE}/llms.txt" for x in desc): errors.append("missing rel=describedby llms.txt")
    return p,errors,warnings

html_files=sorted(ROOT.glob("*.html"))
failed=False
for path in html_files:
    p,errors,warnings=audit(path)
    title=" ".join("".join(p.title).split())
    print(f"\n{path.name}: {title}")
    print("  headings:", ", ".join(f"{k.upper()}={len(v)}" for k,v in p.headings.items() if v))
    print(f"  images={len(p.images)} links={len(p.links)} footer={p.footers} canonical={len(p.canonicals)} lang={p.lang!r}")
    for w in warnings: print("  WARN:",w)
    for e in errors: print("  ERROR:",e); failed=True

# Internal href existence.
for path in html_files:
    p,_,_=audit(path)
    for link in p.links:
        href=link.get("href","")
        if not href or href.startswith(("#","mailto:","tel:","http://","https://")): continue
        target=href.split("#",1)[0].split("?",1)[0]
        if not target: continue
        if not (ROOT/target).resolve().exists():
            print(f"\nERROR: {path.name} -> missing internal target {href}"); failed=True

# Public markdown mirrors.
for html,md in INDEXABLE.items():
    p=ROOT/md
    if not p.exists(): print(f"\nERROR: missing markdown mirror {md}"); failed=True
    elif not p.read_text(encoding="utf-8").lstrip().startswith("# "):
        print(f"\nERROR: {md} must start with H1"); failed=True

# llms.txt v2 shape: H1, blockquote, H2 file lists with markdown hyperlinks.
llms=(ROOT/"llms.txt").read_text(encoding="utf-8") if (ROOT/"llms.txt").exists() else ""
if not re.match(r"^#\s+\S",llms): print("\nERROR: llms.txt missing opening H1"); failed=True
if not re.search(r"^>\s+\S",llms,re.M): print("\nERROR: llms.txt missing summary blockquote"); failed=True
if len(re.findall(r"^##\s+",llms,re.M)) < 1: print("\nERROR: llms.txt missing H2 file-list sections"); failed=True
if len(re.findall(r"^-\s+\[[^\]]+\]\(https?://[^)]+\)",llms,re.M)) < 6:
    print("\nERROR: llms.txt does not contain enough standard Markdown hyperlinks"); failed=True
for md in INDEXABLE.values():
    if f"{BASE}/{md}" not in llms: print(f"\nERROR: llms.txt missing {md}"); failed=True

# Sitemap inventory and requested metadata.
try:
    tree=ET.parse(ROOT/"sitemap.xml")
    ns={"s":"http://www.sitemaps.org/schemas/sitemap/0.9"}
    urls=tree.getroot().findall("s:url",ns)
    expected={
        f"{BASE}/":("weekly","1.0"),
        f"{BASE}/about.html":("monthly","0.85"),
        f"{BASE}/work.html":("weekly","0.90"),
        f"{BASE}/community.html":("weekly","0.90"),
        f"{BASE}/schedule.html":("daily","0.80"),
        f"{BASE}/connect.html":("monthly","0.80"),
    }
    found={}
    for u in urls:
        loc=u.findtext("s:loc",default="",namespaces=ns)
        found[loc]=(
            u.findtext("s:lastmod",default="",namespaces=ns),
            u.findtext("s:changefreq",default="",namespaces=ns),
            u.findtext("s:priority",default="",namespaces=ns),
        )
    for loc,(freq,prio) in expected.items():
        if loc not in found: print(f"\nERROR: sitemap missing {loc}"); failed=True; continue
        lastmod,f,p=found[loc]
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}",lastmod): print(f"\nERROR: sitemap invalid lastmod for {loc}: {lastmod}"); failed=True
        if f!=freq or p!=prio: print(f"\nERROR: sitemap metadata mismatch for {loc}: {f} {p}"); failed=True
except Exception as exc:
    print(f"\nERROR: sitemap XML validation failed: {exc}"); failed=True

# Exact footer structure should be identical across all public HTML files.
def footer_block(text):
    m=re.search(r"<footer\b[\s\S]*?</footer>",text,re.I)
    return re.sub(r"\s+"," ",m.group(0)).strip() if m else ""
footers={path.name:footer_block(path.read_text(encoding="utf-8")) for path in html_files}
if len(set(footers.values())) != 1:
    print("\nERROR: footer markup is not identical across HTML pages:", ", ".join(footers)); failed=True

raise SystemExit(1 if failed else 0)
