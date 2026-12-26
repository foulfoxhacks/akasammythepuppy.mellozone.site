// Page Studio (worker/src/page-blocks.js): every editable page reads as blocks, the operations
// change only blocks, and checkPage refuses everything that could break the live page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {
  PAGES, TEMPLATES, applyTextFields, checkBlock, checkInline, checkPage, describeChanges, duplicateBlock, insertBlock,
  lockReason, moveBlock, readPage, removeBlock, replaceBlock, textFields
} from '../worker/src/page-blocks.js';
import { ANCHORS_FILE, anchorsText, buildAnchors } from './page-anchors.mjs';

const read = (id) => fs.readFile(new URL(`../src/page-source/${id}.html`, import.meta.url), 'utf8');
const anchors = JSON.parse(await fs.readFile(new URL(`../${ANCHORS_FILE}`, import.meta.url), 'utf8'));

const PAGE = `<!DOCTYPE html><html><head><title>T</title></head><body><!--site-header-->
<main id="main-content">
<header><h1>Title</h1></header>
<div class="wrap">
<section aria-labelledby="a"><h2 id="a">Alpha</h2><p>First <strong>one</strong>.</p></section>
<section aria-labelledby="b"><h2 id="b">Beta</h2><p>Second.</p><a href="#a">Back</a></section>
<section aria-labelledby="c" data-live-state="x"><h2 id="c">Gamma</h2><p>Hooked.</p></section>
</div>
<!--page-next-->
</main><!--site-footer--></body></html>`;

test('every page the studio edits reads as blocks, passes its own check, and every unlocked block passes the block checks', async () => {
  for (const page of PAGES) {
    const html = await read(page.id);
    const parsed = readPage(html);
    assert.equal(parsed.error, undefined, page.id);
    assert.ok(parsed.blocks.length >= 2, `${page.id}: at least two sections`);
    assert.deepEqual(checkPage(html, html, { anchors: anchors[page.id] ?? [] }), [], page.id);
    for (const block of parsed.blocks) if (!block.locked) assert.deepEqual(checkBlock(block.html), [], `${page.id} ${block.id}`);
    // The section with the H1, if a page has one in a section, can only be moved.
    for (const block of parsed.blocks) if (/<h1[\s>]/.test(block.html)) assert.ok(block.locked, `${page.id}: the H1 section is locked`);
  }
});

test('the anchor list is current', async () => {
  assert.equal(anchorsText(await buildAnchors()), anchorsText(Object.fromEntries(Object.entries(anchors).filter(([key]) => key !== '$comment'))), 'run: node tools/page-anchors.mjs --write');
  assert.ok(anchors.connect.includes('contact'));
});

test('blocks move among their siblings, and nothing outside them moves', () => {
  const page = readPage(PAGE);
  assert.deepEqual(page.blocks.map((block) => [block.id, block.heading, Boolean(block.locked)]), [['a', 'Alpha', false], ['b', 'Beta', false], ['c', 'Gamma', true]]);
  const moved = moveBlock(PAGE, 0, 'down').html;
  assert.deepEqual(readPage(moved).blocks.map((block) => block.id), ['b', 'a', 'c']);
  assert.deepEqual(checkPage(PAGE, moved), []);
  assert.deepEqual(describeChanges(PAGE, moved), ['Reordered sections']);
  assert.match(moveBlock(PAGE, 0, 'up').error, /already first/);
  assert.deepEqual(readPage(moveBlock(PAGE, 2, 'up').html).blocks.map((block) => block.id), ['a', 'c', 'b'], 'a locked block can still move');
});

