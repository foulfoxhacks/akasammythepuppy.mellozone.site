// The About page. Every quoted passage is Sammy's own wording from the creator site, kept word for
// word: "about.html" is astro/src/page-source/about.html, "work.html" is the Work & Skills page.
// The full personal story stays on the creator site's About page; this one is the developer side.

import repos from '../data/github-repos.json';
import { projects } from './shared';

/** Date the About page's own content last changed, for the sitemap. */
export const ABOUT_UPDATED = '2026-11-03';

/** about.html, "Creator • developer • community builder • still becoming". */
export const ABOUT_EYEBROW = 'Creator • developer • community builder • still becoming';

/** about.html, Who I am now. */
export const WHO_I_AM = [
  'I am Sammy, also known as Sammy The Puppy, Sammy The Foxxo, and AKASammyThePuppy. I create content, build community-focused technology, spend a lot of time in VRChat, stream, experiment with music and web projects, build avatars, and somehow keep finding new ideas to chase.',
  'But the things I make make more sense when you know a little about the person behind them. My path here has not been particularly straightforward.'
];

/** about.html, The recurring question: Why I build things. */
export const WHY_I_BUILD = [
  'A lot of my projects begin with a surprisingly dangerous sentence: “Why am I doing this manually?”',
  'That question has turned into websites, integrations, Discord tooling, streaming utilities, SEO software, Unity projects, automation, and other experiments that were originally supposed to be small.',
  'I enjoy discovering how something works, taking it apart, and realizing I could probably build my own version. Sometimes I also discover three days later that I absolutely underestimated what I was getting into.'
];

/** about.html, Somewhere along the way, I became a creator too. */
export const WAYS_I_CREATE = {
  closing: 'I am not a streamer who occasionally codes, or a developer who happens to be furry. They are different ways I create.',
  ways: [
    { title: 'Streaming', text: 'A way to share the strange, spontaneous moments I was already living in VRChat and gaming.' },
    { title: 'Avatars', text: 'A place where technology, identity, character design, and VRChat all collide.' },
    { title: 'Development', text: 'Solving my own problems gradually turned into tools, websites, integrations, and systems other people can use.' },
    { title: 'Music', text: 'A place to experiment without needing every project to have a practical reason to exist.' }
  ]
};

/** work.html, Development. */
export const DEVELOPMENT_INTRO = 'I build tools around problems I actually run into: websites that need clearer technical visibility, Unity projects that need better editor tooling, and streaming setups where several platforms have to cooperate. Some projects stay small utilities. Others turn into maintained toolkits with installers, documentation, CI, local APIs, and cross-platform support.';

const creator = (path: string) => `https://akasammythepuppy.me${path}`;

/** Web platforms. Descriptions are work.html's, or the site's own published description. */
export const PLATFORMS = [
  {
    name: 'Mello Zone',
    href: 'https://mellozone.site/',
    text: 'mellozone.site is the codebase behind the Mello Zone Furry Community and one of the places where I actively apply my work in web development, content architecture, discoverability, accessibility, performance, and community infrastructure.',
    tags: ['Web architecture', 'Content systems', 'Accessibility', 'Performance', 'Search']
  },
  {
    name: 'akasammythepuppy.me',
    href: creator('/'),
    text: 'The creator site: Astro on a Cloudflare Worker, with cached social feeds, live status, a media kit, seven languages and a public changelog of every change.',
    tags: ['Astro', 'Svelte', 'Cloudflare Workers', 'GitHub Actions'],
    changelog: creator('/changelog/')
  },
  {
    name: 'Web Workbench',
    href: 'https://webtools.mellozone.site/',
    text: 'The hosted SEO-INDEX VariScripts workbench for reviewing pasted evidence and CLI reports.',
    tags: ['Technical SEO', 'Diagnostics']
  }
];

/** work.html, Selected and earlier experience: roles and dates; the detail stays on the Work page. */
export const EXPERIENCE_SUMMARY = [
  { role: 'Package Handler', org: 'FedEx', when: 'October–December 2025' },
  { role: 'Laborer', org: 'LMT Properties', when: 'June–July 2024' },
  { role: 'Cashier', org: 'Glassman, Marc Inc.', when: '2024' },
  { role: 'Crew Member', org: "Wendy's S-Group", when: '2024' },
  { role: 'Crew Member', org: "Primary Aim Wendy's", when: '2022–2023' },
  { role: 'Employee', org: 'Maple Restaurant Ambridge', when: '2022' },
  { role: 'Laborer', org: 'Tiger Pause Youth Ministry', when: '2021–2022' }
];

type Repo = (typeof repos.repos)[number];

const reviewedRepositories = new Set(projects.map((project) => project.repository.toLowerCase()));

/** Public repositories that are not one of the reviewed projects, newest push first. */
export const OTHER_REPOSITORIES: Repo[] = repos.repos.filter((repo) => !reviewedRepositories.has(repo.url.toLowerCase()));
export const REPOSITORIES_POLLED = repos.polledAt;

/** Every language across the reviewed projects and public repositories, most used first. */
export const LANGUAGES: Array<[string, number]> = (() => {
  const counts = new Map<string, number>();
  const add = (language: string) => language && counts.set(language, (counts.get(language) ?? 0) + 1);
  projects.forEach((project) => project.languages.forEach(add));
  OTHER_REPOSITORIES.forEach((repo) => add(repo.language));
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
})();
