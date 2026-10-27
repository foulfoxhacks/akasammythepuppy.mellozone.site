/* Optional pointer decoration only. Content never waits for startup animation. */
(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !window.matchMedia('(hover: hover) and (pointer: fine)').matches ||
      typeof Element.prototype.animate !== 'function') return;

  let lastPixelAt = 0;
  window.addEventListener('pointermove', (event) => {
    // The Display settings panel can turn reduced motion on while the page is open.
    if (document.documentElement.dataset.motion === 'reduce') return;
    const now = performance.now();
    if (now - lastPixelAt < 46) return;
    lastPixelAt = now;
    const pixel = document.createElement('i');
    pixel.className = 'trail-pixel';
    pixel.setAttribute('aria-hidden', 'true');
    pixel.style.left = `${event.clientX}px`;
    pixel.style.top = `${event.clientY}px`;
    document.body.append(pixel);
    const rotation = Math.round(Math.random() * 100 - 50);
    const x = Math.round(Math.random() * 24 - 12);
    const y = Math.round(Math.random() * 16 + 12);
    const motion = pixel.animate([
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: `translate(${x}px, ${y}px) rotate(${rotation}deg) scale(0)` }
    ], { duration: 620, easing: 'ease-out', fill: 'both' });
    motion.finished.then(() => pixel.remove(), () => pixel.remove());
  }, { passive: true });
})();
