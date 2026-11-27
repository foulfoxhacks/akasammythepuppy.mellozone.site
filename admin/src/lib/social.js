// The shape of a social feed post's key (platform:id), as the site Worker's hide list stores it
// (astro/worker/src/social-feed.js ITEM_KEY). tools/test-unit.mjs checks the two agree.
export const SOCIAL_ITEM_KEY = /^(tiktok|instagram|facebook|bluesky|youtube):[\w:./@-]{1,280}$/;
