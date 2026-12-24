---
title: "Forms, one inbox and spam controls in the admin console"
summary: "The admin console can now build forms, read form submissions, guestbook messages and reports in one inbox, score spam, keep blocklists and purge old messages."
date: 2026-12-24
slug: admin-forms-inbox
keywords:
  - admin console
  - forms
  - inbox
  - spam scoring
  - retention
---

The admin console has the forms and moderation part of its plan (phase 6). No public page carries a form yet; that stays Sammy's choice.

**Forms.** A form has a name, an address name and up to 20 fields (short text, email address, long text, choice from a list or checkbox), each with a label, help text and a required flag. A form starts switched off. The form's page shows plain HTML to paste into a page. The site Worker takes submissions at `/api/forms/<name>` only for a form that is switched on. It checks each submission against the form's fields and refuses other origins and anything over 32 KB. Each visitor is limited to five a minute (a new `FORMS_LIMIT` rate limit, keyed by a hash, so no address is kept), and each form to an hourly total that is set on the form. A submission keeps only the form's own fields: no IP address or browser details.

**One inbox.** `/admin/inbox` lists form submissions, guestbook messages waiting for approval and reports, newest first. It can be filtered by source, form, state and date. Each message is new, read, archived or spam, and can be marked one at a time or in bulk. A detail view shows everything sent and the reasons for its spam score. A guestbook message can be approved there; approving and deleting guestbook messages and reports still go through the site Worker. The Guestbook and Reports pages are unchanged. The sidebar badge counts new form submissions.

**Spam scoring.** Every message gets the same score for the same content: a point a link (up to five), 3 for a blocked word, 5 for a blocked domain, 10 for a blocked email address, 10 for the hidden honeypot field, 4 for a submit under three seconds after the form was shown (when the page says when), and 4 for content already sent. A form submission at or above the threshold (5 unless changed) goes straight to spam. Guestbook messages and reports are scored each time the inbox opens; marking one never changes the guestbook entry or the report itself.

**Blocklists, retention and purge.** The Blocklists page adds and removes words, domains and email addresses. Spam and retention sets the threshold and how many days each kind is kept: form submissions (365), form spam (30), guestbook messages marked spam or archived (30) and reports marked spam or archived (90). Approved guestbook messages are never removed. A new daily `inbox-retention` job on the site clock removes what is past its time. The same page can remove it at once after a typed confirmation. Every change in these pages goes in the activity log, without the message text.

New database tables are in migration 0011 (`forms`, `form_submissions`, `inbox_states`, `inbox_blocklist`, `inbox_settings`). Until it is applied, each page and the job say they are waiting for it, and the form address answers "unavailable".

Verification: console `test:unit`, `build`, `test:built` and `wrangler deploy --dry-run`; site `test:delivery`, `build`, `test:worker`, `test:built` and the release audit. Counts are in the regression log. `test:browser` and `test:a11y` were not run locally.
