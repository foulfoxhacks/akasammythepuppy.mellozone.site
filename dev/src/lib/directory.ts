// The project directory: each project record the creator site owns (read through shared.ts),
// joined with what GitHub published for its repository at the last poll
// (src/data/github-projects.json, refreshed by `npm run sync:github`).
//
// Nothing here is written about a project; it is either Sammy's record or GitHub's data. The one
// thing computed is the lifecycle stage, by the rules in LIFECYCLE below, so a reader can check it.

import github from '../data/github-projects.json';
import { projects, type Project } from './shared';

export const GITHUB_POLLED = github.polledAt;

export interface ReleaseAsset {
  name: string;
  size: number;
  url: string;
  sha256: string | null;
  sha256InNotes: boolean;
}

export interface Release {
  tag: string;
  name: string;
  url: string;
  prerelease: boolean;
  publishedAt: string;
  body: string;
  assets: ReleaseAsset[];
}

export interface Issue {
  number: number;
  title: string;
  url: string;
  createdAt: string;
  labels: string[];
}

export interface RepositoryData {
  slug: string;
  repository: string;
  available: boolean;
  url?: string;
  archived?: boolean;
  pushedAt?: string;
  hasIssues?: boolean;
  issuesUrl?: string | null;
  contributing?: string | null;
  codeOfConduct?: string | null;
  securityPolicy?: string | null;
  releases?: Release[];
  goodFirstIssues?: Issue[];
  helpWanted?: Issue[];
}

/**
 * Lifecycle stages, with the rule for each. Three follow from GitHub's data; the other four are
 * decisions only Sammy can make, so they appear only when the project record states them as
 * `lifecycle`.
 */
export const LIFECYCLE = [
  { id: 'idea', label: 'Idea', definition: 'Described, with no code published yet.', source: 'record' },
  { id: 'planning', label: 'Planning', definition: 'Being designed; nothing is ready to try yet.', source: 'record' },
  { id: 'active', label: 'Active', definition: 'The repository changed in the 90 days before the last GitHub poll and is not archived.', source: 'github' },
  { id: 'maintenance', label: 'Maintenance', definition: 'Published and not archived, with no change to the repository in the 90 days before the last GitHub poll.', source: 'github' },
  { id: 'paused', label: 'Paused', definition: 'Work has stopped for now and may resume.', source: 'record' },
  { id: 'archived', label: 'Archived', definition: 'GitHub marks the repository archived: read-only, with no further changes.', source: 'github' },
  { id: 'discontinued', label: 'Discontinued', definition: 'No longer developed or supported.', source: 'record' }
] as const;

export type LifecycleId = (typeof LIFECYCLE)[number]['id'];
export const UNDETERMINED = { id: 'undetermined', label: 'Not determined', definition: 'GitHub did not answer publicly for the repository at the last poll, so no stage can be worked out from it.' } as const;

const ACTIVE_DAYS = 90;
const DAY = 86_400_000;

const byRepository = new Map((github.projects as RepositoryData[]).map((entry) => [entry.slug, entry]));

export interface DirectoryEntry {
  project: Project;
  repo: RepositoryData;
  lifecycle: { id: LifecycleId | 'undetermined'; label: string; definition: string };
  platforms: string[];
  releases: Release[];
  latest: Release | null;
  latestStable: Release | null;
  latestPrerelease: Release | null;
  /** The last change GitHub reports: a push or a release, whichever is later. */
  updated: string | null;
}

function lifecycleOf(project: Project, repo: RepositoryData, updated: string | null) {
  const stated = (project as { lifecycle?: string }).lifecycle;
  const fromRecord = LIFECYCLE.find((stage) => stage.id === stated);
  if (fromRecord) return fromRecord;
  if (!repo.available) return UNDETERMINED;
  if (repo.archived) return LIFECYCLE.find((stage) => stage.id === 'archived')!;
  const age = updated ? (Date.parse(`${GITHUB_POLLED}T00:00:00Z`) - Date.parse(updated)) / DAY : Infinity;
  return LIFECYCLE.find((stage) => stage.id === (age <= ACTIVE_DAYS ? 'active' : 'maintenance'))!;
}

