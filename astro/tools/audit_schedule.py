"""Scheduled posts, for the release audit (tools/audit.py).

A blog post or changelog entry can be scheduled from the admin console's editor: it stays a draft
with `publishAt`, the time it goes live, written with its offset (2026-11-20T09:00:00-05:00).
tools/publish-scheduled.mjs publishes it once that time has passed by removing both lines, so only
a draft may carry publishAt. A published entry with one was edited by hand, and a publishAt that
isn't a date and time with its offset can't be read the same way by every tool.

The same rule is in src/content.config.ts and worker/src/entries.js (PUBLISH_AT).
"""
from datetime import datetime
import re

PUBLISH_AT = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$")
FRONTMATTER = re.compile(r"\A---\n(.*?)\n---(?:\n|\Z)", re.S)


def _value(raw):
    raw = raw.strip()
    if len(raw) >= 2 and raw[0] == raw[-1] and raw[0] in "\"'":
        return raw[1:-1]
    return raw


def schedule_errors(name, text):
    """What is wrong with one entry's publishAt, as audit messages. Empty when it is fine."""
    block = FRONTMATTER.match(text.replace("\r\n", "\n"))
    if not block:
        return []
    fields = {}
    for line in block.group(1).split("\n"):
        pair = re.match(r"^([A-Za-z]\w*):\s*(.*)$", line)
        if pair:
            fields[pair.group(1)] = _value(pair.group(2))
    if "publishAt" not in fields:
        return []
    errors = []
    value = fields["publishAt"]
    if fields.get("draft") != "true":
        errors.append(f"{name}: publishAt is only for drafts; the scheduled publisher removes it when it publishes")
    if not PUBLISH_AT.match(value):
        errors.append(f"{name}: publishAt must be a date and time with its offset, like 2026-11-20T09:00:00-05:00")
    else:
        try:
            datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            errors.append(f"{name}: publishAt is not a real date and time")
    return errors
