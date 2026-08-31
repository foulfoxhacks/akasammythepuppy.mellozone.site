#!/usr/bin/env python3
"""Repository-side search-discovery regression checks for the creator property."""
from pathlib import Path
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://akasammythepuppy.mellozone.site"
PATHS = ["/", "/about/", "/work/", "/community/", "/schedule/", "/live/", "/connect/"]
EXPECTED = {BASE + path for path in PATHS}
EXPECTED_TITLES = {
    "index.html": "Sammy The Femboy Puppy | VRChat Creator & Developer",
    "about/index.html": "About Sammy The Femboy Puppy | Creator Biography",
    "work/index.html": "Sammy's Work & Skills | VRChat, Web & Creator Systems",
    "community/index.html": "Sammy's Community Work | Mello Zone & VRChat",
    "schedule/index.html": "Sammy's Schedule | Streams, VRChat & Creator Events",
    "live/index.html": "Sammy Live | Twitch & VRChat Streams",
    "connect/index.html": "Official Sammy Links | Streaming, Social, Gaming & VRChat",
}

def visible_text(source: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", source)).strip()

errors = []
robots = (ROOT / "robots.txt").read_text(encoding="utf-8")
if f"Sitemap: {BASE}/sitemap.xml" not in robots:
    errors.append("repository robots fallback is missing the canonical sitemap declaration")
if re.search(r"^Disallow:\s*/\s*$", robots, re.M | re.I):
    errors.append("repository robots fallback blocks the whole site")

try:
    root = ET.parse(ROOT / "sitemap.xml").getroot()
    namespace = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = [node.text.strip() for node in root.findall("sm:url/sm:loc", namespace) if node.text]
    if set(locs) != EXPECTED or len(locs) != len(EXPECTED):
        errors.append(f"sitemap canonical inventory mismatch: {locs}")
    if len(set(locs)) != len(locs):
        errors.append("sitemap contains duplicate URLs")
    if any(re.search(r"\.(?:html|md)(?:$|[?#])", url, re.I) for url in locs):
        errors.append("sitemap contains legacy HTML or Markdown mirrors")
except Exception as exc:
    errors.append(f"sitemap.xml is invalid XML: {exc}")

for path in ["index.html", "about/index.html", "work/index.html", "community/index.html", "schedule/index.html", "live/index.html", "connect/index.html"]:
    html = (ROOT / path).read_text(encoding="utf-8")
    if 'name="robots"' not in html or "index, follow" not in html:
        errors.append(f"{path} does not explicitly remain index/follow")
    title_match = re.search(r"<title>(.*?)</title>", html, re.I | re.S)
    title = re.sub(r"\s+", " ", title_match.group(1)).replace("&amp;", "&").strip() if title_match else ""
    if title != EXPECTED_TITLES[path]:
        errors.append(f"{path} search title drifted: {title!r}")
    if len(title) > 65:
        errors.append(f"{path} search title exceeds 65 characters")
    if len(re.findall(r"<h1\b", html, re.I)) != 1:
        errors.append(f"{path} must expose exactly one H1")

index_html = (ROOT / "index.html").read_text(encoding="utf-8")
community_html = (ROOT / "community/index.html").read_text(encoding="utf-8")
index_text = visible_text(index_html)
community_text = visible_text(community_html)
if "Mello Zone" in EXPECTED_TITLES["index.html"]:
    errors.append("creator homepage title must not target the Mello Zone community query")
for marker in [
    "VRChat creator, streamer, developer, community builder",
    "Mello Zone is one of my largest community projects",
    "The canonical community information belongs on",
    "Official Creator Links",
]:
    if marker not in index_text:
        errors.append(f"creator homepage separation marker missing: {marker}")
if "Mello Zone Community |" in community_html:
    errors.append("creator community-work page regressed into a duplicate Mello Zone community landing page")
for marker in [
    "Community leadership portfolio",
    "The community property explains what Mello Zone is.",
    "Community publishing belongs on the community property.",
    "The community property is the place to participate.",
]:
    if marker not in community_text:
        errors.append(f"creator community-work separation marker missing: {marker}")

workflow = (ROOT / ".github/workflows/search-console-watch.yml").read_text(encoding="utf-8")
for marker in ["python tools/audit.py", "python tools/audit-search-discovery.py", "node tools/live-search-audit.mjs"]:
    if marker not in workflow:
        errors.append(f"search discovery workflow missing: {marker}")
if "search-console-watch.mjs" in workflow:
    errors.append("creator workflow still treats its unconfigured Search Console secret as authoritative")

live_audit = (ROOT / "tools/live-search-audit.mjs").read_text(encoding="utf-8")
if 'assertCrawlerRootAllowed("googlebot")' not in live_audit:
    errors.append("live search audit does not verify Googlebot root crawl permission")
if 'assertCrawlerRootAllowed("bingbot")' not in live_audit:
    errors.append("live search audit does not verify Bingbot root crawl permission")
indexnow = (ROOT / "tools/submit-indexnow.mjs").read_text(encoding="utf-8")
if "INDEXNOW_FORCE_BASELINE" not in indexnow:
    errors.append("IndexNow submitter cannot force a complete canonical baseline")
for marker in ["tools/submit-indexnow.mjs", ".github/workflows/indexnow.yml"]:
    if marker not in indexnow:
        errors.append(f"IndexNow full-baseline recovery does not react to {marker}")
indexnow_workflow = (ROOT / ".github/workflows/indexnow.yml").read_text(encoding="utf-8")
if "INDEXNOW_FORCE_BASELINE" not in indexnow_workflow:
    errors.append("IndexNow workflow does not expose the force-baseline path")

if errors:
    for error in errors:
        print(f"ERROR: {error}")
    raise SystemExit(1)

print("Search-discovery repository audit passed for distinct creator intent, Cloudflare-managed robots, Bing/Google crawlability, and 7 canonical creator routes.")
