#!/usr/bin/env python3
"""Dependency-free release audit for the Astro creator site."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser
from datetime import datetime, timezone, timedelta
import json
import re
import xml.etree.ElementTree as ET

from audit_schedule import schedule_errors


def robots_rules_for(text, agent):
    """The Allow/Disallow rules a crawler obeys under RFC 9309: every group naming its product token
    exactly (case-insensitively), or the * groups when none does. Consecutive User-agent lines share
    one group."""
    groups, current, after_agent = [], None, False
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, value = (part.strip() for part in line.split(":", 1))
        key = key.lower()
        if key == "user-agent":
            if not after_agent:
                current = {"agents": set(), "rules": []}
                groups.append(current)
            current["agents"].add(value.lower())
            after_agent = True
        else:
            after_agent = False
            if current is not None and key in ("allow", "disallow"):
                current["rules"].append((key, value))
    named = [group for group in groups if agent.lower() in group["agents"]]
    chosen = named or [group for group in groups if "*" in group["agents"]]
    return [rule for group in chosen for rule in group["rules"]]

SOURCE = Path(__file__).resolve().parents[1]
DIST = SOURCE / "dist"
BASE = "https://akasammythepuppy.me"
# Exact read-only Worker routes, exercised for every platform by test:worker and
# the live coverage gate. Do not exempt arbitrary /api paths from link checks.
WORKER_CONTENT_LINKS = {f"/api/social-poller/content/{platform}" for platform in (
    "instagram", "tiktok", "youtube", "twitch", "bluesky", "x", "github", "facebook", "kick", "reddit"
)}
# The status pages the Worker renders from D1 (worker/src/status-pages.js), each requested by the
# public-routes test in tools/test-status-monitor.mjs. Exact paths only.
WORKER_STATUS_LINKS = {"/status/", "/status/incidents/", "/status/maintenance/", "/status/methodology/"}
ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
SEARCH_INVENTORY = json.loads((SOURCE / "src/data/search-inventory.json").read_text(encoding="utf-8"))

def archive_noindex(route):
    if route == "/social/posts/":
        return True
    change = re.fullmatch(r"/changelog/([^/]+)/", route)
    if change:
        return change.group(1) not in SEARCH_INVENTORY["changelog"]
    video = re.fullmatch(r"/social/videos/([^/]+)/", route)
    return bool(video and video.group(1) not in SEARCH_INVENTORY["videos"])
ROUTES = {
    "index.html": "/",
    "about/index.html": "/about/",
    "work/index.html": "/work/",
    "community/index.html": "/community/",
    "schedule/index.html": "/schedule/",
    "live/index.html": "/live/",
    "connect/index.html": "/connect/",
    "press/index.html": "/press/",
    "privacy/index.html": "/privacy/",
    "terms/index.html": "/terms/",
    "trust/index.html": "/trust/",
    "stream-rules/index.html": "/stream-rules/",
    "conduct/index.html": "/conduct/",
    "mellozone/safety/index.html": "/mellozone/safety/",
    "do-not-share/index.html": "/do-not-share/",
    "report/index.html": "/report/",
    "trust/gdpr/index.html": "/trust/gdpr/",
    "trust/responsible-ai/index.html": "/trust/responsible-ai/",
    "trust/coppa/index.html": "/trust/coppa/",
    "now/index.html": "/now/",
    "avatars/index.html": "/avatars/",
    "buttons/index.html": "/buttons/",
    "guestbook/index.html": "/guestbook/",
    "blog/index.html": "/blog/",
    "changelog/index.html": "/changelog/",
}
ROUTES["media-kit/index.html"] = "/media-kit/"
ROUTES["projects/index.html"] = "/projects/"
ROUTES["accounts/index.html"] = "/accounts/"
ROUTES["timeline/index.html"] = "/timeline/"
ROUTES["social/index.html"] = "/social/"
ROUTES["social/posts/index.html"] = "/social/posts/"
for section in ("blog", "changelog"):
    section_root = DIST / section
    if section_root.exists():
        for entry in section_root.glob("*/index.html"):
            relative = entry.relative_to(DIST).as_posix()
            ROUTES[relative] = f"/{section}/{entry.parent.name}/"
# One watch page per archived video (src/data/video-archive.json), built by social/videos/[slug].astro.
for entry in sorted((DIST / "social" / "videos").glob("*/index.html")):
    ROUTES[entry.relative_to(DIST).as_posix()] = f"/social/videos/{entry.parent.name}/"
SOURCES = {
    "index.html": "home.html",
    "about/index.html": "about.html",
    "work/index.html": "work.html",
    "community/index.html": "community.html",
    "schedule/index.html": "schedule.html",
    "live/index.html": "live.html",
    "connect/index.html": "connect.html",
    "press/index.html": "press.html",
    "privacy/index.html": "privacy.html",
    "terms/index.html": "terms.html",
    "blog/index.html": "blog.html",
    "changelog/index.html": "changelog.html",
    "mellozone/safety/index.html": "mellozone-safety.html",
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
        self.itemtypes = []
        self.body_attributes = {}
        self.main_attributes = []
        self.h1_attributes = []

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        if data.get("id"):
            self.ids.add(data["id"])
        if data.get("itemtype"):
            self.itemtypes.append(data["itemtype"])
        if tag == "html":
            self.lang = data.get("lang")
        elif tag == "body":
            self.body_attributes = data
        elif tag == "main":
            self.main_attributes.append(data)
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
            self.h1_attributes.append(data)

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
        # Feed copy is checked against its authoritative cached JSON below;
        # all surrounding first-party authored copy remains byte-text checked.
        # The shared header and footer are rendered from src/lib/site-chrome.ts rather than
        # authored per page, so they are excluded here and verified by
        # tools/test-site-chrome.mjs, which checks every route's navigation against one spec. The
        # Display settings dialog is rendered with the header, from src/lib/display-preferences.ts,
        # and is checked there too. The Ko-fi and Discord corner buttons and their panels come
        # after the footer from the same file, and are checked by tools/test-site-floaters.mjs.
        # Live islands render their markup from src/components rather than the page source; their
        # server-rendered text is checked by tools/test-live-islands.mjs.
        # A page's "Where to next?" ending is rendered from src/lib/page-flow.ts where the source
        # marks <!--page-next-->, and is checked against that table by tools/test-page-flow.mjs.
        if (
            "data-page-next" in data
            or tag == "astro-island"
            or "data-social-feed" in data
            or "data-social-feed-updated" in data
            or "data-mellozone-blog" in data
            or "content-list" in classes
            or "site-header" in classes
            or "site-footer" in classes
            or "display-settings" in classes
            or "site-floaters" in classes
            or "site-panel" in classes
            or "kofi-panel" in classes
        ):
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


class HomepageFeedStructureParser(HTMLParser):
    VOID_TAGS = AuthoredTextParser.VOID_TAGS

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.footer_count = 0
        self.footer_inside_shell_count = 0

    def handle_starttag(self, tag, attrs):
        classes = set((dict(attrs).get("class") or "").split())
        if "feed-footer" in classes:
            self.footer_count += 1
            if any("feed-shell" in ancestor_classes for _, ancestor_classes in self.stack):
                self.footer_inside_shell_count += 1
        if tag not in self.VOID_TAGS:
            self.stack.append((tag, classes))

    def handle_endtag(self, tag):
        if tag in self.VOID_TAGS:
            return
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                return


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


def homepage_feed_structure(path):
    parser = HomepageFeedStructureParser()
    parser.feed(path.read_text(encoding="utf-8"))
    return parser.footer_count, parser.footer_inside_shell_count


def meta(parser, key, value):
    for item in parser.metas:
        if item.get(key) == value:
            return item.get("content")
    return None


def canonical(parser):
    return [item.get("href") for item in parser.head_links if "canonical" in (item.get("rel") or "").split()]


def head_links(parser, rel):
    return [item for item in parser.head_links if rel in (item.get("rel") or "").split()]


def node_types(node):
    value = node.get("@type") if isinstance(node, dict) else None
    return set(value if isinstance(value, list) else [value]) - {None}


def graph_nodes(parser):
    nodes = []
    for block in parser.json_ld:
        parsed = json.loads(block)
        nodes.extend(parsed.get("@graph", [parsed]))
    return [node for node in nodes if isinstance(node, dict)]


def keyword_list(value):
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        return [item.strip() for item in value.split(",") if item.strip()]
    return []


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
    if re.search(r"</html>\s*\S", path.read_text(encoding="utf-8"), re.I):
        errors.append(f"{relative}: content appears after the closing HTML document")
    page_url = f"{BASE}{route}"
    title = "".join(parser.title).strip()
    description = (meta(parser, "name", "description") or "").strip()
    if parser.lang != "en-US":
        errors.append(f"{relative}: lang is not en-US")
    if not title:
        errors.append(f"{relative}: missing title")
    if parser.h1 != 1:
        errors.append(f"{relative}: expected one H1, found {parser.h1}")
    elif parser.h1_attributes[0].get("itemprop") not in {"name", "headline"}:
        errors.append(f"{relative}: H1 lacks name or headline microdata")
    if not description:
        errors.append(f"{relative}: missing description")
    for identity_meta in ("author", "publisher"):
        if meta(parser, "name", identity_meta) != "Sammy The Femboy Puppy":
            errors.append(f"{relative}: {identity_meta} mismatch")
    page_keywords = keyword_list(meta(parser, "name", "keywords"))
    if not 3 <= len(page_keywords) <= 12:
        errors.append(f"{relative}: meta keywords need 3-12 evidence-backed topics")
    elif len({item.casefold() for item in page_keywords}) != len(page_keywords):
        errors.append(f"{relative}: meta keywords contain duplicates")
    for crawler_meta in ("robots", "googlebot", "bingbot"):
        if meta(parser, "name", crawler_meta) != ("noindex, follow" if archive_noindex(route) else ROBOTS):
            errors.append(f"{relative}: incomplete {crawler_meta} meta")
    if canonical(parser) != [page_url]:
        errors.append(f"{relative}: canonical mismatch {canonical(parser)}")

    expected_og = {
        "og:site_name": "Sammy The Femboy Puppy",
        "og:locale": "en_US",
        "og:url": page_url,
    }
    for key, expected_value in expected_og.items():
        if meta(parser, "property", key) != expected_value:
            errors.append(f"{relative}: {key} mismatch")
    for key in ("og:type", "og:title", "og:description", "og:image", "og:image:secure_url", "og:image:type", "og:image:width", "og:image:height", "og:image:alt"):
        if not (meta(parser, "property", key) or "").strip():
            errors.append(f"{relative}: missing {key}")
    if meta(parser, "property", "og:image") != meta(parser, "property", "og:image:secure_url"):
        errors.append(f"{relative}: Open Graph secure image mismatch")

    expected_twitter = {
        "twitter:card": "summary_large_image",
        "twitter:site": "@akasammythepup",
        "twitter:creator": "@akasammythepup",
        "twitter:image": meta(parser, "property", "og:image"),
        "twitter:image:alt": meta(parser, "property", "og:image:alt"),
    }
    for key, expected_value in expected_twitter.items():
        if meta(parser, "name", key) != expected_value:
            errors.append(f"{relative}: {key} mismatch")
    for key in ("twitter:title", "twitter:description"):
        if not (meta(parser, "name", key) or "").strip():
            errors.append(f"{relative}: missing {key}")
    if meta(parser, "name", "twitter:site") != "@akasammythepup" or meta(parser, "name", "twitter:creator") != "@akasammythepup":
        errors.append(f"{relative}: social identity metadata mismatch")

    if [item.get("href") for item in head_links(parser, "author")] != ["/about/"]:
        errors.append(f"{relative}: rel=author must identify /about/")
    if [item.get("href") for item in head_links(parser, "describedby")] != [f"{BASE}/llms.txt"]:
        errors.append(f"{relative}: rel=describedby must identify llms.txt")
    if [item.get("href") for item in head_links(parser, "image_src")] != [meta(parser, "property", "og:image")]:
        errors.append(f"{relative}: image_src must match og:image")
    xfn_profiles = {item.get("href") for item in head_links(parser, "me")}
    expected_xfn = {"https://bsky.app/profile/akasammythepuppy.me", "https://github.com/foulfoxhacks"}
    if not expected_xfn.issubset(xfn_profiles):
        errors.append(f"{relative}: XFN rel=me profile set mismatch")
    if "itemscope" not in parser.body_attributes or parser.body_attributes.get("itemid") != f"{page_url}#page":
        errors.append(f"{relative}: WebPage body microdata mismatch")
    if not any(item.get("itemprop") == "mainContentOfPage" for item in parser.main_attributes):
        errors.append(f"{relative}: main element lacks mainContentOfPage microdata")
    if not any(value in {"https://schema.org/WebPage", "https://schema.org/ProfilePage", "https://schema.org/CollectionPage"} for value in parser.itemtypes):
        errors.append(f"{relative}: missing WebPage-family microdata itemtype")

    if not parser.json_ld:
        errors.append(f"{relative}: missing JSON-LD")
    else:
        try:
            nodes = graph_nodes(parser)
            types = set().union(*(node_types(node) for node in nodes))
            if "WebSite" not in types or "Person" not in types:
                errors.append(f"{relative}: JSON-LD graph lacks WebSite or Person")
            page_types = {"WebPage", "ProfilePage", "CollectionPage", "Blog", "BlogPosting", "Article"}
            page_nodes = [
                node for node in nodes
                if node.get("url") == page_url and node_types(node).intersection(page_types)
            ]
            if not page_nodes:
                errors.append(f"{relative}: JSON-LD graph lacks the canonical page entity")
            else:
                page_node = page_nodes[0]
                keywords = keyword_list(page_node.get("keywords"))
                if not 3 <= len(keywords) <= 12:
                    errors.append(f"{relative}: canonical page entity needs 3-12 specific keywords")
                elif len({keyword.casefold() for keyword in keywords}) != len(keywords):
                    errors.append(f"{relative}: canonical page entity has duplicate keywords")
                elif [keyword.casefold() for keyword in keywords] != [keyword.casefold() for keyword in page_keywords]:
                    errors.append(f"{relative}: meta and JSON-LD keywords differ")
                for relation in ("author", "publisher"):
                    if page_node.get(relation) != {"@id": f"{BASE}/#sammy"}:
                        errors.append(f"{relative}: page JSON-LD {relation} mismatch")
                if not page_node.get("primaryImageOfPage") or not page_node.get("image"):
                    errors.append(f"{relative}: page JSON-LD lacks primary image relationships")

            website = next((node for node in nodes if "WebSite" in node_types(node)), {})
            if not str(website.get("name") or "").strip() or website.get("publisher") != {"@id": f"{BASE}/#sammy"}:
                errors.append(f"{relative}: WebSite publisher identity mismatch")
            person = next((node for node in nodes if "Person" in node_types(node)), {})
            aliases = set(person.get("alternateName") or [])
            if person.get("name") != "Sammy The Femboy Puppy" or person.get("url") != f"{BASE}/" or person.get("email") != "mailto:contact@akasammythepuppy.me" or not ("AKASammyThePuppy" in aliases and aliases <= {"AKASammyThePuppy", "Sammy The Puppy", "Sammy The Foxxo"}):
                errors.append(f"{relative}: Person identity mismatch")

            breadcrumbs = [node for node in nodes if "BreadcrumbList" in node_types(node)]
            if route == "/":
                if breadcrumbs:
                    errors.append(f"{relative}: homepage must not fabricate a parent breadcrumb")
            elif not breadcrumbs:
                errors.append(f"{relative}: missing BreadcrumbList")
            else:
                items = breadcrumbs[0].get("itemListElement") or []
                positions = [item.get("position") for item in items if isinstance(item, dict)]
                final_item = items[-1].get("item") if items and isinstance(items[-1], dict) else None
                if len(items) < 2 or positions != list(range(1, len(items) + 1)) or final_item != page_url:
                    errors.append(f"{relative}: invalid ordered BreadcrumbList")
        except Exception as exc:
            errors.append(f"{relative}: invalid JSON-LD: {exc}")

    for index, link in enumerate(parser.links, 1):
        href = (link.get("href") or "").strip()
        if not href or href.lower().startswith("javascript:"):
            errors.append(f"{relative}: link {index} has an incomplete href")
            continue
        # Links are checked for an accessible NAME, not for a title attribute. This parser sees
        # attributes only, so the name check lives in tools/test-link-names.mjs, which can read a
        # link's text and any contained image's alt text. Requiring a title here is what produced
        # 1,316 anchor titles that duplicated their own visible link text.
        if link.get("target") == "_blank":
            rel_values = set((link.get("rel") or "").split())
            if not {"noopener", "noreferrer"}.issubset(rel_values):
                errors.append(f"{relative}: link {index} opens a new tab without noopener noreferrer")
        normalized_href = href.rstrip("/")
        if normalized_href in {"https://bsky.app/profile/akasammythepuppy.me", "https://github.com/foulfoxhacks"} and "me" not in (link.get("rel") or "").split():
            errors.append(f"{relative}: official profile link {index} lacks XFN rel=me")
        if href.startswith(("http://", "https://", "mailto:", "tel:")):
            continue
        if href in WORKER_CONTENT_LINKS or href in WORKER_STATUS_LINKS:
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
        # An image's accessible name is its alt text, already required above. A title copied from
        # alt only adds a tooltip, so it is no longer required.
        src = image.get("src", "")
        if not src.strip():
            errors.append(f"{relative}: image {index} has an incomplete src")
        if src.startswith("/") and not dist_target(src).exists():
            errors.append(f"{relative}: image {index} target missing {src}")

    for source in parser.sources:
        for candidate in (source.get("srcset") or "").split(","):
            src = candidate.strip().split(" ", 1)[0]
            if src.startswith("/") and not dist_target(src).exists():
                errors.append(f"{relative}: source target missing {src}")

# Permanent media page: protect the owner's brief independently of metadata.
press_path = DIST / "press/index.html"
if press_path.exists():
    press_html = press_path.read_text(encoding="utf-8")
    press_parser = parsers["press/index.html"]
    for bio_id, minimum, maximum in (("quick-bio-copy", 50, 75), ("full-bio-copy", 150, 250)):
        match = re.search(r'<(p|div)\b[^>]*id="' + bio_id + r'"[^>]*>(.*?)</\1>', press_html, re.S)
        if not match:
            errors.append(f"press: missing {bio_id}")
            continue
        bio_parser = DocumentParser()
        bio_parser.feed(match.group(2))
        count = len(" ".join(bio_parser.text).split())
        if not minimum <= count <= maximum:
            errors.append(f"press: {bio_id} has {count} words; expected {minimum}-{maximum}")
    for section in ("quick-bio", "full-bio", "official-names", "areas-of-work", "projects", "founder", "official-profiles", "media-assets", "media-usage", "press-contact"):
        if section not in press_parser.ids:
            errors.append(f"press: missing section {section}")
    for name in ("Sammy The Femboy Puppy", "AKASammyThePuppy", "Sammy The Puppy", "Sammy The Foxxo", "SEO-INDEX VariScripts", "PearConnect", "TikCord Presence", "UnityCord Presence", "Rank Math for Next.js", "Mello Zone Furry Community"):
        if name not in " ".join(press_parser.text):
            errors.append(f"press: missing requested identity or project {name}")
    downloads = [link for link in press_parser.links if "download" in link]
    expected_downloads = {
        "/assets/images/portfolio/marshmello-masc-01.webp",
        "/assets/images/profile-sammy-4x3.jpg",
        "/assets/images/site-logo-512.webp",
        "/assets/images/profile-sammy-16x9.jpg",
    }
    if len(downloads) != 4 or {link.get("href") for link in downloads} != expected_downloads:
        errors.append("press: four approved media downloads must remain available")
    if not any(link.get("href") == "/connect/#contact" for link in press_parser.links):
        errors.append("press: existing interview contact route missing")
    if not any(link.get("href") == "https://en.wikifur.com/wiki/User:Akasammythepuppy" for link in press_parser.links):
        errors.append("press: verified WikiFur user page missing")
    if 'datetime="2026-09-07"' not in press_html:
        errors.append("press: requested last-updated date missing")
    if not (DIST / "press.md").exists():
        errors.append("press: alternate Markdown representation missing")

titles = ["".join(parser.title).strip().casefold() for parser in parsers.values()]
descriptions = [(meta(parser, "name", "description") or "").strip().casefold() for parser in parsers.values()]
if len(set(titles)) != len(titles):
    errors.append("canonical pages must have unique titles")
if len(set(descriptions)) != len(descriptions):
    errors.append("canonical pages must have unique descriptions")

not_found_path = DIST / "404.html"
if not not_found_path.exists():
    errors.append("404.html: missing built error page")
else:
    not_found = parse(not_found_path)
    if canonical(not_found):
        errors.append("404.html: error page must not declare a canonical URL")
    for crawler_meta in ("robots", "googlebot", "bingbot"):
        if meta(not_found, "name", crawler_meta) != "noindex, follow":
            errors.append(f"404.html: {crawler_meta} must be noindex, follow")
    for identity_meta in ("author", "publisher"):
        if meta(not_found, "name", identity_meta) != "Sammy The Femboy Puppy":
            errors.append(f"404.html: {identity_meta} mismatch")
    if not keyword_list(meta(not_found, "name", "keywords")):
        errors.append("404.html: missing keywords")
    for key in ("og:type", "og:site_name", "og:locale", "og:title", "og:description", "og:image", "og:image:secure_url", "og:image:type", "og:image:width", "og:image:height", "og:image:alt"):
        if not (meta(not_found, "property", key) or "").strip():
            errors.append(f"404.html: missing {key}")
    for key in ("twitter:card", "twitter:site", "twitter:creator", "twitter:title", "twitter:description", "twitter:image", "twitter:image:alt"):
        if not (meta(not_found, "name", key) or "").strip():
            errors.append(f"404.html: missing {key}")
    if not_found.h1 != 1 or not_found.h1_attributes[0].get("itemprop") != "name":
        errors.append("404.html: expected one microdata-backed H1")
    if "itemscope" not in not_found.body_attributes or not_found.body_attributes.get("itemtype") != "https://schema.org/WebPage":
        errors.append("404.html: missing WebPage microdata")
    try:
        not_found_nodes = graph_nodes(not_found)
        not_found_types = set().union(*(node_types(node) for node in not_found_nodes))
        if not {"WebSite", "Person", "WebPage"}.issubset(not_found_types):
            errors.append("404.html: incomplete JSON-LD identity graph")
    except Exception as exc:
        errors.append(f"404.html: invalid JSON-LD: {exc}")

for relative, source_name in SOURCES.items():
    if relative not in parsers:
        continue
    source_text = authored_text(SOURCE / "src" / "page-source" / source_name)
    built_text = authored_text(DIST / relative)
    if source_text != built_text:
        errors.append(f"{relative}: visible authored text changed during Astro build")

# /work/ shows the home page's three latest posts, one per source (docs/page-flow.md).
for relative, expected_containers in [("index.html", 1), ("work/index.html", 1)]:
    counts = social_feed_counts(DIST / relative)
    if len(counts) != expected_containers:
        errors.append(f"{relative}: expected {expected_containers} static social-feed container(s), found {len(counts)}")
    elif any(count < 1 for count in counts):
        errors.append(f"{relative}: a social-feed container has no build-rendered card")
# One card per shown platform, three at most: linked and not switched off on the console
# (shownPlatforms in src/lib/feed-render.js reads the same `shown`/`configured` fields).
social_snapshot = json.loads((SOURCE / "public/assets/data/social-feed.json").read_text(encoding="utf-8"))
social_sources = social_snapshot.get("sources") or {}
shown_platforms = [
    platform for platform in ("tiktok", "instagram", "bluesky", "youtube", "facebook")
    if platform in social_sources and (
        social_sources[platform]["shown"] if isinstance(social_sources[platform].get("shown"), bool)
        else social_sources[platform].get("configured") is not False
    )
] if social_sources else ["tiktok", "instagram", "bluesky", "youtube", "facebook"]
for relative in ("index.html", "work/index.html"):
    if (DIST / relative).exists() and social_feed_counts(DIST / relative) != [min(3, len(shown_platforms))]:
        errors.append(f"{relative}: must contain one build-rendered card for each shown social platform, three at most")
if (DIST / "index.html").exists() and homepage_feed_structure(DIST / "index.html") != (1, 1):
    errors.append("index.html: homepage feed footer must remain inside the feed content shell")

community = parsers.get("community/index.html")
if community:
    feed_items = json.loads((SOURCE / "public/assets/data/mellozone-blog.json").read_text(encoding="utf-8"))["items"][:3]
    cards = [link for link in community.links if "community-blog-card" in link.get("class", "").split()]
    if len(cards) != len(feed_items) or not feed_items:
        errors.append("community/index.html: expected three build-rendered community cards")
    for item in feed_items:
        if not any(link.get("href") == item["url"] and link.get("title") == item["title"] for link in cards):
            errors.append("community/index.html: rendered article does not match authoritative community JSON")
        if item["title"] not in " ".join(community.text):
            errors.append("community/index.html: article headline is absent from initial HTML")

source_robots = SOURCE / "public" / "robots.txt"
built_robots = DIST / "robots.txt"
if not source_robots.exists() or not built_robots.exists():
    errors.append("robots.txt must be served from astro/public/robots.txt")
elif source_robots.read_bytes() != built_robots.read_bytes():
    errors.append("dist/robots.txt does not match astro/public/robots.txt")
else:
    robots_text = built_robots.read_text(encoding="utf-8")
    for marker in ["User-agent: *", "Allow: /", "Sitemap: https://akasammythepuppy.me/sitemap.xml", "Sitemap: https://akasammythepuppy.me/video-sitemap.xml"]:
        if marker not in robots_text:
            errors.append(f"robots.txt missing {marker}")
    crawler_policy = RobotFileParser()
    crawler_policy.parse(robots_text.splitlines())
    for crawler in ("Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Claude-SearchBot"):
        for route in (*ROUTES.values(), "/assets/css/", "/assets/js/", "/assets/images/"):
            if not crawler_policy.can_fetch(crawler, f"{BASE}{route}"):
                errors.append(f"robots.txt blocks {crawler} from {route}")
    # The policy header reserves the site from dedicated training and bulk-dataset crawlers. Until
    # 2026-11-26 their group said Allow: / with no Content-Signal, the opposite of that policy.
    # Read as RFC 9309 does (a crawler obeys the group naming it exactly, else *), not with
    # urllib.robotparser, which some Python versions match by substring: there "Applebot" (allowed)
    # answered for "Applebot-Extended" and failed this check in CI only.
    for crawler in ("GPTBot", "ClaudeBot", "CCBot", "Google-Extended", "Applebot-Extended", "Bytespider", "meta-externalagent"):
        rules = robots_rules_for(robots_text, crawler)
        if ("disallow", "/") not in rules or ("allow", "/") in rules:
            errors.append(f"robots.txt lets training crawler {crawler} fetch /")

# The Person check above covers canonical pages only, so nothing noticed the 404 page giving its
# contact address as contact@akasammythepup.me. Every mail link in every built page must use the
# site's own domain.
for built_page in sorted(DIST.rglob("*.html")):
    for address in re.findall(r"mailto:([^\"'?&\s<>]+)", built_page.read_text(encoding="utf-8")):
        if not address.endswith("@akasammythepuppy.me"):
            errors.append(f"{built_page.relative_to(DIST).as_posix()}: mail link to {address} is not on akasammythepuppy.me")

source_security = SOURCE / "public" / ".well-known" / "security.txt"
built_security = DIST / ".well-known" / "security.txt"
if not source_security.exists() or not built_security.exists():
    errors.append("RFC 9116 security.txt is missing")
elif source_security.read_bytes() != built_security.read_bytes():
    errors.append("built security.txt differs from its source")
else:
    security_text = built_security.read_text(encoding="utf-8")
    for marker in ["Contact: mailto:contact@akasammythepuppy.me", "Preferred-Languages: en", f"Canonical: {BASE}/.well-known/security.txt"]:
        if marker not in security_text:
            errors.append(f"security.txt missing {marker}")
    expires_match = re.search(r"(?m)^Expires:\s*(\S+)\s*$", security_text)
    if not expires_match:
        errors.append("security.txt missing Expires")
    else:
        try:
            expires = datetime.fromisoformat(expires_match.group(1).replace("Z", "+00:00"))
            now = datetime.now(timezone.utc)
            if not now < expires <= now + timedelta(days=366):
                errors.append("security.txt Expires must be in the future and no more than 366 days away")
        except ValueError:
            errors.append("security.txt Expires is not a valid ISO 8601 timestamp")

redirects = (SOURCE / "public" / "_redirects").read_text(encoding="utf-8")
if "/security.txt /.well-known/security.txt 301" not in redirects:
    errors.append("_redirects must send /security.txt to the RFC 9116 location")

source_llms = SOURCE / "public" / "llms.txt"
built_llms = DIST / "llms.txt"
if not source_llms.exists() or not built_llms.exists():
    errors.append("llms.txt is missing")
elif source_llms.read_bytes() != built_llms.read_bytes():
    errors.append("built llms.txt differs from its source")
else:
    llms_text = built_llms.read_text(encoding="utf-8")
    for markdown_path in ("/index.md", "/about.md", "/work.md", "/community.md", "/schedule.md", "/live.md", "/connect.md"):
        if f"{BASE}{markdown_path}" not in llms_text:
            errors.append(f"llms.txt missing page representation {markdown_path}")
    for route in ("/blog/", "/changelog/"):
        if f"{BASE}{route}" not in llms_text:
            errors.append(f"llms.txt missing primary route {route}")
    for machine_path in ("/robots.txt", "/sitemap.xml", "/.well-known/security.txt"):
        if f"{BASE}{machine_path}" not in llms_text:
            errors.append(f"llms.txt missing discovery link {machine_path}")

interaction_source = (SOURCE / "public" / "assets" / "js" / "site-v18.js").read_text(encoding="utf-8")
motion_source = (SOURCE / "public" / "assets" / "js" / "site-motion.js").read_text(encoding="utf-8")
for marker in ["reveal-pending", "staticSocialFeedsReady", "revealFallback"]:
    if marker not in interaction_source:
        errors.append(f"interaction script missing rendering-resilience marker {marker}")
if "installRevealMotion" in motion_source:
    errors.append("motion script must not install a second reveal observer")
for marker in ["runLoader", "startHeroMotion", "loader-running", "sammy-intro-seen"]:
    if marker in motion_source:
        errors.append(f"motion script must not restore the startup intro: {marker}")
home_css = (SOURCE / "public" / "assets" / "css" / "site-home-v19.min.css").read_text(encoding="utf-8")
# The startup intro (a loading overlay and timed title entrances) stays out. Slow ambient motion in
# the hero, which delays nothing, was approved again by Sammy on 2026-10-27, so the old
# "hero-drift", "ring-spin" and "portal-breathe" names are no longer blocked.
for marker in ["site-loader", "title-in"]:
    if marker in home_css:
        errors.append(f"homepage CSS must not restore startup animation: {marker}")
for relative in ROUTES:
    html = (DIST / relative).read_text(encoding="utf-8")
    if ".reveal:not(.reveal-pending){opacity:1;transform:none}" not in html:
        errors.append(f"{relative}: missing fail-open reveal styling")
    if "data-site-loader" in html:
        errors.append(f"{relative}: blocking intro markup must not return")
    if "data-layout-safety" not in html or "html,body{width:100%;min-width:0;max-width:100%}" not in html:
        errors.append(f"{relative}: missing responsive layout boundary styling")

headers = (SOURCE / "public" / "_headers").read_text(encoding="utf-8")
if headers.count("X-Robots-Tag: index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1") < 9:
    errors.append("_headers has incomplete canonical X-Robots-Tag coverage")
for marker in [
    "/assets/social-cache/*",
    "/assets/community-cache/*",
    "max-age=31536000, immutable",
    "/llms.txt",
    "/.well-known/security.txt",
    "/robots.txt",
    "/sitemap.xml",
    "/video-sitemap.xml",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Type: application/xml; charset=utf-8",
]:
    if marker not in headers:
        errors.append(f"_headers missing cache marker {marker}")

wrangler = (SOURCE / "wrangler.jsonc").read_text(encoding="utf-8")
for marker in ['"directory": "./dist"', '"/*"', '"!/assets/*"', '"!/*.txt"', '"!/*.xml"']:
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
    sitemap_urls = [node.text for node in tree.findall("s:url/s:loc", namespace)]
    expected = [f"{BASE}{route}" for route in ROUTES.values() if not archive_noindex(route)]
    if set(sitemap_urls) != set(expected):
        errors.append(f"sitemap canonical inventory mismatch; missing={sorted(set(expected) - set(sitemap_urls))}, extra={sorted(set(sitemap_urls) - set(expected))}")
    if sitemap_urls[:len(SOURCES)] != expected[:len(SOURCES)]:
        errors.append("sitemap primary pages are not in canonical navigation order")
    if len(sitemap_urls) != len(set(sitemap_urls)):
        errors.append("sitemap contains duplicate canonical URLs")
except Exception as exc:
    errors.append(f"invalid sitemap.xml: {exc}")

# Scheduled posts: only a draft carries publishAt, as a date and time with its offset
# (tools/audit_schedule.py). Drafts aren't built, so this reads the source files.
for section in ("blog", "changelog"):
    for source_entry in sorted((SOURCE / "src" / "content" / section).glob("*.md")):
        if not source_entry.name.startswith("_"):
            errors.extend(schedule_errors(f"src/content/{section}/{source_entry.name}", source_entry.read_text(encoding="utf-8")))

if errors:
    print("Astro release audit failed:")
    for error in errors:
        print(f"- {error}")
    raise SystemExit(1)

print(f"Astro release audit passed: {len(ROUTES)} canonical pages, feeds, schemas, links, images, sitemap, and Cloudflare policy.")