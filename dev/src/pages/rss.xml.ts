import type { APIRoute } from 'astro';
import { SITE_NAME } from '../lib/profile';
import { AUTHOR } from '../lib/shared';
import { absolute } from '../lib/seo';
import { entryPath, published } from '../lib/content';

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One feed for both authored sections, newest first, each item labelled with its section. */
export const GET: APIRoute = async () => {
  const [posts, changes] = await Promise.all([published('blog'), published('changelog')]);
  const items = [
    ...posts.map((entry) => ({ entry, section: 'Blog', path: entryPath('blog', entry) })),
    ...changes.map((entry) => ({ entry, section: 'Changelog', path: entryPath('changelog', entry) }))
  ].sort((a, b) => b.entry.data.date.getTime() - a.entry.data.date.getTime());

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '<channel>',
    `<title>${escape(SITE_NAME)}</title>`,
    `<link>${absolute('/')}</link>`,
    `<atom:link href="${absolute('/rss.xml')}" rel="self" type="application/rss+xml"/>`,
    `<description>${escape(`Blog posts and changelog entries from ${AUTHOR}'s developer site.`)}</description>`,
    '<language>en-us</language>',
    ...items.map(({ entry, section, path }) =>
      [
        '<item>',
        `<title>${escape(entry.data.title)}</title>`,
        `<link>${absolute(path)}</link>`,
        `<guid isPermaLink="true">${absolute(path)}</guid>`,
        `<pubDate>${entry.data.date.toUTCString()}</pubDate>`,
        `<category>${section}</category>`,
        `<description>${escape(entry.data.summary)}</description>`,
        '</item>'
      ].join('')
    ),
    '</channel>',
    '</rss>',
    ''
  ].join('\n');
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
