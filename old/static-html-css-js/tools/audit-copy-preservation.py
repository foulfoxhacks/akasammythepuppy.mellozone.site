#!/usr/bin/env python3
"""Verify redesigns retain the creator copy and destination links from the archived release."""

from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
import re
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "OLD-VERSIONS" / "pre-redesign-557f424-2026-08-30.zip"
PAGES = [
    "index.html",
    "about/index.html",
    "work/index.html",
    "community/index.html",
    "schedule/index.html",
    "connect/index.html",
    "live/index.html",
]
BLOCK_TAGS = {"h1", "h2", "h3", "h4", "p", "li", "figcaption", "summary", "dt", "dd"}
SKIP_TAGS = {"script", "style", "noscript", "svg", "template"}
PRIVACY_EXCLUSIONS = {
    "contactus@mellozone.site",
    "Public professional contact only. No private residence or walk-in office is represented.",
}


def normalize(value):
    return re.sub(r"\s+", " ", value.replace("’", "'").replace(" ", " ")).strip()


class ContentParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.main_depth = 0
        self.skip_depth = 0
        self.blocks = []
        self.active = []
        self.links = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "main":
            self.main_depth += 1
        if self.main_depth and tag in SKIP_TAGS:
            self.skip_depth += 1
        if self.main_depth and not self.skip_depth and tag in BLOCK_TAGS:
            self.active.append([tag, []])
        if tag == "a":
            href = attributes.get("href", "").strip()
            if href:
                self.links.append(href)

    def handle_endtag(self, tag):
        if self.main_depth and not self.skip_depth and self.active and self.active[-1][0] == tag:
            _, parts = self.active.pop()
            text = normalize("".join(parts))
            if text:
                self.blocks.append(text)
        if self.main_depth and tag in SKIP_TAGS and self.skip_depth:
            self.skip_depth -= 1
        if tag == "main" and self.main_depth:
            self.main_depth -= 1

    def handle_data(self, data):
        if not self.main_depth or self.skip_depth:
            return
        for _, parts in self.active:
            parts.append(data)


def parse(source):
    parser = ContentParser()
    parser.feed(source)
    return parser


def stable_destination(href):
    """Exclude same-page fragments and legacy host canonical migrations."""
    if href.startswith("#") or href.startswith(("mailto:", "tel:")):
        return None
    parsed = urlparse(href)
    if parsed.netloc in {"akasammythepuppy.mellozone.site", "akasammythepuppy.me"}:
        return parsed.path.rstrip("/") or "/"
    return href.rstrip("/") if href != "/" else "/"


def main():
    failed = False
    with zipfile.ZipFile(ARCHIVE) as archive:
        for relative in PAGES:
            old = parse(archive.read(relative).decode("utf-8"))
            new = parse((ROOT / relative).read_text(encoding="utf-8"))
            new_text = "\n".join(new.blocks)

            # Very short labels are layout language rather than authored story copy.
            old_blocks = sorted({block for block in old.blocks if len(block) >= 24 and block not in PRIVACY_EXCLUSIONS})
            missing_blocks = [block for block in old_blocks if block not in new_text]

            old_links = {stable_destination(href) for href in old.links}
            new_links = {stable_destination(href) for href in new.links}
            missing_links = sorted(link for link in old_links - new_links if link)

            print(f"{relative}: preserved {len(old_blocks) - len(missing_blocks)}/{len(old_blocks)} copy blocks; "
                  f"{len(old_links) - len(missing_links)}/{len(old_links)} destinations")
            for block in missing_blocks:
                print(f"  MISSING COPY: {block}")
            for link in missing_links:
                print(f"  MISSING LINK: {link}")
            failed = failed or bool(missing_blocks or missing_links)

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
