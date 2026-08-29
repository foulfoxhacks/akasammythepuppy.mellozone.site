#!/usr/bin/env python3
"""Repository-side search-discovery regression checks for the creator property."""
from pathlib import Path
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://akasammythepuppy.mellozone.site"
PATHS = ["/", "/about/", "/work/", "/community/", "/schedule/", "/live/", "/connect/"]
EXPECTED = {BASE + path for path in PATHS}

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

workflow = (ROOT / ".github/workflows/search-console-watch.yml").read_text(encoding="utf-8")
for marker in ["python tools/audit.py", "python tools/audit-search-discovery.py", "node tools/live-search-audit.mjs"]:
    if marker not in workflow:
        errors.append(f"search discovery workflow missing: {marker}")
if "search-console-watch.mjs" in workflow:
    errors.append("creator workflow still treats its unconfigured Search Console secret as authoritative")

if errors:
    for error in errors:
        print(f"ERROR: {error}")
    raise SystemExit(1)

print("Search-discovery repository audit passed for the Cloudflare-managed robots model and 7 canonical creator routes.")
