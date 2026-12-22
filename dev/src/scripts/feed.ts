// The back and forward buttons of each sideways reading row (FeedRail.astro). The row already
// scrolls by swipe, scrollbar and keyboard; the buttons move it by most of a screenful and switch
// off at either end.
import { motionReduced } from '../lib/display';

export function setupFeeds() {
  for (const rail of document.querySelectorAll<HTMLElement>('.feed-rail')) {
    const feed = rail.querySelector<HTMLElement>('[data-feed]');
    const controls = rail.querySelector<HTMLElement>('[data-feed-controls]');
    if (!feed || !controls) continue;
    const buttons = [...controls.querySelectorAll<HTMLButtonElement>('[data-feed-step]')];
    const update = () => {
      const max = feed.scrollWidth - feed.clientWidth;
      controls.hidden = max <= 4;
      buttons[0].disabled = feed.scrollLeft <= 4;
      buttons[1].disabled = feed.scrollLeft >= max - 4;
    };
    for (const button of buttons) {
      button.addEventListener('click', () => {
        const step = Number(button.dataset.feedStep) * Math.max(feed.clientWidth * 0.85, 240);
        feed.scrollBy({ left: step, behavior: motionReduced() ? 'auto' : 'smooth' });
      });
    }
    feed.addEventListener('scroll', update, { passive: true });
    new ResizeObserver(update).observe(feed);
    update();
  }
}
