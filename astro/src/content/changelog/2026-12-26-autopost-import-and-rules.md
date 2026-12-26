---
title: "Autopost: import a week's JSON, and posting rules"
summary: "The Autopost panel imports a whole week from JSON, checked for four posts a day, copies past weeks, and adds days off, late limits and default platforms."
date: 2026-12-26
slug: autopost-import-and-rules
keywords:
  - autopost
  - admin console
  - JSON import
  - scheduling
---

The Autopost panel in the admin console can now take a whole week at once. Choose the week's JSON file, or paste it, and the console checks it the way it checks a committed week: times in New York time, at least 45 minutes apart, not before 8 AM, hashtags in their own list, and every post within each platform's length. On top of that it must have four posts on each of its seven days, and every post must still be in the future. It comes in as a draft unless "Approve it on import" is ticked. "Replace it" overwrites an existing week, but not an approved week that has already started, since some of its posts may have gone out. The panel shows the format with an example, and each week's page shows that week as JSON to copy, edit elsewhere and import again.

**Copy a week** starts a new draft from an earlier week, with the same days, times, platforms and words, to rewrite before approving.

**Posting rules** sit next to the switches:

- the number of posts a day an imported week needs (four by default);
- days off, when nothing is sent;
- how late a missed post may still go out (three hours by default);
- how many posts one five-minute run of the clock may send;
- which platforms a new post starts with.

They apply from the clock's next run, with no rebuild.

The daily posting time boxes were drawn as small empty circles, so the saved times couldn't be read or changed. They're full-width time fields again.
