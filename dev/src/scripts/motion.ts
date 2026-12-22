// The home page's motion, choreographed with GSAP. Three movements, each tied to something real:
//   the wordmark opens from Archivo's narrowest cut to the width that fills its column;
//   each section's dimension line is drawn across as the section arrives;
//   spread screenshots drift a few percent inside their frames;
//   each section's title and text blocks slide in from the left as they reach the window, so the
//   lower blocks arrive after, and stack under, the ones above them.
// Nothing hides content: every element is visible without this script, and with reduced motion
// none of it runs. Scrolling is never taken over; every movement is scrubbed by the native scroll.

import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { motionReduced } from '../lib/display';
import { setupWordmark } from './wordmark';

gsap.registerPlugin(ScrollTrigger);

function dimensions() {
  for (const line of gsap.utils.toArray<HTMLElement>('[data-dimension]')) {
    gsap.fromTo(line, { scaleX: 0 }, { scaleX: 1, ease: 'none', scrollTrigger: { trigger: line, start: 'top 92%', end: 'top 55%', scrub: 0.4 } });
  }
}

function parallax() {
  for (const frame of gsap.utils.toArray<HTMLElement>('[data-parallax]')) {
    const image = frame.querySelector('img');
    if (!image) continue;
    gsap.fromTo(image, { yPercent: -2.5 }, { yPercent: 2.5, ease: 'none', scrollTrigger: { trigger: frame, start: 'top bottom', end: 'bottom top', scrub: true } });
  }
}

/** The blocks that slide in: section titles and the text under them. The hero is already on screen. */
const SLIDES = [
  'main section:not(.hero) .section-title',
  '.origin-lead',
  '.origin-quote',
  '.origin-story',
  '.routing-summary',
  '.principle',
  '.work-intro',
  '.collection-note',
  '.collection-group',
  '.ledger-row',
  '.contact-lead',
  '[data-slide]'
].join(', ');

function slides() {
  for (const block of gsap.utils.toArray<HTMLElement>(SLIDES)) {
    gsap.fromTo(
      block,
      { x: -72, autoAlpha: 0 },
      { x: 0, autoAlpha: 1, ease: 'power2.out', scrollTrigger: { trigger: block, start: 'top 94%', end: 'top 68%', scrub: 0.5 } }
    );
  }
}

let context: gsap.Context | null = null;

function start() {
  context?.revert();
  context = null;
  if (motionReduced()) {
    return;
  }
  context = gsap.context(() => {
    dimensions();
    parallax();
    slides();
  });
}

export function setupMotion() {
  setupWordmark();
  start();
  document.addEventListener('ffh:display', start);
}
