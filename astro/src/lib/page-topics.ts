const SITE = 'https://akasammythepuppy.me';

const PAGE_KEYWORDS: Record<string, readonly string[]> = {
  [`${SITE}/`]: [
    'Sammy The Femboy Puppy',
    'AKASammyThePuppy',
    'VRChat creator',
    'furry creator',
    'creator projects',
    'creator content',
    'Mello Zone'
  ],
  [`${SITE}/about/`]: [
    'About Sammy The Femboy Puppy',
    'AKASammyThePuppy',
    'Sammy Belcastro',
    'creator history',
    'furry journey',
    'VRChat',
    'Mello Zone founder'
  ],
  [`${SITE}/work/`]: [
    'Sammy The Femboy Puppy portfolio',
    'web development',
    'technical SEO',
    'search engineering',
    'Unity',
    'VRChat development',
    'creator automation',
    'creator integrations',
    'professional experience',
    'Mello Zone'
  ],
  [`${SITE}/community/`]: [
    'Mello Zone',
    'furry community',
    'Discord',
    'VRChat',
    'Telegram',
    'furry events',
    'community systems',
    'community publishing'
  ],
  [`${SITE}/schedule/`]: [
    'Sammy The Femboy Puppy schedule',
    'stream schedule',
    'VRChat schedule',
    'gaming schedule',
    'Mello Zone events',
    'Twitch',
    'Kick'
  ],
  [`${SITE}/live/`]: [
    'Sammy The Femboy Puppy live',
    'creator live status',
    'Twitch stream',
    'VRChat streams',
    'gaming streams',
    'Mello Zone streams'
  ],
  [`${SITE}/connect/`]: [
    'Sammy The Femboy Puppy official links',
    'AKASammyThePuppy',
    'Twitch',
    'Kick',
    'YouTube',
    'TikTok',
    'Instagram',
    'Bluesky',
    'VRChat',
    'GitHub',
    'Mello Zone'
  ],
  [`${SITE}/blog/`]: [
    'Sammy The Femboy Puppy creator updates',
    'creator announcements',
    'creator updates',
    'project releases'
  ],
  [`${SITE}/changelog/`]: [
    'Sammy The Femboy Puppy changelog',
    'creator site changes',
    'release history',
    'Astro',
    'Cloudflare Worker'
  ]
};

const PAGE_TYPES = new Set(['WebPage', 'ProfilePage', 'CollectionPage', 'Blog']);

const typeMatches = (value: unknown) => {
  const types = Array.isArray(value) ? value : [value];
  return types.some((type) => PAGE_TYPES.has(String(type)));
};

const canonicalFrom = (source: string) => {
  const links = source.match(/<link\b[^>]*>/gi) || [];
  const canonical = links.find((tag) => /\brel=["'][^"']*\bcanonical\b[^"']*["']/i.test(tag));
  const href = canonical?.match(/\bhref=["']([^"']+)["']/i)?.[1];
  return href ? new URL(href, SITE).href : '';
};

export const injectPageKeywords = (source: string) => {
  const canonical = canonicalFrom(source);
  if (!canonical) return source;
  const keywords = PAGE_KEYWORDS[canonical];
  if (!keywords) throw new Error(`No evidence-backed page keywords configured for ${canonical}`);

  let injected = false;
  const document = source.replace(
    /(<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi,
    (block, open, raw, close) => {
      try {
        const data = JSON.parse(raw);
        const graph = Array.isArray(data?.['@graph']) ? data['@graph'] : [data];
        const page = graph.find((node: any) => node?.url === canonical && typeMatches(node?.['@type']));
        if (!page) return block;
        page.keywords = [...keywords];
        injected = true;
        return `${open}${JSON.stringify(data).replace(/</g, '\\u003c')}${close}`;
      } catch {
        return block;
      }
    }
  );

  if (!injected) throw new Error(`Could not attach page keywords to the main JSON-LD entity for ${canonical}`);
  return document;
};

export { PAGE_KEYWORDS };