test('remove, duplicate and replace respect locks and keep the page whole', () => {
  const removed = removeBlock(PAGE, 0).html;
  assert.deepEqual(readPage(removed).blocks.map((block) => block.id), ['b', 'c']);
  assert.match(checkPage(PAGE, removed).join(' '), /A link points at #a, which isn’t on the page/, 'a link into a removed section is caught');
  assert.match(removeBlock(PAGE, 2).error, /moved but not removed/);
  assert.match(duplicateBlock(PAGE, 2).error, /can’t be copied/);
  assert.match(replaceBlock(PAGE, 2, '<section><h2>x</h2></section>').error, /moved but not edited/);

  const copied = duplicateBlock(PAGE, 1).html;
  const blocks = readPage(copied).blocks;
  assert.deepEqual(blocks.map((block) => block.id), ['a', 'b', 'b-2', 'c']);
  assert.match(blocks[2].html, /<h2 id="b-2">/);
  assert.deepEqual(checkPage(PAGE, copied), []);
  assert.deepEqual(describeChanges(PAGE, copied), ['Added “Beta”']);

  // Removing a locked block by hand (an edited draft) is still refused at publish.
  const sneaky = PAGE.replace(/<section aria-labelledby="c"[\s\S]*?<\/section>\n/, '');
  assert.match(checkPage(PAGE, sneaky).join(' '), /“Gamma” was changed or removed, but it can only be moved/);
  // An anchor other pages link to keeps its section.
  assert.match(checkPage(PAGE, removeBlock(PAGE, 1).html, { anchors: ['b'] }).join(' '), /Other pages link to #b/);
});

test('templates can’t be published until every placeholder is written', () => {
  for (const template of TEMPLATES) assert.deepEqual(checkBlock(template.html()), [], template.id);
  const added = insertBlock(PAGE, 0, TEMPLATES[0].html()).html;
  const blocks = readPage(added).blocks;
  assert.equal(blocks[1].id, 'new-section');
  assert.match(checkPage(PAGE, added).join(' '), /there’s still a placeholder to write \(\[Write/);
  const written = added.replace(/\[Write a short label\]/, 'Label').replace(/\[Write the heading\]/, 'Heading').replace(/\[Write the first paragraph\]/, 'One.').replace(/\[Write the second paragraph\]/, 'Two.');
  assert.deepEqual(checkPage(PAGE, written), []);
  const again = insertBlock(written, -1, TEMPLATES[0].html()).html;
  assert.equal(readPage(again).blocks[0].id, 'new-section-2', 'a second new section gets its own id');
});

test('text fields edit words and inline markup only', () => {
  const block = readPage(PAGE).blocks[0].html;
  const fields = textFields(block);
  assert.deepEqual(fields.map((field) => [field.tag, field.inner]), [['h2', 'Alpha'], ['p', 'First <strong>one</strong>.']]);
  const edited = applyTextFields(block, { 0: 'Alpha &amp; omega', 1: 'New <em>words</em> and <a href="/about/">a link</a>.' });
  assert.equal(edited.error, undefined);
  assert.match(edited.html, /<h2 id="a">Alpha &amp; omega<\/h2><p>New <em>words<\/em> and <a href="\/about\/">a link<\/a>\.<\/p>/);
  assert.match(applyTextFields(block, { 1: 'Bad <script>alert(1)</script>' }).error, /<script> isn’t allowed/);
  assert.match(applyTextFields(block, { 1: '<a href="javascript:alert(1)">x</a>' }).error, /isn’t allowed/);
  assert.match(applyTextFields(block, { 1: '<a href="/" onclick="x()">x</a>' }).error, /Event handlers/);
  assert.match(applyTextFields(block, { 1: '<div>block</div>' }).error, /<div> isn’t allowed/);
  assert.match(applyTextFields(block, { 1: '<strong>unclosed' }).error, /never closed|doesn’t match/);
  assert.match(applyTextFields(block, { 0: '' }).error, /is empty/);
  assert.deepEqual(checkInline('Plain words'), []);
});

test('the HTML editor and checkPage refuse anything that could break or attack the page', () => {
  const swap = (inner) => replaceBlock(PAGE, 0, inner);
  assert.match(swap('<section><h2>x</h2><script>alert(1)</script></section>').error, /<script> isn’t allowed/);
  assert.match(swap('<section style="color:red"><h2>x</h2></section>').error, /Inline styles/);
  assert.match(swap('<section><h2>x</h2><img src="http://evil.example/x.png" alt=""></section>').error, /image .* isn’t allowed/);
  assert.match(swap('<section><h2>x</h2><img src="/x.png" onerror="alert(1)"></section>').error, /Event handlers/);
  assert.match(swap('<section><h1>Second H1</h1></section>').error, /can’t have an H1/);
  assert.match(swap('<section><h2>x</h2></section><section></section>').error, /exactly one <section>/);
  assert.match(swap('<div><h2>x</h2></div>').error, /exactly one <section>/);
  assert.match(swap('<section><svg><foreignObject></foreignObject></svg></section>').error, /<foreignobject> isn’t allowed/);
  assert.match(swap('<section><svg><use href="https://evil.example/x.svg#a"></use></svg></section>').error, /symbol on the same page/);
  assert.equal(swap('<section aria-labelledby="a"><h2 id="a">Alpha</h2><p>Plain.</p></section>').error, undefined);

  const outside = PAGE.replace('<h1>Title</h1>', '<h1>Changed</h1>');
  assert.match(checkPage(PAGE, outside).join(' '), /outside the sections changed/);
  const twoH1 = PAGE.replace('<h2 id="a">Alpha</h2>', '<h1>Second</h1>');
  assert.match(checkPage(PAGE, twoH1).join(' '), /exactly one H1/);
  const duplicateId = PAGE.replace('<h2 id="b">', '<h2 id="a">');
  assert.match(checkPage(PAGE, duplicateId).join(' '), /used twice: a/);
  assert.equal(lockReason('<section><p>ok</p></section>'), null);
  assert.match(lockReason('<section><!-- MARK --><p>x</p></section>'), /markers/);
  assert.match(lockReason('<section><form></form></section>'), /<form>/);
  assert.equal(lockReason('<section class="flow-section" data-tone="tint"><p>x</p></section>'), null, 'styling variants are not script hooks');
});
