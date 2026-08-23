#!/usr/bin/env python3
"""Tiny dependency-free static SEO/accessibility audit for the Sammy site."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
import re

ROOT = Path(__file__).resolve().parents[1]

class AuditParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title = []
        self.in_title = False
        self.headings = {f'h{i}': [] for i in range(1,7)}
        self._heading = None
        self._heading_text = []
        self.metas = []
        self.links = []
        self.images = []
        self.canonicals = []
        self.lang = None
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'html': self.lang = a.get('lang')
        if tag == 'title': self.in_title = True
        if tag in self.headings:
            self._heading = tag; self._heading_text = []
        if tag == 'meta': self.metas.append(a)
        if tag == 'a': self.links.append(a)
        if tag == 'img': self.images.append(a)
        if tag == 'link' and a.get('rel') == 'canonical': self.canonicals.append(a.get('href'))
    def handle_endtag(self, tag):
        if tag == 'title': self.in_title = False
        if self._heading == tag:
            self.headings[tag].append(' '.join(''.join(self._heading_text).split()))
            self._heading = None; self._heading_text = []
    def handle_data(self, data):
        if self.in_title: self.title.append(data)
        if self._heading: self._heading_text.append(data)

def meta_value(parser, key, value):
    for item in parser.metas:
        if item.get(key) == value:
            return item.get('content')
    return None

def audit(path):
    p=AuditParser(); p.feed(path.read_text(encoding='utf-8'))
    errors=[]; warnings=[]
    title=' '.join(''.join(p.title).split())
    if not title: errors.append('missing <title>')
    if not p.lang: errors.append('missing html lang')
    if not meta_value(p,'name','description'): errors.append('missing meta description')
    robots=meta_value(p,'name','robots')
    if path.name != '404.html' and not robots: warnings.append('robots meta not explicit')
    if path.name != '404.html' and len(p.canonicals) != 1: errors.append(f'expected 1 canonical, found {len(p.canonicals)}')
    if len(p.headings['h1']) != 1: errors.append(f'expected 1 H1, found {len(p.headings["h1"])}')
    for i,img in enumerate(p.images,1):
        if 'alt' not in img: errors.append(f'image {i} missing alt attribute')
        if img.get('loading') == 'lazy' and i == 1 and path.name == 'index.html': warnings.append('first homepage image is lazy loaded')
    for i,link in enumerate(p.links,1):
        href=link.get('href','')
        if not href: errors.append(f'link {i} missing href')
    if path.name == 'index.html' and len(p.headings['h2']) != 6:
        errors.append(f'homepage expected 6 H2s, found {len(p.headings["h2"])}')
    return p,errors,warnings

html_files=sorted(ROOT.glob('*.html'))
failed=False
for path in html_files:
    p,errors,warnings=audit(path)
    title=' '.join(''.join(p.title).split())
    print(f'\n{path.name}: {title}')
    print('  headings:', ', '.join(f'{k.upper()}={len(v)}' for k,v in p.headings.items() if v))
    print(f'  images={len(p.images)} links={len(p.links)} canonical={len(p.canonicals)} lang={p.lang!r}')
    for w in warnings: print('  WARN:',w)
    for e in errors: print('  ERROR:',e); failed=True

# Basic internal href existence check.
for path in html_files:
    p,_,_=audit(path)
    for link in p.links:
        href=link.get('href','')
        if not href or href.startswith(('#','mailto:','tel:','http://','https://')): continue
        target=href.split('#',1)[0].split('?',1)[0]
        if not target: continue
        target_path=(ROOT/target).resolve()
        if not target_path.exists():
            print(f'\nERROR: {path.name} -> missing internal target {href}')
            failed=True

raise SystemExit(1 if failed else 0)
