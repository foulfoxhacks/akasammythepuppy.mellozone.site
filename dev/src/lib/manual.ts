// The book's structure. Every section has a fixed number, and every tool a number inside section 1,
// so the contents page, the running head, cross-references and figure numbers cannot disagree.

import { projects, type Project } from './shared';

export const MANUAL_TITLE = 'The Fox Manual';

export const SECTIONS = [
  { no: '1', title: 'Tools', href: '/tools/' },
  { no: '2', title: 'Case studies', href: '/case-studies/' },
  { no: '3', title: 'About', href: '/about/' },
  { no: '4', title: 'Blog', href: '/blog/' },
  { no: '5', title: 'Changelog', href: '/changelog/' }
] as const;

export const toolNumber = (tool: Project) => `1.${projects.findIndex((candidate) => candidate.slug === tool.slug) + 1}`;

/** "November 2026", for the title page. */
export const revised = (date: Date = new Date()) => date.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
