---
title: "Setting up scheduled publishing in the admin console is easier to get right"
summary: "On the admin console's Keys page, the GitHub App's private key can now be chosen as a file instead of pasted, and a Test button checks that the saved App ID and key really work before anything depends on them."
description: "The Keys page takes the GitHub App's private key as a file and can test the saved keys against GitHub."
searchTitle: "Easier GitHub App setup on the Keys page"
date: 2026-11-26
slug: admin-keys-easier
keywords:
  - website
  - admin console
  - Sammy The Femboy Puppy
---

Scheduled publishing and the social feed both publish through the site's GitHub App, set up on
the admin console's Keys page with the App's ID and its private key. Two things made that easy
to get wrong: the key had to be copied out of a downloaded file by hand, and nothing showed
whether the saved keys worked until a scheduled post failed to appear.

## What changed

- **Choose the key file.** Next to the private key box there is now a file picker for the `.pem`
  file GitHub downloads. If the box is left empty, the file's contents are used. Files larger than
  16 KB are refused, since no key file is that big. Pasting still works.
- **Test the keys.** Once the App is set up, a **Test Scheduled publishing** button asks GitHub
  for a real access token with the saved keys, every time rather than reusing an earlier one, and
  says which repository the App can reach. When it fails it says why in plain words: an App GitHub
  doesn't know on the repository points to the App ID or the installation, and a refused signature
  points to the key. Nothing is changed by a test, and no key or token appears in the answer.

## Verification

New tests check that a test always asks GitHub for a fresh token, explains a 404 and never echoes
a credential, refuses when the App isn't set up, answers only a signed-in session, and is offered
only for the GitHub App. The console's and the creator site's checks passed.
