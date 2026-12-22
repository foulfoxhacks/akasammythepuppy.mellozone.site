---
title: "Names, not numbers"
summary: "The numbering is gone. Plates, projects, sections and chapters are now called by their names, and the home page no longer shows a placeholder for the blog."
description: "foulfoxhacks.dev drops its numbering systems and the blog placeholder: plates, sections and chapters go by their names."
date: 2026-12-21
slug: names-not-numbers
keywords:
  - foulfoxhacks.dev
  - design
  - navigation
---

The Exploded view rebuild labelled everything with a number. This revision removes the numbering
and calls each thing by its name.

## What changed

- **Plates go by name.** The bill of materials on the [home page](/) and the callouts in the 3D
  assembly now name each plate (Brow, Left ear, Right ear, Left cheek, Right cheek, Muzzle). The
  project's name appears beside the plate when you point at it. The part numbers are gone.
- **Project pages** no longer carry a part number in the title block, the part drawing, the
  directory or the related projects. The drawing's labels name the plates, and related projects show
  their category.
- **The header and footer** list sections without numbers. Section heads on the home page lose their
  section markers, the method steps lose their operation codes, and the capabilities lose their counters.
- **Chapters and lists** on project pages are no longer numbered. Feature lists, the contents and the
  install commands' line numbers are gone too.
- **The [changelog](/changelog/)** lists entries by date, without revision numbers. The home page
  figure loses its figure number.
- **No blog placeholder on the home page.** The Blog column appears once there is a post to show.

## Checks

The built-site checks, the Worker tests and the Chrome browser suite (axe accessibility, overflow at
phone, tablet and desktop widths, links, menu, display settings and the 3D scene with its fallbacks)
were run before this was published.
