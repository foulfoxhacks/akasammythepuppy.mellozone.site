const SITE = 'https://akasammythepuppy.me';
const AUTHOR = 'Sammy The Femboy Puppy';
const ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const DEFAULT_IMAGE = `${SITE}/assets/images/social/card-v9.jpg`;
const DEFAULT_IMAGE_ALT = 'Sammy The Femboy Puppy creator page preview';
const XFN_PROFILES = [
  'https://bsky.app/profile/akasammythepuppy.me',
  'https://github.com/foulfoxhacks',
  'https://foulfoxhacks.dev/'
];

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
  [`${SITE}/press/`]: [
    'Sammy The Femboy Puppy press',
    'AKASammyThePuppy',
    'creator biography',
    'media kit',
    'VRChat creator',
    'software projects',
    'interview contact'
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
  ],
  [`${SITE}/trust/`]: [
    "Sammy The Femboy Puppy trust and safety",
    "community safety",
    "privacy",
    "report a problem",
    "stream rules"
  ],
  [`${SITE}/stream-rules/`]: [
    "Sammy The Femboy Puppy stream rules",
    "stream chat rules",
    "furry community",
    "pup community",
    "VRChat streams"
  ],
  [`${SITE}/conduct/`]: [
    "Sammy The Femboy Puppy conduct policy",
    "harassment policy",
    "hate speech policy",
    "scam warning",
    "VRChat safety"
  ],
  [`${SITE}/mellozone/safety/`]: [
    "Mello Zone child safety standards",
    "child safety policy",
    "CSAM reporting",
    "NCMEC CyberTipline",
    "online community safety"
  ],
  [`${SITE}/do-not-share/`]: [
    "Sammy The Femboy Puppy privacy request",
    "doxxing",
    "do not share",
    "impersonation",
    "creator safety"
  ],
  [`${SITE}/report/`]: [
    "Report a problem",
    "report abuse",
    "Sammy The Femboy Puppy",
    "report a scam",
    "community safety"
  ],
  [`${SITE}/trust/gdpr/`]: [
    "GDPR",
    "UK GDPR",
    "data protection rights",
    "Sammy The Femboy Puppy privacy",
    "data controller"
  ],
  [`${SITE}/trust/responsible-ai/`]: [
    "Responsible AI",
    "AI disclosure",
    "AI-assisted code",
    "Sammy The Femboy Puppy",
    "AI training policy"
  ],
  [`${SITE}/trust/coppa/`]: [
    "COPPA",
    "children’s privacy",
    "parents and guardians",
    "Sammy The Femboy Puppy",
    "under 13"
  ],
  [`${SITE}/now/`]: [
    "Sammy The Femboy Puppy now",
    "now page",
    "creator update",
    "current projects",
    "Anthroverse 2027"
  ],
  [`${SITE}/avatars/`]: [
    "VRChat avatar gallery",
    "Sammy The Femboy Puppy avatars",
    "VRChat avatar customization",
    "furry avatars",
    "Unity avatar work"
  ],
  [`${SITE}/buttons/`]: [
    "88x31 button",
    "furry webring",
    "Sammy The Femboy Puppy",
    "small web",
    "link buttons"
  ],
  [`${SITE}/guestbook/`]: [
    "Sammy The Femboy Puppy guestbook",
    "guestbook",
    "visitor messages"
  ],
  [`${SITE}/privacy/`]: [
    'Sammy The Femboy Puppy privacy policy',
    'website analytics',
    'cookies',
    'Global Privacy Control',
    'TikTok API data',
    'Instagram API data',
    'YouTube API Services',
    'Twitch API data',
    'data deletion'
  ],
  [`${SITE}/terms/`]: [
    'Sammy The Femboy Puppy terms of service',
    'content ownership',
    'media usage',
    'third-party platform terms',
    'YouTube Terms of Service',
    'acceptable use',
    'disclaimer'
  ]
};

