---
title: "Theme Studio: site colours with contrast checks"
summary: "The admin console can now change the site's colours in the dark, light and high-contrast themes. Any change that fails a WCAG contrast check is refused."
date: 2026-12-26
slug: theme-studio
keywords:
  - admin console
  - theme
  - colours
  - accessibility
  - contrast
---

The site's colours could only be changed by editing its stylesheets. The admin console now has a **Theme** page under Settings for that.

- **Every theme.** It shows the colours of the dark design and of the light and high-contrast themes. Each theme has two sets: the home page and the parts every page shares, and the inner pages, which set their own page colours.
- **Contrast is checked before anything is saved.** Each change is measured against the pairs the pages actually use, using WCAG's contrast ratio: body and muted text need 4.5:1, and accents and focus rings need 3:1. "Check contrast" shows every pair with a preview and saves nothing. A colour that fails a pair can't be saved.
- **Saving rebuilds the site.** The colours are committed to the repository, and the site rebuilds with them in a few minutes. Each theme can be put back to its designed colours on its own.

The stylesheets themselves never change: the build applies the saved colours to the files it ships. It checks contrast again and refuses to ship a failing set. Today's site is unchanged until colours are saved.

**Verification:**

- New tests check the contrast maths against WCAG's published ratios.
- Tests refuse a failing pair, an unknown colour or a value that isn't a colour.
- The build changes only its own theme and inner-page rules, and nothing when no colours are saved.
- The token list must match the shipped stylesheets, and every one of the 69 designed pairs passes.
- The console's built-page tests run check, refuse, save and reset, and the site Worker's tests confirm it re-checks before committing.
- A saved colour was confirmed to reach the built stylesheets, and a failing one to stop the build.
