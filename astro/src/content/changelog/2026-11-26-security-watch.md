---
title: "A security watch checks every package the site installs, every six hours"
summary: "The site now checks every package version its projects install against public vulnerability databases (OSV, NVD and CISA's list of vulnerabilities being exploited) every six hours, and the admin console has a Security page that shows the results."
description: "A scheduled check of the site's dependencies against OSV, NVD and CISA's Known Exploited Vulnerabilities catalog, with a Security page in the admin console."
searchTitle: "Security watch for the site's dependencies"
date: 2026-11-26
slug: security-watch
keywords:
  - website
  - security
  - Sammy The Femboy Puppy
---

The site is built from open-source packages, and new vulnerabilities are published in them all
the time. Until now that was only noticed when someone ran a check by hand. The site now checks
for itself.

## What changed

- **Every installed package, every six hours.** At build time the site lists every package version
  installed by its five projects (the creator site, the admin console, the developer site, the
  social poller and The Foxxo Den), 682 versions today, from their lockfiles. Every six hours the
  site's own clock checks that list against public databases:
  - [OSV](https://osv.dev/), which gathers the GitHub Advisory Database and npm's advisories, for
    which versions are affected and which version fixes them;
  - [NVD](https://nvd.nist.gov/), for each CVE's official severity score;
  - [CISA's Known Exploited Vulnerabilities catalog](https://www.cisa.gov/known-exploited-vulnerabilities-catalog),
    for anything attackers are already using, with the date CISA set for fixing it.
- **A Security page in the admin console.** It shows when the check last ran, a chart of findings
  by severity, and each finding with its advisory, CVE, severity score, fixed version and which
  project uses it. Known-exploited findings come first. A Run now button checks immediately.
- **Honest about gaps.** Packages installed from release downloads instead of the npm registry
  (Sammy's own Ametherian modules) aren't in any of those databases, so the page lists them as not
  covered instead of counting them as clean.
- **A command for development.** `npm run audit:security` runs the same check from a computer and
  fails when anything is known to be exploited, critical or high.
- **Nothing about visitors leaves the site.** Only package names and versions are sent to the
  databases.

## Verification

New tests cover reading each database's answers, the ranking, the limit on requests per run and
how later runs finish from the cache, a clean result, the Run now limit, and the console's
severity grouping. The creator site's and the console's checks passed.
