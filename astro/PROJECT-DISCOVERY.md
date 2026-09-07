# Project references and earned-link plan

The canonical developer collection is `https://akasammythepuppy.me/projects/`.
Work remains the broad portfolio; do not create duplicate keyword landing pages
for the same software. The five curated records live in `src/data/projects.json`.
Change review dates only after checking the corresponding public source and release
history. `tools/review-project-sources.mjs` collects private local review evidence;
it is not part of the visitor experience or an automatic publication workflow.

## Next actions that require a separate external-repository edit

1. Give each controlled GitHub repository a clearly labeled creator-project
   reference link to its matching `.me/projects/<slug>/` page. Preserve existing
   product homepages and documentation destinations instead of replacing useful links.
2. Add contextual links from genuine release notes or implementation tutorials.
   Link to the exact project or pinned source revision the article discusses.
3. When the software actually meets an ecosystem's inclusion rules, submit it to
   relevant package registries or curated integration directories. Do not claim an
   official integration, production maturity or endorsement that has not been earned.
4. Share substantive releases with relevant developer communities, following their
   self-promotion rules. No bulk unsolicited outreach, paid ranking links, reciprocal
   link schemes or fabricated reviews.
5. Use Google Search Console and Bing Webmaster Tools to monitor discovery,
   indexing, referral traffic and the actual incoming links. A sitemap or IndexNow
   notification does not guarantee indexing, rankings or traffic.

No external links were created on other properties by this site implementation.
The project's own pages make source evidence and stable citation URLs available
without popups, copy-button scripts or third-party repository widgets.

## Editorial evidence and screenshots

Features and install commands were reviewed against public source, not executed
against live creator accounts. The Rank Math dashboard was launched locally for
its capture with providers disconnected; this is not an end-to-end integration test.
Keep limitations prominent. UnityCord's MIT notice
is currently in its README; Rank Math attribution remains upstream plus the
independent port. Do not silently upgrade either claim in metadata.

Two images are repository-supplied UI screenshots; SEO-INDEX is a hosted-workbench
capture. Rank Math uses the real local dashboard. UnityCord uses an explicitly
labeled source-based diagram, not an invented Unity/Discord runtime screenshot.
`tools/capture-local-project-media.mjs` expects the pinned Rank Math checkout on
loopback port 4190 and rasterizes `src/assets/unitycord-integration.svg`.
Capture tools are explicit editorial actions, not build hooks. Review images before
publishing refreshed assets; retain the source revision and disconnected-state captions.

## Reference guidance

- [Google: crawlable links and contextual anchor text](https://developers.google.com/search/docs/crawling-indexing/links-crawlable)
- [Google: spam policies, including link spam](https://developers.google.com/search/docs/essentials/spam-policies)
- [Schema.org: SoftwareSourceCode](https://schema.org/SoftwareSourceCode)

This plan supports useful references and discovery, not a guaranteed authority score.
