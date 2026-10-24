// No authored stylesheet may state a declaration that a later identical selector has already
// overridden, and the removal that enforces that must not change what applies.
//
// site-v18.css grew in three layers and re-declared the same selectors in each, so the file said
// `.status-pill { padding: … }` twice with different values and reading it gave a value that was
// not the one in effect. Removing the losers is safe by construction — identical selector text
// means identical specificity, so source order decides — and the fixtures below prove the
// mechanism rather than assuming it.

import assert from 'node:assert/strict';
import test from 'node:test';
import {duplicateDeclarations, flattenCascade, cascadeDifferences, removeOverridden} from './css-duplicates.mjs';

test('no authored stylesheet carries a declaration that cannot apply', async () => {
  const report = await duplicateDeclarations();
  const offenders = report.flatMap((entry) => entry.dead.map((item) =>
    `${entry.file}:${item.line} ${item.selector} { ${item.property} } is overridden at line ${item.overriddenAtLine}`));
  assert.deepEqual(offenders, [], `run node tools/css-duplicates.mjs --write\n  ${offenders.join('\n  ')}`);
});

test('every stylesheet is still parseable and still declares something', async () => {
  for (const entry of await duplicateDeclarations()) {
    assert.ok(entry.ruleCount > 0, `${entry.file}: parsed to no rules at all`);
    assert.ok(flattenCascade(entry.css).size > 0, `${entry.file}: declares nothing`);
  }
});

test('removal deletes the loser and keeps what wins', () => {
  const css = `.pill {\n  display: inline-flex;\n  padding: 2px;\n  color: red;\n}\n.other { color: blue }\n.pill {\n  padding: 8px;\n  color: green;\n}\n`;
  const {css: next, removed} = removeOverridden(css);
  assert.equal(removed, 2, 'padding and color are declared twice; display only once');
  assert.deepEqual(cascadeDifferences(css, next), [], 'what applies must not change');
  assert.match(next, /display: inline-flex/, 'the declaration with no later twin survives');
  assert.doesNotMatch(next, /padding: 2px/);
  assert.doesNotMatch(next, /color: red/);
  assert.match(next, /padding: 8px/);
  assert.match(next, /color: green/);
  assert.match(next, /\.other \{ color: blue \}/, 'an unrelated rule between the two is untouched');
});

test('an earlier !important is not a loser', () => {
  const css = `.a { color: red !important; padding: 1px }\n.a { color: blue; padding: 2px }\n`;
  const {css: next, removed} = removeOverridden(css);
  assert.equal(removed, 1, 'only padding is overridden; the important colour still wins');
  assert.match(next, /color: red !important/);
  assert.deepEqual(cascadeDifferences(css, next), []);

  // …but an !important displaced by a later !important is.
  const both = `.a { color: red !important }\n.a { color: blue !important }\n`;
  assert.equal(removeOverridden(both).removed, 1);
});

test('a rule left with nothing to say is removed entirely', () => {
  const css = `.only { color: red }\n.keep { color: black }\n.only { color: blue }\n`;
  const {css: next} = removeOverridden(css);
  assert.equal(next.match(/\.only/g).length, 1, 'the emptied rule goes, the winning one stays');
  assert.match(next, /\.keep \{ color: black \}/);
  assert.deepEqual(cascadeDifferences(css, next), []);
});

test('selectors are compared as written, and at-rule context separates them', () => {
  // `.a, .b` has different specificity against a given element than a bare `.a`, and a
  // declaration inside a media query does not override one outside it.
  const list = `.a, .b { color: red }\n.a { color: blue }\n`;
  assert.equal(removeOverridden(list).removed, 0, 'a selector list is not the same rule as one of its parts');

  const media = `.a { color: red }\n@media (min-width: 40rem) { .a { color: blue } }\n`;
  assert.equal(removeOverridden(media).removed, 0, 'a media query is a different context');

  const sameMedia = `@media print { .a { color: red } }\n@media print { .a { color: blue } }\n`;
  assert.equal(removeOverridden(sameMedia).removed, 1, 'the same context is the same context');
});

test('a custom property is subject to the same rule', () => {
  const css = `:root { --gold: #aaa; --blue: #00f }\n:root { --gold: #efba65 }\n`;
  const {css: next, removed} = removeOverridden(css);
  assert.equal(removed, 1);
  assert.match(next, /--blue: #00f/, 'a property declared once is kept');
  assert.match(next, /--gold: #efba65/);
  assert.deepEqual(cascadeDifferences(css, next), []);
});

test('the three-layer case collapses to the last layer only', () => {
  // The shape site-v18.css actually had: a base rule, a redesign, and another redesign.
  const css = `.inner-page { background: var(--bg) }\n.mid { color: red }\n.inner-page { background: #111; color: #eee }\n.inner-page { background: #000; color: #fff }\n`;
  const {css: next, removed} = removeOverridden(css);
  assert.equal(removed, 3, 'two backgrounds and one colour lose');
  assert.deepEqual(cascadeDifferences(css, next), []);
  assert.equal(next.match(/\.inner-page/g).length, 1);
  assert.match(next, /background: #000/);
});
