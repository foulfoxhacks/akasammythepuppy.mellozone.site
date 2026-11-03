import type { APIRoute } from 'astro';
import policy from '../../../astro/public/robots.txt?raw';
import { SITE } from '../lib/profile';

// The crawler policy is the creator site's, word for word: astro/public/robots.txt is the authority
// for both sites (AGENTS.md, rule 6), so a change there reaches foulfoxhacks.dev on its next build.
// Only the site name, the canonical host and the sitemap list are this site's own. When the source
// stops matching the markers below, the build fails rather than publishing a policy that names the
// wrong host.

const HEADER = '# Sammy The Femboy Puppy - AKASammyThePuppy - Creator Page robots.txt';
const HOST = '# Canonical host: https://akasammythepuppy.me';
const SITEMAPS = /# Sitemap Location:[\s\S]*?(?=\n# -+\n# END SAMMY MANAGED CONTENT)/;

export const GET: APIRoute = () => {
  if (!policy.includes(HEADER) || !policy.includes(HOST) || !SITEMAPS.test(policy)) {
    throw new Error('astro/public/robots.txt no longer has the header, host and sitemap markers dev/src/pages/robots.txt.ts rewrites.');
  }
  const text = policy
    .replace(HEADER, '# Sammy The Femboy Puppy - foulfoxhacks - Developer site robots.txt')
    .replace(HOST, `# Canonical host: ${SITE}\n# The crawler policy is the creator site's own (https://akasammythepuppy.me/robots.txt).`)
    .replace(SITEMAPS, `# Sitemap Location:\nSitemap: ${SITE}/sitemap.xml\n`);
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
