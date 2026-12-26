---
title: "Page Studio: edit the site's pages by section"
summary: "The admin console can now rearrange, add, remove and edit the sections of the site's pages, in a draft with strict checks before publishing."
date: 2026-12-26
slug: page-studio
keywords:
  - admin console
  - page editor
  - content
  - sections
  - publishing
---

Changing a page used to mean editing its HTML file in the repository. The admin console now has **Pages**, under Content: a section-by-section editor for 20 of the site's pages.

- **Move** a section up or down among the sections beside it.
- **Add** a section from a template (text, text with buttons, three cards, or a quote). A new section can't be published until every bracketed placeholder is replaced with your own words.
- **Edit** a section's text in place, with links and bold typed as HTML, or edit the section's HTML directly.
- **Duplicate** or **remove** a section.

Changes collect in a draft that only you see. **Publish** sends the whole page to the site, which checks it against the version on GitHub again and commits it; the site rebuilds in a few minutes. If the page changed on GitHub after the draft began, nothing is published and the draft is kept.

What the checks protect:

- Nothing outside the sections changes: not the page head, not the header with its title, not the site navigation.
- New or edited sections can't hold scripts, inline styles, frames, event handlers or images from other sites. Links go only to this site, https, email or an anchor.
- Every page keeps exactly one H1, ids stay unique, and every in-page link and label still points at something.
- Some sections can only be moved: those with a form, the live-status markers the site updates automatically, parts the page's scripts use, and the press bio the media kit reads.
- A section that other pages (or the developer site) link to by anchor can't be removed.

The privacy policy, terms, COPPA, GDPR and do-not-share pages aren't in the editor. Their wording is quoted on the developer site and changes in the repository. New text shows in English on the translated pages until it is translated.

**Verification:**

- All 20 pages are read as sections (120 in all; 27 can only be moved) and pass their own checks.
- Tests cover moving, removing, duplicating and adding sections, and editing text and HTML.
- They also cover every refusal above: scripts, handlers, inline styles, outside images, a second H1, duplicate ids, broken anchors, a locked section removed by hand, a changed header and unwritten placeholders.
- The console's built-page tests run a full draft: move, add, edit, refused edits, a conflict that keeps the draft, publish and discard.
- The site Worker's tests confirm it checks again and commits only a passing page.
