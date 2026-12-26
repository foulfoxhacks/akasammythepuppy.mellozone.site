// The routes the layout suites (test-responsive-a11y, test-text-fit, test-themes) render.
//
// Every video watch page (/social/videos/<slug>/) is the same template filled from the video
// archive, and there is one per video Sammy has ever posted, so rendering each at five widths and
// three themes would grow the suites with every upload while checking nothing new. These suites
// render a fixed sample that covers what changes the layout: the newest and oldest videos, the
// longest title, one with no thumbnail and one with a landscape (YouTube) player. test-browser
// still checks every watch page for its canonical, robots, structured data and console errors.
import fs from 'node:fs';

const VIDEO_PAGE = /^\/social\/videos\/[^/]+\/$/;

export function sampleVideoRoutes(routes, archive = JSON.parse(fs.readFileSync(new URL('../../src/data/video-archive.json', import.meta.url), 'utf8'))) {
  const videos = archive.videos ?? [];
  const pick = new Set();
  const add = (video) => video && pick.add(`/social/videos/${video.slug}/`);
  add(videos[0]);
  add(videos.at(-1));
  add([...videos].sort((a, b) => (b.title || '').length - (a.title || '').length)[0]);
  add(videos.find((video) => !video.thumbnail));
  add(videos.find((video) => video.posts[0]?.platform === 'youtube' && video.thumbnailWidth > video.thumbnailHeight));
  return routes.filter((route) => !VIDEO_PAGE.test(route) || pick.has(route));
}