export const directory: DirectoryEntry[] = projects.map((project) => {
  const repo = byRepository.get(project.slug) ?? { slug: project.slug, repository: project.repository, available: false };
  const releases = [...(repo.releases ?? [])].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const updated = [repo.pushedAt, releases[0]?.publishedAt].filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
  return {
    project,
    repo,
    lifecycle: lifecycleOf(project, repo, updated),
    platforms: ((project as { platforms?: string[] }).platforms ?? []).slice(),
    releases,
    latest: releases[0] ?? null,
    latestStable: releases.find((release) => !release.prerelease) ?? null,
    latestPrerelease: releases.find((release) => release.prerelease) ?? null,
    updated
  };
});

export const entryFor = (slug: string) => directory.find((entry) => entry.project.slug === slug)!;

/** Every value a filter offers, in a stable order. */
const distinct = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
export const FILTERS = {
  category: distinct(directory.map((entry) => entry.project.category)),
  platform: distinct(directory.flatMap((entry) => entry.platforms)),
  language: distinct(directory.flatMap((entry) => entry.project.languages)),
  lifecycle: [...LIFECYCLE, UNDETERMINED].filter((stage) => directory.some((entry) => entry.lifecycle.id === stage.id))
};

export const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Every release across the projects, newest first, with the project it belongs to. */
export const allReleases = directory
  .flatMap((entry) => entry.releases.map((release) => ({ entry, release })))
  .sort((a, b) => Date.parse(b.release.publishedAt) - Date.parse(a.release.publishedAt));

export const releaseChannel = (release: Release) => (release.prerelease ? 'Pre-release' : 'Stable');

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

export const releaseFeedPath = (slug: string) => `/tools/${slug}/releases.xml`;
export const SITE_RELEASE_FEED = '/releases.xml';
export const releaseAnchor = (release: Release) => `release-${slugify(release.tag)}`;

// Release notes are Markdown written on GitHub. They are rendered here with a deliberately small
// renderer: every character is escaped first, and only headings, lists, paragraphs, code, emphasis
// and links to http(s) addresses become markup. Raw HTML stays visible as text, and images become
// links, because the site's CSP serves no images from GitHub.

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(text: string) {
  const codes: string[] = [];
  let html = escapeHtml(text).replace(/`([^`]+)`/g, (_, code: string) => {
    codes.push(`<code>${code}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  html = html
    .replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_, alt: string, url: string) => `<a href="${url}" rel="noopener">${alt || 'Image'}</a>`)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label: string, url: string) => `<a href="${url}" rel="noopener">${label}</a>`)
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, lead: string, url: string) => `${lead}<a href="${url}" rel="noopener">${url}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return html.replace(/\u0000(\d+)\u0000/g, (_, index: string) => codes[Number(index)]);
}

/**
 * Release notes as HTML. Headings start at `level` (the page's own outline continues), and a
 * heading deeper than h6 becomes bold text.
 */
export function renderNotes(markdown: string, level = 4) {
  const out: string[] = [];
  const lines = markdown.split('\n');
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flushParagraph = () => {
    if (paragraph.length) out.push(`<p>${inline(paragraph.join(' '))}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.ordered ? 'ol' : 'ul'}>${list.items.map((item) => `<li>${inline(item)}</li>`).join('')}</${list.ordered ? 'ol' : 'ul'}>`);
    list = null;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = /^\s*(```|~~~)/.exec(line);
    if (fence) {
      flushParagraph();
      flushList();
      const code: string[] = [];
      for (index += 1; index < lines.length && !lines[index].trim().startsWith(fence[1]); index += 1) code.push(lines[index]);
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      const depth = level + heading[1].length - 1;
      out.push(depth <= 6 ? `<h${depth}>${inline(heading[2])}</h${depth}>` : `<p><strong>${inline(heading[2])}</strong></p>`);
      continue;
    }
    const item = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      flushParagraph();
      const ordered = /\d/.test(item[1]);
      if (list && list.ordered !== ordered) flushList();
      list ??= { ordered, items: [] };
      list.items.push(item[2]);
      continue;
    }
    if (!line.trim() || /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushParagraph();
      flushList();
      continue;
    }
    if (list && /^\s{2,}\S/.test(line)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    flushList();
    paragraph.push(line.trim().replace(/^>\s?/, ''));
  }
  flushParagraph();
  flushList();
  return out.join('\n');
}

/** The release notes as plain text, for feed summaries. */
export const plainNotes = (markdown: string) =>
  markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
