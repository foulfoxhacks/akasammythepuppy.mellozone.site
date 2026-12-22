---
title: "Exploded view: foulfoxhacks.dev rebuilt"
summary: "A ground-up rebuild. The home page is an assembly drawing: a fox-mask insignia machined from six plates, one per project, with a bill of materials that names each plate. Scrolling takes the assembly apart. Every page has new type, layout and code, with no Svelte and no Tailwind."
description: "foulfoxhacks.dev rebuilt: a WebGL insignia of six machined plates, one per project, new type and layout on every page, and browser tests for accessibility."
date: 2026-12-21
slug: exploded-view
keywords:
  - foulfoxhacks.dev
  - redesign
  - Three.js
  - WebGL
  - GSAP
  - accessibility
---

This revision replaces the whole front end of foulfoxhacks.dev. The addresses, the project records,
the releases, the feeds and the Worker are unchanged. Everything a visitor sees is new.

## What changed

- **The insignia.** The [home page](/) opens on a fox mask made of six machined plates, one for each
  project. The bill of materials beside it gives every plate a part number, FFH-01 to FFH-06, and
  links it to the project's page. Point at a plate or a row and the two find each other. Scroll and
  the assembly comes apart, with each part number on a leader line. It is drawn with Three.js and
  shaded in brushed steel and copper. Without WebGL, with the save-data setting on, or if the GPU
  drops the context, the same insignia is a line drawing.
- **One geometry, everywhere.** The header mark, the drawing fallback and the part drawing at the
  top of every project page come from the same plate outlines as the 3D model.
- **New type.** Archivo for headings and interface, with its width axis fitting the home page
  wordmark to the window. Source Serif 4 for reading, and JetBrains Mono for part numbers and labels.
  Atkinson Hyperlegible is still one click away in Display.
- **Project pages read as manuals.** Each page has a title block, contents that follow along, and
  numbered chapters that answer the questions people ask: what the tool solves, what it runs on,
  how to install it, and where it falls short. Install commands have a copy button.
- **Display settings**: dark (the default), light, high contrast or the device's own setting, plus
  text size, wider spacing, a readable font, underlined links and reduced motion. The 3D scene
  follows the theme.
- **Motion is scroll-linked and stays put when asked to.** There is no scroll hijacking. With reduced
  motion, the assembly holds one half-open pose and nothing animates on arrival.
- **Smaller pages.** Svelte, Tailwind and two font families are gone. Pages other than home load
  about 3 KB of script. Three.js and GSAP load only on the home page, and only once the scene is
  close to the screen.

## Checks

Every built page is now also opened in Chrome. The checks cover console errors and failed requests,
axe accessibility rules (no serious or critical issues allowed), horizontal overflow at phone, tablet
and desktop widths, internal links, the phone menu and keyboard focus, display settings, the copy
buttons, and the scene with and without WebGL, JavaScript and motion.
