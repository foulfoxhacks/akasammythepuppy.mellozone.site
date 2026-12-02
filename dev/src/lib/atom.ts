// Atom feeds of GitHub releases: one per project (/tools/<slug>/releases.xml) and one for the whole
// site (/releases.xml). Each entry is a release as GitHub published it, linking to its section on
// the project page, with the release notes as HTML and every attached file as an enclosure.

import { SITE_NAME } from './profile';
import { AUTHOR, CREATOR_SITE } from './shared';
import { absolute } from './seo';
import { GITHUB_POLLED, releaseAnchor, releaseChannel, renderNotes, type DirectoryEntry, type Release } from './directory';
import { toolPath } from './tools';

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface FeedItem {
  entry: DirectoryEntry;
  release: Release;
}

function item({ entry, release }: FeedItem) {
  const link = absolute(`${toolPath(entry.project.slug)}#${releaseAnchor(release)}`);
  const title = `${entry.project.name} ${release.tag}${release.name !== release.tag ? `: ${release.name}` : ''} (${releaseChannel(release)})`;
  const files = release.assets.length
    ? `<ul>${release.assets.map((asset) => `<li><a href="${escape(asset.url)}">${escape(asset.name)}</a>${asset.sha256 ? ` SHA-256 <code>${asset.sha256}</code>` : ''}</li>`).join('')}</ul>`
    : '<p>No files are attached to this release.</p>';
  const content = `<p>${release.prerelease ? "Pre-release" : "Stable release"} of ${escape(entry.project.name)}, published on GitHub: <a href="${escape(release.url)}">${escape(release.url)}</a></p>${release.body ? renderNotes(release.body, 2) : ''}${files}`;
  return [
    '<entry>',
    `<id>${escape(release.url)}</id>`,
    `<title>${escape(title)}</title>`,
    `<link rel="alternate" type="text/html" href="${escape(link)}"/>`,
    `<link rel="related" type="text/html" href="${escape(release.url)}"/>`,
    ...release.assets.map((asset) => `<link rel="enclosure" href="${escape(asset.url)}" length="${asset.size}" title="${escape(asset.name)}"/>`),
    `<published>${release.publishedAt}</published>`,
    `<updated>${release.publishedAt}</updated>`,
    `<category term="${release.prerelease ? 'prerelease' : 'stable'}" label="${releaseChannel(release)}"/>`,
    `<content type="html">${escape(content)}</content>`,
    '</entry>'
  ].join('');
}

export function atomFeed({ title, subtitle, path, alternate, items }: { title: string; subtitle: string; path: string; alternate: string; items: FeedItem[] }) {
  // A feed with no releases still says when GitHub was last asked.
  const updated = items[0]?.release.publishedAt ?? `${GITHUB_POLLED}T00:00:00Z`;
  const xml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-US">',
    `<id>${absolute(path)}</id>`,
    `<title>${escape(title)}</title>`,
    `<subtitle>${escape(subtitle)}</subtitle>`,
    `<link rel="self" type="application/atom+xml" href="${absolute(path)}"/>`,
    `<link rel="alternate" type="text/html" href="${absolute(alternate)}"/>`,
    `<updated>${updated}</updated>`,
    `<author><name>${escape(AUTHOR)}</name><uri>${CREATOR_SITE}</uri></author>`,
    `<generator>${escape(SITE_NAME)}</generator>`,
    ...items.map(item),
    '</feed>',
    ''
  ].join('\n');
  return new Response(xml, { headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' } });
}
