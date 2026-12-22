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

// Copy marked "profile README" is Sammy's own wording from the GitHub profile README
// (github.com/foulfoxhacks/foulfoxhacks, README.md), kept word for word. Change it there first.
export const PROFILE_README = 'https://github.com/foulfoxhacks/foulfoxhacks';

/** profile README, the line under the name. */
export const ROLES = ['Independent developer', 'VRChat creator', 'Community founder'];

/** profile README, the line under the roles. */
export const TAGLINE = 'Building tools, worlds, and infrastructure that bring people and platforms together.';

/** profile README, A little about me. */
export const ABOUT_ME = 'I’m an independent developer, furry creator, and community builder. I like understanding how systems work, finding the friction between them, and building tools that make the experience better.';

/** profile README, A little about me: “My work crosses four overlapping worlds”. */
export const WORLDS = [
  { title: 'Software', detail: 'Apps, APIs, automation' },
  { title: 'Web & infrastructure', detail: 'Platforms, SEO, accessibility' },
  { title: 'Social VR', detail: 'Unity, VRChat, UdonSharp' },
  { title: 'Creator ecosystems', detail: 'Streaming, analytics, moderation' }
];

/** profile README, A little about me. */
export const WHAT_I_CARE_ABOUT = 'I care about the full experience: thoughtful architecture, approachable interfaces, privacy, accessibility, clear documentation, and features that are actually tested.';

/** profile README, The things I’m building. */
export const BUILDING_INTRO = 'These are the projects that best represent my current direction. Each repository documents its own implementation status.';

/** profile README, The project collection. */
export const HONEST_LABELS = 'Not every repository is a finished product. I prefer to label prototypes and plans honestly; check the individual README and release pages for current status.';

/** profile README, How I work. */
export const HOW_I_WORK = [
  { rule: 'Research before rebuilding.', detail: 'Understand the problem, existing tools, APIs, and constraints first.' },
  { rule: 'Design for the whole experience.', detail: 'Architecture matters, but so do interface design, accessibility, and documentation.' },
  { rule: 'Treat security as a feature.', detail: 'Permissions, data minimization, safe defaults, and clear trust boundaries belong in the design.' },
  { rule: 'Verify the result.', detail: 'Test real behavior and label experimental work honestly. A commit is not proof that a feature works.' }
];

/** profile README, How I work. */
export const COLLABORATION = 'I’m open to collaborating on open-source community infrastructure, Unity and VRChat tools, streaming and social integrations, moderation and safety systems, creator tooling, and technical SEO.';

/** profile README, the sign-off. */
export const SIGN_OFF = 'Small creators can build big things.';

/** work.html, page introduction. */
export const WORK_INTRO = 'A first-party record of what I build, the tools I use, and the projects that support each capability claim.';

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
    evidence: [{ label: 'TikCord Presence', href: 'https://github.com/foulfoxhacks/TikCord-Presence' }, { label: 'PearConnect', href: 'https://github.com/foulfoxhacks/betteryts' }]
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
