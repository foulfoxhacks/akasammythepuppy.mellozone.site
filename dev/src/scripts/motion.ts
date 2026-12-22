// The home page's motion, choreographed with GSAP. Three movements, each tied to something real:
//   the wordmark opens from Archivo's narrowest cut to the width that fills its column;
//   each section's dimension line is drawn across as the section arrives;
//   spread screenshots drift a few percent inside their frames.
// The sections' titles and text slide in with CSS instead (base.css, "Lists step in"): a
// scroll-driven animation the browser positions itself, so a block can never be left hidden by a
// measurement taken before the page changed height.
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
  });
}

// The page changes height after load: the projects ring shows one write-up instead of six once it
// draws, and fonts and pictures settle. Every trigger is measured again when that happens, or a
// block below would wait for a scroll position that no longer exists and stay hidden.
let pending = 0;
const remeasure = () => {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => ScrollTrigger.refresh());
};

export function setupMotion() {
  setupWordmark();
  start();
  new ResizeObserver(remeasure).observe(document.body);
  document.addEventListener('ffh:display', start);
}
