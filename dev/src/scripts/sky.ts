// The night sky behind every page: a canvas of stars that twinkle, drift a little with the scroll
// (nearer stars faster), and now and then a shooting star. It is decoration only: aria-hidden,
// behind everything, and it never holds content.
//
// The theme decides how it looks through two custom properties on <html> (src/styles/global.css):
// --star-rgb, the star colour, and --star-alpha, how bright they are (0 hides the sky). Reduced
// motion, from the device or from Display settings, draws one still sky and redraws it only on
// resize. The loop stops while the tab is hidden.

const canvas = document.querySelector<HTMLCanvasElement>('canvas.sky');
const context = canvas?.getContext('2d');

if (canvas && context) {
  const root = document.documentElement;
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');

  type Star = { x: number; y: number; r: number; depth: number; phase: number; speed: number; tint: string; base: number };
  type Meteor = { x: number; y: number; vx: number; vy: number; life: number };

  let width = 0;
  let height = 0;
  let stars: Star[] = [];
  let meteor: Meteor | null = null;
  let nextMeteor = 0;
  let starRgb = '255, 255, 255';
  let starAlpha = 1;
  let frame = 0;

  const still = () => root.dataset.motion === 'reduce' || motionQuery.matches;

  // A few stars are warm (the fox's orange) or cold (blue); most are white.
  const TINTS = ['', '', '', '', '', '', '255, 196, 140', '160, 190, 255'];

  function readTheme() {
    const style = getComputedStyle(root);
    starRgb = style.getPropertyValue('--star-rgb').trim() || '255, 255, 255';
    starAlpha = Number.parseFloat(style.getPropertyValue('--star-alpha')) || 0;
  }

  function seed() {
    const count = Math.min(1400, Math.round((width * height) / 1000));
    stars = Array.from({ length: count }, () => {
      const depth = Math.random() ** 2;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.5 + depth * 1.5,
        depth,
        phase: Math.random() * Math.PI * 2,
        speed: 0.0006 + Math.random() * 0.0018,
        tint: TINTS[Math.floor(Math.random() * TINTS.length)],
        base: 0.5 + Math.random() * 0.5
      };
    });
  }

  function resize() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas!.width = Math.round(width * ratio);
    canvas!.height = Math.round(height * ratio);
    context!.setTransform(ratio, 0, 0, ratio, 0, 0);
    seed();
  }

  function draw(time: number) {
    context!.clearRect(0, 0, width, height);
    if (starAlpha <= 0) return;
    const moving = !still();
    const scroll = moving ? window.scrollY : 0;
    for (const star of stars) {
      const y = (((star.y - scroll * (0.04 + star.depth * 0.22)) % height) + height) % height;
      const twinkle = moving ? 0.65 + 0.35 * Math.sin(time * star.speed + star.phase) : 0.85;
      context!.globalAlpha = starAlpha * star.base * twinkle;
      context!.fillStyle = `rgb(${star.tint || starRgb})`;
      if (star.r < 1) {
        context!.fillRect(star.x, y, star.r * 1.8, star.r * 1.8);
      } else {
        context!.beginPath();
        context!.arc(star.x, y, star.r, 0, Math.PI * 2);
        context!.fill();
      }
    }
    if (moving) drawMeteor(time);
    context!.globalAlpha = 1;
  }

  function drawMeteor(time: number) {
    if (!meteor && time > nextMeteor) {
      const fromLeft = Math.random() < 0.5;
      meteor = {
        x: fromLeft ? Math.random() * width * 0.5 : width * (0.5 + Math.random() * 0.5),
        y: Math.random() * height * 0.4,
        vx: (fromLeft ? 1 : -1) * (5 + Math.random() * 3),
        vy: 2 + Math.random() * 1.5,
        life: 1
      };
    }
    if (!meteor) return;
    const tail = 14;
    const gradient = context!.createLinearGradient(meteor.x, meteor.y, meteor.x - meteor.vx * tail, meteor.y - meteor.vy * tail);
    gradient.addColorStop(0, `rgba(${starRgb}, ${0.9 * meteor.life * starAlpha})`);
    gradient.addColorStop(1, `rgba(${starRgb}, 0)`);
    context!.globalAlpha = 1;
    context!.strokeStyle = gradient;
    context!.lineWidth = 1.4;
    context!.beginPath();
    context!.moveTo(meteor.x, meteor.y);
    context!.lineTo(meteor.x - meteor.vx * tail, meteor.y - meteor.vy * tail);
    context!.stroke();
    meteor.x += meteor.vx;
    meteor.y += meteor.vy;
    meteor.life -= 0.012;
    if (meteor.life <= 0 || meteor.x < -200 || meteor.x > width + 200 || meteor.y > height + 200) {
      meteor = null;
      nextMeteor = time + 7000 + Math.random() * 9000;
    }
  }

  function loop(time: number) {
    draw(time);
    frame = still() || starAlpha <= 0 ? 0 : requestAnimationFrame(loop);
  }

  function start() {
    cancelAnimationFrame(frame);
    readTheme();
    if (document.visibilityState === 'hidden') return;
    if (still() || starAlpha <= 0) {
      frame = 0;
      draw(performance.now());
    } else {
      frame = requestAnimationFrame(loop);
    }
  }

  resize();
  nextMeteor = performance.now() + 3000;
  start();

  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resize();
      start();
    }, 150);
  });
  document.addEventListener('visibilitychange', start);
  motionQuery.addEventListener('change', start);
  // Display settings change the theme and motion on <html>; follow them without a reload.
  new MutationObserver(start).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-motion'] });
  root.dataset.sky = '';
}
