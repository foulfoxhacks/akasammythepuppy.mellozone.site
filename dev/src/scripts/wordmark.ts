// Fits the home page wordmark to its column with Archivo's width axis: the size is set in CSS
// (limited by the window's height), and this finds the font-stretch at which the word spans the
// column exactly, by a short search over the axis.
// On arrival the word opens from its narrowest cut to that width; with reduced motion it is
// simply set.

import { gsap } from 'gsap';
import { motionReduced } from '../lib/display';

const MIN = 62;
const MAX = 125;

function measure(word: HTMLElement, stretch: number) {
  word.style.fontStretch = `${stretch}%`;
  return word.getBoundingClientRect().width;
}

function fit(word: HTMLElement) {
  const column = word.parentElement!.clientWidth;
  // On a narrow column even the narrowest cut can be too wide at the CSS size: shrink the size
  // until it fits, then widen with the axis as usual.
  word.style.fontSize = '';
  const narrowest = measure(word, MIN);
  if (narrowest > column) {
    const size = parseFloat(getComputedStyle(word).fontSize);
    word.style.fontSize = `${Math.floor((size * column) / narrowest)}px`;
  }
  // Width grows with stretch but not linearly at the wide end, so search for it.
  let low = MIN;
  let high = MAX;
  for (let step = 0; step < 9; step += 1) {
    const middle = (low + high) / 2;
    if (measure(word, middle) <= column) low = middle;
    else high = middle;
  }
  word.style.fontStretch = '';
  return Math.floor(low * 10) / 10;
}

export function setupWordmark() {
  const word = document.querySelector<HTMLElement>('[data-wordmark]');
  if (!word) return;
  let tween: gsap.core.Tween | null = null;
  const set = (stretch: number) => word.style.setProperty('--fit-stretch', `${stretch}%`);

  const open = () => {
    const stretch = fit(word);
    if (motionReduced()) return set(stretch);
    const state = { value: MIN };
    set(MIN);
    tween = gsap.to(state, { value: stretch, duration: 1.3, delay: 0.15, ease: 'expo.out', onUpdate: () => set(state.value) });
  };

  (document.fonts?.ready ?? Promise.resolve()).then(() => {
    open();
    let width = word.parentElement!.clientWidth;
    new ResizeObserver(() => {
      const next = word.parentElement!.clientWidth;
      if (next === width) return;
      width = next;
      tween?.kill();
      set(fit(word));
    }).observe(word.parentElement!);
  });
}
