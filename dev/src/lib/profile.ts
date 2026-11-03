// The developer profile shown on foulfoxhacks.dev.
//
// Copy marked "work.html" is Sammy's own wording from the creator site's Work & Skills page
// (astro/src/page-source/work.html), kept word for word. Change it there first, then here.

export const SITE = 'https://foulfoxhacks.dev';
export const SITE_NAME = 'foulfoxhacks.dev';
export const HANDLE = 'foulfoxhacks';
export const GITHUB = 'https://github.com/foulfoxhacks';
export const EMAIL = 'contact@akasammythepuppy.me';
export const HOME_TIMEZONE = 'America/New_York';
/** As linked from the creator site's home, About and Connect pages. */
export const SPOTIFY_PROFILE = 'https://open.spotify.com/user/2z4kruowiuhpf3w0vvhmhdpoz';

/** Structured-data description of Sammy, as published on every creator page. */
export const PERSON_DESCRIPTION = 'Furry creator, VRChat storyteller, streamer, developer, community advocate, and founder of Mello Zone.';

/** work.html, page introduction. */
export const WORK_INTRO = 'A first-party record of what I build, the tools I use, and the projects that support each capability claim.';

/** work.html, "Claim → project → evidence". */
export const SKILLS_INTRO = 'I do not use percentage bars or detached technology lists. Each capability below points to work, source code, original media, or public infrastructure that shows where I used it.';

export interface Skill {
  title: string;
  summary: string;
  tools: string[];
  evidence: Array<{ label: string; href: string }>;
}

const creator = (path: string) => `https://akasammythepuppy.me${path}`;

/** work.html, Core Skills & Capabilities. Relative evidence links point back to the creator site. */
export const SKILLS: Skill[] = [
  {
    title: 'Web Development & Architecture',
    summary: 'Semantic page structure, responsive interfaces, accessibility, performance work, metadata systems, and deployment workflows.',
    tools: ['HTML', 'CSS', 'JavaScript', 'GitHub Actions', 'Cloudflare'],
    evidence: [{ label: 'akasammythepuppy.me', href: creator('/') }, { label: 'Mello Zone', href: 'https://mellozone.site/' }]
  },
  {
    title: 'Technical SEO & Search Engineering',
    summary: 'Indexing diagnostics, canonical and sitemap analysis, crawler-access checks, structured-data inspection, IndexNow, and search-quality auditing.',
    tools: ['Python', 'PowerShell', 'Shell', 'IndexNow', 'Structured data'],
    evidence: [{ label: 'SEO-INDEX VariScripts', href: 'https://github.com/foulfoxhacks/SEO-INDEX-VariScripts' }, { label: 'Web Workbench', href: 'https://webtools.mellozone.site/' }]
  },
  {
    title: 'Unity & VRChat Development',
    summary: 'Avatar setup, reference matching, texture implementation, Substance passes, outfit configuration, Unity troubleshooting, and editor-focused tooling.',
    tools: ['Unity', 'C#', 'VCC', 'Substance', 'Avatar setup'],
    evidence: [{ label: '10 avatar builds', href: creator('/work/#vrchat') }, { label: 'UnityCord Presence', href: 'https://github.com/foulfoxhacks/UnityCord-Presence' }]
  },
  {
    title: 'Automation & Integrations',
    summary: 'Event-driven creator integrations, Discord Rich Presence, live-platform state, reconnect handling, local APIs, and streaming automation.',
    tools: ['TypeScript', 'Node.js', 'JavaScript', 'Discord RPC', 'Live APIs'],
    evidence: [{ label: 'TikCord Presence', href: 'https://github.com/foulfoxhacks/TikCord-Presence' }, { label: 'PearConnect', href: 'https://github.com/foulfoxhacks/PearConnect-Song-Requests' }]
  },
  {
    title: 'Creator Systems',
    summary: 'Streaming workflows, locally cached social feeds, public schedules, live-state pages, original video, and cross-platform creator discovery.',
    tools: ['Streaming', 'Content feeds', 'Live status', 'Video', 'Automation'],
    evidence: [{ label: 'Streaming work', href: creator('/work/#streaming') }, { label: 'Cached creator feed', href: creator('/work/#latest') }, { label: 'Live page', href: creator('/live/') }]
  },
  {
    title: 'Community Infrastructure',
    summary: 'Connected public resources, platform pathways, creator discovery, VRChat community activity, and the web systems supporting Mello Zone.',
    tools: ['Web', 'Discord', 'Telegram', 'VRChat', 'Events'],
    evidence: [{ label: 'Community record', href: creator('/community/') }, { label: 'Mello Zone', href: 'https://mellozone.site/' }]
  }
];

/** work.html, How I Build. */
export const METHOD = {
  summary: 'Most of my projects start with a problem I actually encounter. I try to understand why the existing workflow behaves the way it does, build the smallest useful solution, test it in the environment where I need it, and expand it only when continued use justifies the extra complexity.',
  steps: ['Problem', 'Research', 'Prototype', 'Test', 'Use it myself', 'Document & iterate']
};

/** work.html, Certifications & Credentials and Education. Exact titles only, as published there. */
export const CREDENTIALS = [
  { title: 'OSHA 10-Hour', kind: 'Workplace safety training' },
  { title: 'Amateur Radio Operator', kind: 'Radio communications' },
  { title: 'General Mobile Radio Service Operator', kind: 'Radio communications' },
  { title: 'High School Diploma', kind: 'Harborcreek Youth Services High School' }
];

/** work.html, Selected experience. */
export const EXPERIENCE = [
  { role: 'Package Handler', org: 'FedEx', when: 'October–December 2025', href: creator('/work/#experience-fedex') },
  { role: 'Laborer', org: 'LMT Properties', when: 'June–July 2024', href: creator('/work/#experience-lmt') }
];

/** What foulfoxhacks.dev itself is built with. */
export const STACK = ['Astro', 'Svelte', 'Tailwind CSS', 'Cloudflare Workers'];
