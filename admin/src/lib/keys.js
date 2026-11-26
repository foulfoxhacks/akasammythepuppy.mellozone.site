// What the Keys page accepts as the name of a group of keys. The site Worker's KEY_GROUPS
// (astro/worker/src/admin-keys.js) decides which groups exist; this only keeps the form's value to
// that shape. It once allowed letters only, which refused 'github-app' with "That change wasn't
// recognised" (2026-11-26); tools/test-unit.mjs now checks every real group against it.
export const KEY_GROUP_NAME = /^[a-z][a-z0-9-]{0,31}$/;
