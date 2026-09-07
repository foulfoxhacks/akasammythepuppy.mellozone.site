import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Exercise the actual navigation setup before unrelated page enhancements start.
const source = fs.readFileSync(new URL('../public/assets/js/site-v18.js', import.meta.url), 'utf8');
const marker = source.indexOf('\n  installScrollStateObservers();');
assert.ok(marker > 0, 'navigation setup boundary exists');
const navigation = source.slice(0, marker) + '\n})();';

function harness() {
  const emitter = () => {
    const listeners = {};
    return { addEventListener: (name, fn) => (listeners[name] ??= []).push(fn),
      fire: (name, event = {}) => (listeners[name] ?? []).forEach(fn => fn(event)) };
  };
  const classes = () => {
    const values = new Set();
    return { contains: x => values.has(x), remove: x => values.delete(x),
      toggle(x) { if (values.has(x)) { values.delete(x); return false; } values.add(x); return true; } };
  };
  const link = { closest: () => link };
  const nav = { ...emitter(), classList: classes(), contains: el => el === link };
  const attributes = {};
  const toggle = { ...emitter(), setAttribute: (k, v) => attributes[k] = v, contains: el => el === toggle };
  const document = { ...emitter(), body: { classList: classes() }, activeElement: null,
    querySelector: s => s === '.site-nav' ? nav : s === '.nav-toggle' ? toggle : null,
    querySelectorAll: () => [] };
  toggle.focus = () => { document.activeElement = toggle; document.fire('focusin', { target: toggle }); };
  let mobile = true;
  const window = { ...emitter(), matchMedia: query => ({ get matches() { return query.includes('max-width') ? mobile : false; } }) };
  vm.runInNewContext(navigation, { document, window, getComputedStyle: () => { throw new Error('navigation must not force layout'); } });
  return { document, window, toggle, nav, link, attributes, resize: value => { mobile = value; window.fire('resize'); } };
}

test('mobile menu is inert when closed and Escape returns focus before hiding links', () => {
  const h = harness();
  assert.equal(h.nav.inert, true);
  h.toggle.fire('click');
  assert.equal(h.nav.inert, false);
  assert.equal(h.attributes['aria-expanded'], 'true');
  h.document.activeElement = h.link;
  h.document.fire('keydown', { key: 'Escape' });
  assert.equal(h.document.activeElement, h.toggle);
  assert.equal(h.nav.inert, true);
  assert.equal(h.attributes['aria-expanded'], 'false');
  assert.equal(h.document.body.classList.contains('nav-open'), false);
});

test('desktop transition unlocks scrolling and keeps desktop links available', () => {
  const h = harness();
  h.toggle.fire('click');
  h.resize(false);
  assert.equal(h.nav.inert, false);
  assert.equal(h.nav.classList.contains('open'), false);
  assert.equal(h.document.body.classList.contains('nav-open'), false);
  h.document.activeElement = h.link;
  h.resize(true);
  assert.equal(h.nav.inert, true);
  assert.equal(h.document.activeElement, h.toggle);
});

test('link selection and moving keyboard focus outside close the menu', () => {
  const h = harness();
  h.toggle.fire('click');
  h.nav.fire('click', { target: h.link });
  assert.equal(h.nav.inert, true);
  h.toggle.fire('click');
  h.document.fire('focusin', { target: {} });
  assert.equal(h.nav.inert, true);
  assert.equal(h.document.body.classList.contains('nav-open'), false);
});

test('Connect has no duplicate section menu but retains destination anchors', () => {
  const html = fs.readFileSync(new URL('../src/page-source/connect.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/assets/css/connect-v20.css', import.meta.url), 'utf8');
  assert.ok(!html.includes('connect-v20-jump'));
  assert.ok(!css.includes('connect-v20-jump'));
  for (const id of ['watch', 'post', 'elsewhere', 'professional', 'build', 'community', 'contact']) assert.ok(html.includes('id="' + id + '"'));
});
