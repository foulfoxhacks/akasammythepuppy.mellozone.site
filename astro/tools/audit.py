#!/usr/bin/env python3
"""Dependency-free release audit for the Astro creator site."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
import json
import re
import xml.etree.ElementTree as ET

SOURCE = Path(__file__).resolve().parents[1]
DIST = SOURCE / "dist"
BASE = "https://akasammythepuppy.me"
ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
ROUTES = {
    "index.html": "/",
    "about/index.html": "/about/",
    "work/index.html": "/work/",
    "community/index.html": "/community/",
    "schedule/index.html": "/schedule/",
    "connect/index.html": "/connect/",
    "live/index.html": "/live/",
    "blog/index.html": "/blog/",
    "changelog/index.html": "/changelog/",
}
for section in ("blog", "changelog"):
    section_root = DIST / section
    if section_root.exists():
        for entry in section_root.glob("*/index.html"):
            relative = entry.relative_to(DIST).as_posix()
            ROUTES[relative] = f"/{section}/{entry.parent.name}/"
SOURCES = {
    "index.html": "home.html",
    "about/index.html": "about.html",
    "work/index.html": "work.html",
    "community/index.html": "community.html",
    "schedule/index.html": "schedule.html",
    "connect/index.html": "connect.html",
    "live/index.html": "live.html",
    "blog/index.html": "blog.html",
    "changelog/index.html": "changelog.html",
}


class DocumentParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title = []
        self.in_title = False
        self.in_script = False
        self.in_style = False
        self.script_type = ""
        self.script_data = []
        self.json_ld = []
        self.text = []
        self.metas = []
        self.head_links = []
        self.links = []
        self.images = []
        self.sources = []
        self.ids = set()
        self.h1 = 0
        self.lang = None

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        if data.get("id"):
            self.ids.add(data["id"])
        if tag == "html":
            self.lang = data.get("lang")
        elif tag == "title":
            self.in_title = True
        elif tag == "script":
            self.in_script = True
            self.script_type = data.get("type", "")
            self.script_data = []
        elif tag == "style":
            self.in_style = True
        elif tag == "meta":
            self.metas.append(data)
        elif tag == "link":
            self.head_links.append(data)
        elif tag == "a":
            self.links.append(data)
        elif tag == "img":
            self.images.append(data)
        elif tag == "source":
            self.sources.append(data)
        elif tag == "h1":
            self.h1 += 1

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        elif tag == "script":
            if self.script_type == "application/ld+json":
                self.json_ld.append("".join(self.script_data))
            self.in_script = False
            self.script_type = ""
            self.script_data = []
        elif tag == "style":
            self.in_style = False

    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)
        if self.in_script:
            self.script_data.append(data)
        elif not self.in_style:
            self.text.append(data)


class AuthoredTextParser(HTMLParser):
    VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.text = []
        self.in_script = False
        self.in_style = False
        self.ignored_depth = 0

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        if self.ignored_depth:
            if tag not in self.VOID_TAGS:
                self.ignored_depth += 1
            return
        classes = set((data.get("class") or "").split())
        if "data-social-feed" in data or "data-social-feed-updated" in data or "content-list" in classes:
            if tag not in self.VOID_TAGS:
                self.ignored_depth = 1
            return
        if tag == "script":
            self.in_script = True
        elif tag == "style":
            self.in_style = True

    def handle_endtag(self, tag):
        if tag in self.VOID_TAGS:
            return
        if self.ignored_depth:
            self.ignored_depth -= 1
            return
        if tag == "script":
            self.in_script = False
        elif tag == "style":
            self.in_style = False

    def handle_data(self, data):
        if not self.ignored_depth and not self.in_script and not self.in_style:
            self.text.append(data)


class SocialFeedParser(HTMLParser):
    VOID_TAGS = AuthoredTextParser.VOID_TAGS

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.current = None
        self.container_counts = []

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        classes = set((data.get("class") or "").split())
        if self.current:
            if "social-feed-card" in classes:
                self.current[1] += 1
            if tag not in self.VOID_TAGS:
                self.current[0] += 1
        elif "data-social-feed" in data:
            self.current = [1, 0]

    def handle_endtag(self, tag):
        if tag in self.VOID_TAGS:
            return
        if not self.current:
            return
        self.current[0] -= 1
        if self.current[0] == 0:
            self.container_counts.append(self.current[1])
            self.current = None


def parse(path):
    parser = DocumentParser()
    parser.feed(path.read_text(encoding="utf-8"))
    return parser


def authored_text(path):
    parser = AuthoredTextParser()
    parser.feed(path.read_text(encoding="utf-8"))
    return " ".join(" ".join(parser.text).split())


def social_feed_counts(path):
    parser = SocialFeedParser()
    parser.feed(path.read_text(encoding="utf-8"))
    return parser.container_counts


def meta(parser, key, value):
    for item in parser.metas:
        if item.get(key) == value:
            return item.get("content")
    return None


def canonical(parser):
    return [item.get("href") for item in parser.head_links if "canonical" in (item.get("rel") or "").split()]


def dist_target(url_path):
    clean = url_path.split("?", 1)[0].split("#", 1)[0]
    if clean == "/":
        return DIST / "index.html"
    target = DIST / clean.lstrip("/")
    if clean.endswith("/"):
        target = target / "index.html"
    return target


errors = []
parsers = {}
for relative, route in ROUTES.items():
    path = DIST / relative
    if not path.exists():
        errors.append(f"{relative}: missing built route")
        continue
    parser = parse(path)
    parsers[relative] = parser
    if parser.lang != "en-US":
        errors.append(f"{relative}: lang is not en-US")
    if not "".join(parser.title).strip():
        errors.append(f"{relative}: missing title")
    if parser.h1 != 1:
        errors.append(f"{relative}: expected one H1, found {parser.h1}")
    if meta(parser, "name", "description") is None:
        errors.append(f"{relative}: missing description")
    if meta(parser, "name", "publisher") != "Sammy The Femboy Puppy":
        errors.append(f"{relative}: publisher mismatch")
    if meta(parser, "name", "robots") != ROBOTS:
        errors.append(f"{relative}: incomplete robots meta")
    if canonical(parser) != [f"{BASE}{route}"]:
        errors.append(f"{relative}: canonical mismatch {canonical(parser)}")
    if meta(parser, "property", "og:locale") != "en_US":
        errors.append(f"{relative}: missing og:locale")
    if meta(parser, "name", "twitter:site") != "@akasammythepuppy" or meta(parser, "name", "twitter:creator") != "@akasammythepuppy":
        errors.append(f"{relative}: social identity metadata mismatch")
    if not any("image_src" in (item.get("rel") or "").split() for item in parser.head_links):
        errors.append(f"{relative}: missing image_src")
    if not parser.json_ld:
        errors.append(f"{relative}: missing JSON-LD")
    else:
        try:
            nodes = []
            for block in parser.json_ld:
                parsed = json.loads(block)
                nodes.extend(parsed.get("@graph", [parsed]))
            types = {node.get("@type") for node in nodes if isinstance(node, dict)}
            if "WebSite" not in types or "Person" not in types:
                errors.append(f"{relative}: JSON-LD graph lacks WebSite or Person")
            page_types = {"WebPage", "ProfilePage", "CollectionPage", "Blog", "BlogPosting", "Article"}
            page_nodes = [
                node for node in nodes
                if isinstance(node, dict)
                and node.get("url") == f"{BASE}{route}"
                and (
                    (isinstance(node.get("@type"), str) and node.get("@type") in page_types)
                    or (isinstance(node.get("@type"), list) and any(item in page_types for item in node.get("@type", [])))
                )
            ]
            if not page_nodes:
                errors.append(f"{relative}: JSON-LD graph lacks the canonical page entity")
            else:
                keywords = page_nodes[0].get("keywords")
                if not isinstance(keywords, list) or not 3 <= len(keywords) <= 12:
                    errors.append(f"{relative}: canonical page entity needs 3-12 specific keywords")
                elif any(not isinstance(keyword, str) or not keyword.strip() for keyword in keywords):
                    errors.append(f"{relative}: canonical page entity has an empty keyword")
                elif len({keyword.casefold() for keyword in keywords}) != len(keywords):
                    errors.append(f"{relative}: canonical page entity has duplicate keywords")
        except Exception as exc:
            errors.append(f"{relative}: invalid JSON-LD: {exc}")

    for index, link in enumerate(parser.links, 1):
        href = (link.get("href") or "").strip()
        if not href or href.lower().startswith("javascript:"):
            errors.append(f"{relative}: link {index} has an incomplete href")
            continue
        if not (link.get("title") or "").strip():
            errors.append(f"{relative}: link {index} missing title")
        if href.startswith(("http://", "https://", "mailto:", "tel:")):
            continue
        if href.startswith("#"):
            if href[1:] not in parser.ids:
                errors.append(f"{relative}: link {index} points to missing fragment {href}")
            continue
        target = dist_target(href)
        if not target.exists():
            errors.append(f"{relative}: link {index} target missing {href}")
        if "#" in href and target.exists() and target.suffix == ".html":
            target_parser = parse(target)
            fragment = href.split("#", 1)[1]
            if fragment and fragment not in target_parser.ids:
                errors.append(f"{relative}: link {index} target fragment missing {href}")

    for index, image in enumerate(parser.images, 1):
        if "alt" not in image:
            errors.append(f"{relative}: image {index} missing alt attribute")
        if not image.get("width") or not image.get("height"):
            errors.append(f"{relative}: image {index} missing dimensions")
        if image.get("aria-hidden") != "true" and not (image.get("title") or "").strip():
            errors.append(f"{relative}: image {index} missing title")
        src = image.get("src", "")
        if src.startswith("/") and not dist_target(src).exists():
            errors.append(f"{relative}: image {index} target missing {src}")

    for source in parser.sources:
        for candidate in (source.get("srcset") or "").split(","):
            src = candidate.strip().split(" ", 1)[0]
            if src.startswith("/") and not dist_target(src).exists():
                errors.append(f"{relative}: source target missing {src}")

for relative, source_name in SOURCES.items():
    if relative not in parsers:
        continue
    source_text = authored_text(SOURCE / "src" / "page-source" / source_name)
    built_text = authored_text(DIST / relative)
    if source_text != built_text:
        errors.append(f"{relative}: visible authored text changed during Astro build")

for relative, expected_containers in [("index.html", 1), ("work/index.html", 4)]:
    counts = social_feed_counts(DIST / relative)
    if len(counts) != expected_containers:
        errors.append(f"{relative}: expected {expected_containers} static social-feed container(s), found {len(counts)}")
    elif any(count < 1 for count in counts):
        errors.append(f"{relative}: a social-feed container has no build-rendered card")
if (DIST / "index.html").exists() and social_feed_counts(DIST / "index.html") != [3]:
    errors.append("index.html: homepage must contain one build-rendered card for each primary social source")

source_robots = SOURCE / "public" / "robots.txt"
built_robots = DIST / "robots.txt"
if not source_robots.exists() or not built_robots.exists():
    errors.append("robots.txt must be served from astro/public/robots.txt")
elif source_robots.read_bytes() != built_robots.read_bytes():
    errors.append("dist/robots.txt does not match astro/public/robots.txt")
else:
    robots_text = built_robots.read_text(encoding="utf-8")
    for marker in ["User-agent: *", "Allow: /", "Sitemap: https://akasammythepuppy.me/sitemap.xml"]:
        if marker not in robots_text:
            errors.append(f"robots.txt missing {marker}")

interaction_source = (SOURCE / "public" / "assets" / "js" / "site-v18.js").read_text(encoding="utf-8")
motion_source = (SOURCE / "public" / "assets" / "js" / "site-motion.js").read_text(encoding="utf-8")
for marker in ["reveal-pending", "staticSocialFeedsReady", "revealFallback"]:
    if marker not in interaction_source:
        errors.append(f"interaction script missing rendering-resilience marker {marker}")
if "installRevealMotion" in motion_source:
    errors.append("motion script must not install a second reveal observer")
for marker in ["loaderFinished", "after(4200, finishLoader)", "else finishLoader()"]:
    if marker not in motion_source:
        errors.append(f"motion script missing loader fail-safe marker {marker}")
for relative in ROUTES:
    html = (DIST / relative).read_text(encoding="utf-8")
    if ".reveal:not(.reveal-pending){opacity:1;transform:none}" not in html:
        errors.append(f"{relative}: missing fail-open reveal styling")

headers = (SOURCE / "public" / "_headers").read_text(encoding="utf-8")
if headers.count("X-Robots-Tag: index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1") < 9:
    errors.append("_headers has incomplete canonical X-Robots-Tag coverage")
for marker in ["/assets/social-cache/*", "/assets/community-cache/*", "max-age=31536000, immutable"]:
    if marker not in headers:
        errors.append(f"_headers missing cache marker {marker}")

wrangler = (SOURCE / "wrangler.jsonc").read_text(encoding="utf-8")
for marker in ['"directory": "./dist"', '"/blog/*"', '"/changelog/*"']:
    if marker not in wrangler:
        errors.append(f"wrangler config missing {marker}")

for data_file, prefix in [("social-feed.json", "/assets/social-cache/"), ("mellozone-blog.json", "/assets/community-cache/")]:
    payload = json.loads((DIST / "assets" / "data" / data_file).read_text(encoding="utf-8"))
    for index, item in enumerate(payload.get("items", []), 1):
        image = item.get("image")
        if not image:
            continue
        if not image.startswith(prefix) or not image.endswith(".webp"):
            errors.append(f"{data_file} item {index}: image is not optimized first-party WebP")
        if not (0 < int(item.get("imageWidth") or 0) <= 960 and 0 < int(item.get("imageHeight") or 0) <= 960):
            errors.append(f"{data_file} item {index}: invalid optimized dimensions")
        target = dist_target(image)
        if not target.exists():
            errors.append(f"{data_file} item {index}: missing image target")
        elif target.stat().st_size > 300_000:
            errors.append(f"{data_file} item {index}: cached preview exceeds 300 KB")

radio = DIST / "assets" / "images" / "professional" / "radio-equipment-collection.webp"
if not radio.exists() or radio.stat().st_size > 150_000:
    errors.append("optimized radio equipment image missing or above 150 KB")

try:
    tree = ET.parse(DIST / "sitemap.xml")
    namespace = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    sitemap_urls = {node.text for node in tree.findall("s:url/s:loc", namespace)}
    expected = {f"{BASE}{route}" for route in ROUTES.values()}
    if not expected.issubset(sitemap_urls):
        errors.append(f"sitemap missing canonical URLs: {sorted(expected - sitemap_urls)}")
except Exception as exc:
    errors.append(f"invalid sitemap.xml: {exc}")

if errors:
    print("Astro release audit failed:")
    for error in errors:
        print(f"- {error}")
    raise SystemExit(1)

print(f"Astro release audit passed: {len(ROUTES)} canonical pages, feeds, schemas, links, images, sitemap, and Cloudflare policy.")
