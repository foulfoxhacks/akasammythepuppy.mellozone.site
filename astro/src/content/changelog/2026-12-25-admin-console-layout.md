---
title: "Admin console pages no longer run off the side of the screen"
summary: "A style clash made the console's notices widen pages past the screen, even on desktop. Fixed on all 54 pages, with a new check at 11 sizes."
date: 2026-12-25
slug: admin-console-layout
keywords:
  - admin console
  - layout
  - responsive design
---

An outside audit asked for the console's desktop sizing to be checked. Every console page was measured at eleven window sizes, from a 320-pixel phone to a 2560-pixel monitor. About forty of them could be wider than the window.

- **The main cause was a name clash.** The Status page's small up/down indicator and the console-wide notice box (shown for errors, missing setup and empty pages) shared the class `state`. The indicator's one-line style leaked onto every notice, so a long message pushed the page sideways, as far as 2,100 pixels wide on the Status page, even on a 1920-pixel screen. The indicator's style now applies only to the indicator, and notices wrap long words and addresses.
- **Tables on Platform integrations and Menu builder** widened the page by up to 120 pixels at 1024 pixels wide. Their hidden screen-reader labels were positioned against the page rather than the table. The table's box now holds them, so only the table scrolls.
- **At phone widths**, list rows on Status, the new-channel form under Webhooks, and the provider list under Integration catalogue were wider than the window. Rows now let each item shrink, and form columns, fieldsets and drop-downs fit their box.

A new check, `npm run test:layout` in `admin/`, opens all 54 console pages at all eleven sizes against a local copy and fails if any page is wider than its window. It passes now. The public site was measured the same way, at the same eleven sizes on ten pages, and nothing there was wider than the window.

The same review also found the outside audit's other claims out of date or now settled:
- Every page of the live site serves the latest build.
- The database changes for the media library and content review are applied, and the image bucket exists.
- The draft-preview signing key and the Web Analytics site tag are now saved on the site's Worker.
- Analytics still needs a Cloudflare API token with Account Analytics: Read access.

Checked with the console's unit tests (62), its built-Worker tests (102), a dry-run deploy, and the layout check.
