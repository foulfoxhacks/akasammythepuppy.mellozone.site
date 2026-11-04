---
title: "Headings that fit in every font, and a check that means it"
summary: "A check that had failed on every release since 27 October was partly right: some headings split mid-word in fonts phones use, because their width followed the font's digits. Those headings are fixed, and the check now measures a representative font."
description: "Headings no longer split mid-word in fonts phones use, and the release check that had failed since 27 October now measures a representative font."
date: 2026-11-03
updated: "2026-11-03"
slug: headings-fit-every-font
keywords:
  - responsive typography
  - system fonts
  - hyphenation
  - continuous integration
  - Sammy The Femboy Puppy
---

The Validate workflow had failed on every push since the translated pages arrived, at the check that
text fits at every screen width. It passed on the development machine, so it looked like a false
alarm. Half of it was.

## What was wrong

- **The check measured a font almost nobody sees.** The site uses each visitor's system font, and the
  Linux machine running the check falls back to DejaVu Sans, which is much wider than a phone's font.
- **Some of it was real anyway.** Measured with Arial, whose widths are close to the fonts phones use,
  43 problems remained, down to nine cases. "Development" split mid-word in the English home page's
  heading at every screen width.
- **The cause was the unit.** Those headings set their width in `ch`, the width of a zero in the
  current font. A font with narrower digits shrank the box, even though the words were barely any
  narrower. The development machine's heavy Segoe UI has wide digits, which hid it.

## What changed

- **Display headings are sized in `em`,** which does not change with the font: the home page's section
  titles, page hero titles, the community hero and two About headings. They keep the proportions they
  had on the development machine.
- **Words too long for their heading in translation** can now break at a proper hyphen: Spanish,
  German, French and Russian each gained words in their hyphenation lists.
- **The check now measures Liberation Sans,** which has Arial's widths and ships with Chrome on Linux.
- **The check says what it measured.** A new step asks Chrome which font it really used and fails if it
  is the wrong one, so a change to the build machine cannot quietly move every result to another font.

## Verification

- Standing in for the fonts with ones on the development machine, Verdana reproduced the failures (116
  against 129 on the build machine, in nearly the same languages), which confirmed the cause, and
  Arial found the real problems.
- After the fixes, the full text check passes in Arial and in the native font.
- The full Validate sequence passed, including `test:browser` and `test:a11y`.
- Liberation Sans itself could only be measured on the build machine, so the first Validate run after
  this release is the real check.