const PAGE_TYPES = new Set(['WebPage', 'ProfilePage', 'CollectionPage', 'Blog']);
const PAGE_LABELS: Record<string, string> = {
  [`${SITE}/about/`]: 'About',
  [`${SITE}/work/`]: 'Work',
  [`${SITE}/community/`]: 'Community',
  [`${SITE}/schedule/`]: 'Schedule',
  [`${SITE}/live/`]: 'Live',
  [`${SITE}/connect/`]: 'Connect',
  [`${SITE}/press/`]: 'Press',
  [`${SITE}/blog/`]: 'Blog',
  [`${SITE}/changelog/`]: 'Changelog',
  [`${SITE}/privacy/`]: 'Privacy',
  [`${SITE}/terms/`]: 'Terms',
  [`${SITE}/now/`]: "Now",
  [`${SITE}/avatars/`]: "Avatars",
  [`${SITE}/buttons/`]: "Buttons",
  [`${SITE}/guestbook/`]: "Guestbook",
  [`${SITE}/trust/`]: "Trust",
  [`${SITE}/stream-rules/`]: "Stream rules",
  [`${SITE}/conduct/`]: "Conduct policy",
  [`${SITE}/mellozone/safety/`]: "Child safety standards",
  [`${SITE}/do-not-share/`]: "Do not share",
  [`${SITE}/report/`]: "Report",
  [`${SITE}/trust/gdpr/`]: "GDPR",
  [`${SITE}/trust/responsible-ai/`]: "Responsible AI",
  [`${SITE}/trust/coppa/`]: "Children’s privacy"
};

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const escapeAttribute = (value: string) => value
  .replace(/&(?!(?:[a-z]+|#\d+|#x[\da-f]+);)/gi, '&amp;')
  .replace(/"/g, '&quot;');
const attributeFrom = (tag: string, name: string) =>
  tag.match(new RegExp(`\\b${escapeRegex(name)}=["']([^"']*)["']`, 'i'))?.[1] || '';
const headTags = (source: string, tag: string) => source.match(new RegExp(`<${tag}\\b[^>]*>`, 'gi')) || [];
const metaFrom = (source: string, attribute: 'name' | 'property', key: string) => {
  const tag = headTags(source, 'meta').find((candidate) => attributeFrom(candidate, attribute).toLowerCase() === key.toLowerCase());
  return tag ? attributeFrom(tag, 'content') : '';
};
const titleFrom = (source: string) => source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1].trim() || '';
const insertIntoHead = (source: string, value: string) => source.replace(/<\/head>/i, `${value}</head>`);
const upsertMeta = (source: string, attribute: 'name' | 'property', key: string, content: string) => {
  const matcher = new RegExp(`<meta\\b(?=[^>]*\\b${attribute}=["']${escapeRegex(key)}["'])[^>]*\\/?>`, 'i');
  const tag = `<meta ${attribute}="${escapeAttribute(key)}" content="${escapeAttribute(content)}"/>`;
  return matcher.test(source) ? source.replace(matcher, tag) : insertIntoHead(source, tag);
};
const ensureHeadLink = (source: string, rel: string, href: string, extra = '') => {
  const exists = headTags(source, 'link').some((tag) => {
    const rels = attributeFrom(tag, 'rel').toLowerCase().split(/\s+/).filter(Boolean);
    return rels.includes(rel.toLowerCase()) && attributeFrom(tag, 'href') === href;
  });
  return exists ? source : insertIntoHead(source, `<link rel="${rel}" href="${escapeAttribute(href)}"${extra}/>`);
};
const ensureTagAttribute = (tag: string, name: string, value?: string) => {
  if (new RegExp(`\\b${escapeRegex(name)}(?:=|\\s|>)`, 'i').test(tag)) return tag;
  const attribute = value === undefined ? name : `${name}="${escapeAttribute(value)}"`;
  return tag.replace(/>$/, ` ${attribute}>`);
};
const addMicrodata = (source: string, canonical: string) => {
  let document = source.replace(/<body\b[^>]*>/i, (tag) => {
    let updated = ensureTagAttribute(tag, 'itemscope');
    updated = ensureTagAttribute(updated, 'itemtype', 'https://schema.org/WebPage');
    return ensureTagAttribute(updated, 'itemid', `${canonical}#page`);
  });
  document = document.replace(/<main\b[^>]*>/i, (tag) => ensureTagAttribute(tag, 'itemprop', 'mainContentOfPage'));
  return document.replace(/<h1\b[^>]*>/i, (tag) => ensureTagAttribute(tag, 'itemprop', 'name'));
};
const imageTypeFrom = (url: string) => {
  const pathname = new URL(url, SITE).pathname.toLowerCase();
  if (pathname.endsWith('.webp')) return 'image/webp';
  if (pathname.endsWith('.png')) return 'image/png';
  return 'image/jpeg';
};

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

  const pageTitle = titleFrom(source);
  const description = metaFrom(source, 'name', 'description');
  const image = metaFrom(source, 'property', 'og:image') || DEFAULT_IMAGE;
  const imageWidth = Number(metaFrom(source, 'property', 'og:image:width') || 1200);
  const imageHeight = Number(metaFrom(source, 'property', 'og:image:height') || 630);
  const imageAlt = metaFrom(source, 'property', 'og:image:alt') || DEFAULT_IMAGE_ALT;

  let enriched = upsertMeta(source, 'name', 'keywords', keywords.join(', '));
  enriched = upsertMeta(enriched, 'name', 'author', AUTHOR);
  enriched = upsertMeta(enriched, 'name', 'publisher', AUTHOR);
  enriched = upsertMeta(enriched, 'name', 'robots', ROBOTS);
  enriched = upsertMeta(enriched, 'name', 'googlebot', ROBOTS);
  enriched = upsertMeta(enriched, 'name', 'bingbot', ROBOTS);
  enriched = upsertMeta(enriched, 'property', 'og:site_name', AUTHOR);
  enriched = upsertMeta(enriched, 'property', 'og:locale', 'en_US');
  enriched = upsertMeta(enriched, 'property', 'og:title', metaFrom(enriched, 'property', 'og:title') || pageTitle);
  enriched = upsertMeta(enriched, 'property', 'og:description', metaFrom(enriched, 'property', 'og:description') || description);
  enriched = upsertMeta(enriched, 'property', 'og:url', canonical);
  enriched = upsertMeta(enriched, 'property', 'og:image', image);
  enriched = upsertMeta(enriched, 'property', 'og:image:secure_url', image);
  enriched = upsertMeta(enriched, 'property', 'og:image:type', imageTypeFrom(image));
  enriched = upsertMeta(enriched, 'property', 'og:image:width', String(imageWidth));
  enriched = upsertMeta(enriched, 'property', 'og:image:height', String(imageHeight));
  enriched = upsertMeta(enriched, 'property', 'og:image:alt', imageAlt);
  enriched = upsertMeta(enriched, 'name', 'twitter:card', 'summary_large_image');
  enriched = upsertMeta(enriched, 'name', 'twitter:site', '@akasammythepup');
  enriched = upsertMeta(enriched, 'name', 'twitter:creator', '@akasammythepup');
  enriched = upsertMeta(enriched, 'name', 'twitter:title', metaFrom(enriched, 'name', 'twitter:title') || pageTitle);
  enriched = upsertMeta(enriched, 'name', 'twitter:description', metaFrom(enriched, 'name', 'twitter:description') || description);
  enriched = upsertMeta(enriched, 'name', 'twitter:image', image);
  enriched = upsertMeta(enriched, 'name', 'twitter:image:alt', imageAlt);
  enriched = ensureHeadLink(enriched, 'author', '/about/');
  enriched = ensureHeadLink(enriched, 'describedby', `${SITE}/llms.txt`);
  enriched = ensureHeadLink(enriched, 'image_src', image);
  for (const profile of XFN_PROFILES) enriched = ensureHeadLink(enriched, 'me', profile);

  let injected = false;
  const document = enriched.replace(
    /(<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi,
    (block, open, raw, close) => {
      try {
        const data = JSON.parse(raw);
        const graph = Array.isArray(data?.['@graph']) ? data['@graph'] : [data];
        const page = graph.find((node: any) => node?.url === canonical && typeMatches(node?.['@type']));
        if (!page) return block;
        page.keywords = [...keywords];
        page.author = { '@id': `${SITE}/#sammy` };
        page.publisher = { '@id': `${SITE}/#sammy` };
        page.isPartOf ||= { '@id': `${SITE}/#website` };
        const imageId = `${canonical}#primaryimage`;
        const imageObject = {
          '@type': 'ImageObject',
          '@id': imageId,
          url: image,
          contentUrl: image,
          width: imageWidth,
          height: imageHeight,
          caption: imageAlt
        };
        // A page that names its own primary image (about, connect, work, community, live) keeps
        // it whole: merging it over the share card left the page's url and size beside the card's
        // contentUrl, so one ImageObject described two different files.
        const own = page.primaryImageOfPage && typeof page.primaryImageOfPage === 'object' ? page.primaryImageOfPage : {};
        page.primaryImageOfPage = own.url
          ? { '@type': 'ImageObject', '@id': imageId, caption: imageAlt, ...own, contentUrl: own.contentUrl || own.url }
          : { ...imageObject, ...own };
        page.image ||= { '@id': imageId };

        const website = graph.find((node: any) => node?.['@type'] === 'WebSite');
        if (website) website.publisher = { '@id': `${SITE}/#sammy` };

        const label = PAGE_LABELS[canonical];
        const breadcrumb = graph.find((node: any) => node?.['@type'] === 'BreadcrumbList');
        if (canonical !== `${SITE}/` && label && !breadcrumb && Array.isArray(data?.['@graph'])) {
          data['@graph'].push({
            '@type': 'BreadcrumbList',
            '@id': `${canonical}#breadcrumb`,
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
              { '@type': 'ListItem', position: 2, name: label, item: canonical }
            ]
          });
        }
        injected = true;
        return `${open}${JSON.stringify(data).replace(/</g, '\\u003c')}${close}`;
      } catch {
        return block;
      }
    }
  );

  if (!injected) throw new Error(`Could not attach page keywords to the main JSON-LD entity for ${canonical}`);
  return addMicrodata(document, canonical);
};

export { PAGE_KEYWORDS };
