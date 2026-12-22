// The home page's motion, choreographed with GSAP. Four movements, each tied to something real:
//   the wordmark opens from Archivo's narrowest cut to the width that fills its column;
//   each section's dimension line is drawn across as the section arrives;
//   the operation sheet ticks off its stations as it scrolls past;
//   spread screenshots drift a few percent inside their frames.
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

function routing() {
  const sheet = document.querySelector<HTMLElement>('[data-routing]');
  if (!sheet) return;
  const operations = [...sheet.children] as HTMLElement[];
  ScrollTrigger.create({
    trigger: sheet,
    start: 'top 85%',
    end: 'bottom 55%',
    onUpdate: ({ progress }) => {
      const reached = Math.round(progress * operations.length);
      operations.forEach((operation, index) => operation.classList.toggle('is-reached', index < reached));
    }
  });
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
    document.querySelectorAll('[data-routing] > *').forEach((operation) => operation.classList.add('is-reached'));
    return;
  }
  context = gsap.context(() => {
    dimensions();
    routing();
    parallax();
  });
}

export function setupMotion() {
  setupWordmark();
  start();
  document.addEventListener('ffh:display', start);
}
