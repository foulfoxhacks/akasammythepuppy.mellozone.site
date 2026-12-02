// Everything the dev site shares with the creator site, imported from ../astro rather than copied.
//
// The creator site's records stay the single source: a project reviewed there, a profile link
// changed there, or a changelog entry published there shows up here on the next build, and the two
// sites cannot drift apart the way the twelve copies of the old site chrome did.

export { projects, sourceLink, PROJECT_REVIEW_DATE, type Project } from '../../../astro/src/lib/projects';
export { SOCIAL_LINKS, type SocialLink } from '../../../astro/src/lib/social-links';
export { AUTHOR, SITE as CREATOR_SITE, COMMUNITY_SITE, DISCORD_INVITE, LOGO } from '../../../astro/src/lib/site-chrome';

import securityTxt from '../../../astro/public/.well-known/security.txt?raw';

/** The security contact the creator site publishes in its security.txt (RFC 9116). */
export const SECURITY_CONTACT = securityTxt.match(/^Contact:\s*(\S+)/m)?.[1] ?? '';
export const SECURITY_TXT = 'https://akasammythepuppy.me/.well-known/security.txt';

export interface EngineeringNote {
  title: string;
  summary: string;
  date: Date;
  url: string;
}

interface ChangelogModule {
  frontmatter: { title: string; summary: string; date: string | Date; slug?: string; draft?: boolean };
}

const changelog = import.meta.glob<ChangelogModule>('../../../astro/src/content/changelog/*.md', { eager: true });

/**
 * The creator site's changelog, newest first. Each entry is an engineering write-up of a change to
 * that site, so here it is the developer's notebook; links go to the canonical entry on the
 * creator site, which keeps its own URL as the only copy.
 */
export const engineeringNotes: EngineeringNote[] = Object.entries(changelog)
  .filter(([path, entry]) => !path.split('/').pop()!.startsWith('_') && !entry.frontmatter.draft)
  .map(([path, { frontmatter }]) => {
    // The same route rule as astro/src/pages/changelog/[...slug].astro.
    const slug = frontmatter.slug || path.split('/').pop()!.replace(/\.md$/i, '');
    return {
      title: frontmatter.title,
      summary: frontmatter.summary,
      date: new Date(frontmatter.date),
      url: `https://akasammythepuppy.me/changelog/${slug}/`
    };
  })
  .sort((a, b) => b.date.getTime() - a.date.getTime());
