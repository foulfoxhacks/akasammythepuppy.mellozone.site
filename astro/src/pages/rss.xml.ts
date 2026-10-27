// An RSS feed of the site's dated, authored entries: the changelog and the blog.
//
// lastBuildDate is the newest entry's date rather than the time of the build, so a rebuild that
// changes no entry produces the same file.
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { AUTHOR, SITE } from '../lib/site-chrome';

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const GET: APIRoute = async () => {
  const sections = [['changelog', 'Changelog'], ['blog', 'Blog']] as const;
  const items = (await Promise.all(sections.map(async ([section, category]) =>
    (await getCollection(section, ({ data }) => !data.draft)).map((entry) => ({ section, category, entry })))))
    .flat()
    .sort((a, b) => b.entry.data.date.getTime() - a.entry.data.date.getTime() || a.entry.data.title.localeCompare(b.entry.data.title));
  const latest = items.reduce<Date | null>((newest, { entry }) => {
    const date = entry.data.updated ?? entry.data.date;
    return !newest || date > newest ? date : newest;
  }, null);
  const body = items.map(({ section, category, entry }) => {
    const url = `${SITE}/${section}/${entry.data.slug || entry.id.replace(/\.md$/i, '')}/`;
    return [
      '<item>',
      `<title>${escape(entry.data.title)}</title>`,
      `<link>${url}</link>`,
      `<guid isPermaLink="true">${url}</guid>`,
      `<pubDate>${entry.data.date.toUTCString()}</pubDate>`,
      `<category>${category}</category>`,
      `<description>${escape(entry.data.summary)}</description>`,
      '</item>'
    ].join('');
  }).join('\n');
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>',
    `<title>${escape(AUTHOR)}: changelog and blog</title>`,
    `<link>${SITE}/</link>`,
    `<atom:link href="${SITE}/rss.xml" rel="self" type="application/rss+xml"/>`,
    `<description>New entries from the ${escape(AUTHOR)} creator site changelog and blog.</description>`,
    '<language>en-us</language>',
    latest ? `<lastBuildDate>${latest.toUTCString()}</lastBuildDate>` : '',
    body,
    '</channel></rss>',
    ''
  ].filter((line, index, all) => line || index === all.length - 1).join('\n');
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
