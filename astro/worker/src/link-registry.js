// The platform links registry (astro/src/data/links.json): every profile, channel and invite
// address the site links to that can change when Sammy renames an account or replaces an invite.
//
// Each entry keeps `original`, the address as the site's sources write it (pages, translations,
// structured data, the Markdown mirrors, scripts), and `current`, what it should be now. Sammy
// edits `current` from the console (Records → Platform links); the build's apply-links step
// (tools/apply-links.mjs) then rewrites every occurrence of `original` in the built site to
// `current`, so one change reaches every place the address appears without touching the sources.
//
// A match is the address with or without its scheme and "www.", followed by anything but more of a
// name, so x.com/akasammythepup never matches inside x.com/akasammythepuppy. A longer address
// under the profile, like a TikTok video's, moves with it: after a rename the old one stops working.
//
// It imports nothing, so the Worker, the console and the build can all load it.

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The address without its scheme or a leading "www.", and without a trailing slash. */
export function bareAddress(url) {
  return String(url).replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '');
}

/** The entries whose address has changed, each with the pattern that finds it. */
export function changedLinks(registry) {
  return (Array.isArray(registry) ? registry : [])
    .filter((entry) => entry && typeof entry.original === 'string' && typeof entry.current === 'string' && bareAddress(entry.original) !== bareAddress(entry.current))
    .map((entry) => {
      const bare = bareAddress(entry.original);
      const pattern = new RegExp(`(?<![A-Za-z0-9.@/-])(https?:\\/\\/)?(www\\.)?${escape(bare)}(?![A-Za-z0-9_-])(\\/?)`, 'gi');
      return {...entry, pattern};
    })
    // A longer original first, so a more specific address wins over one it starts with.
    .sort((a, b) => bareAddress(b.original).length - bareAddress(a.original).length);
}

/**
 * Rewrites every changed address in `text`. An address written with its scheme becomes the whole
 * current address; one written without it (as in "tiktok.com/@name") becomes the current address
 * without its scheme. Returns {text, count}.
 */
export function applyLinks(text, changed) {
  let count = 0;
  let output = String(text);
  for (const {current, pattern} of changed) {
    const target = String(current).replace(/\/+$/, '');
    output = output.replace(pattern, (match, scheme, www, slash) => {
      count += 1;
      return (scheme ? target : bareAddress(target)) + (slash ?? '');
    });
  }
  return {text: output, count};
}
