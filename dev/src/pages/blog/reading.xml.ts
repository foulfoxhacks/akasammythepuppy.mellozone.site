import type { APIRoute } from 'astro';
import { SITE_NAME } from '../../lib/profile';
import { absolute } from '../../lib/seo';
import { READING_ITEMS } from '../../lib/reading';

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The reading list as a feed: each entry's title, its address on its own site, its date and source. */
export const GET: APIRoute = () => {
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '<channel>',
    `<title>${escape(`${SITE_NAME} reading list`)}</title>`,
    `<link>${absolute('/blog/')}</link>`,
    `<atom:link href="${absolute('/blog/reading.xml')}" rel="self" type="application/rss+xml"/>`,
    `<description>${escape('Recent posts and releases from VRChat, the avatar tools, virtual reality news, the furry fandom, Unity and the platforms the projects build on.')}</description>`,
    '<language>en-us</language>',
    ...READING_ITEMS.map((item) =>
      [
        '<item>',
        `<title>${escape(item.title)}</title>`,
        `<link>${escape(item.url)}</link>`,
        `<guid isPermaLink="true">${escape(item.url)}</guid>`,
        `<pubDate>${new Date(`${item.date}T12:00:00Z`).toUTCString()}</pubDate>`,
        `<category>${escape(item.source.name)}</category>`,
        `<description>${escape(`From ${item.source.name}.`)}</description>`,
        '</item>'
      ].join('')
    ),
    '</channel>',
    '</rss>',
    ''
  ].join('\n');
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
