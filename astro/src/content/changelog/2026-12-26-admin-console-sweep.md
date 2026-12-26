---
title: "Admin console: every page says what really happened"
summary: "A page-by-page sweep of the admin console: failures are told apart from results, deletes are confirmed, and two layout faults with real data are fixed."
date: 2026-12-26
slug: admin-console-sweep
keywords:
  - admin console
  - error states
  - audit log
  - layout
  - testing
---

Every page in the admin console was opened and every form that could safely be sent was sent, against a local copy of the console and its database. Each page was checked for what it shows when it works, when there is nothing to show, and when the site's main Worker can't be reached.

- **The dashboard no longer says "All clear" when it couldn't look.** If the site Worker, the monitors, the incidents, the content report or the scheduler couldn't be read, the "Needs attention" list now says which ones and that the list may be incomplete. The scheduler line says "Couldn't be read just now" instead of "Not set up".
- **A failure is no longer reported as a result.** Guestbook said a message "had already been dealt with", and Connections said a platform "wasn't recognised", when the site Worker simply didn't answer. Reports, "Send what was due" on Webhooks, and the test report did the same or showed a generic error. Each now says the site Worker couldn't be reached and nothing changed, with the matching error status.
- **No internal codes or upstream errors on the page.** Social feed, Platform integrations and Deploys could show a raw code such as `signed_out`, or the text of a failed connection. They now show only the site Worker's own explanations, and otherwise a plain sentence.
- **IndexNow is only sent from its own form.** On the SEO page, any form action the page didn't recognise fell through to sending IndexNow. It is now refused.
- **Deletes are confirmed.** Deleting a monitor, an incident or a webhook channel now says so on the page it returns to. A channel is no longer deleted when its saved webhook address couldn't be removed, so no address is left stored with nothing listing it.
- **Connection labels can be renamed and deleted.** The integration catalogue could add a label but never change or remove one. Its page now has both, each recorded in Activity, and adding one is confirmed.
- **Smaller fixes.** The System page refuses an unknown action with a message. Records pages say when the session has ended instead of "couldn't be reached". The console's plain refusal page (not found, signed out) no longer uses inline styles.
- **Two layout faults that only appear with real data.** With the 53 registry monitors added and checked, the dashboard was a few pixels wider than a phone screen. A chart's hover area reached past the chart on its first day of readings, and a long monitor name pushed its status off the edge. Both are fixed.

Checked with the console's unit tests (68), its built-Worker tests (108, including new tests for the Security page and each case above), a dry-run deploy, and the layout check at all 11 sizes on 54 pages, run against a local database with monitors, incidents, tags and settings in it. A crawl of 280 console addresses found one heading on each and no script errors. Pages that need the site Worker were checked in their error states locally and with stand-ins in the tests, not against production.
