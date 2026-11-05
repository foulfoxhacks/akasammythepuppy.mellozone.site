#!/usr/bin/env node
// The furry webring's widget in a real browser, against the real Content Security Policy.
//
// The ring's two scripts are stood in for, so this needs no network and shows what happens once
// the ring lists this site, which a live run can't. The stand-in keeps the markup of the real
// onionring-widget.js, because its inline onclick is what the policy has to allow by hash.
//
// Usage: node tools/test-webring.mjs [base-url]   (requires npm run preview)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8787';
const RING = 'https://furryring.neocities.org';
const NEIGHBOUR = 'https://ring-neighbour.example/';

const variables = (sites) => `var sites = ${JSON.stringify(sites)}; var ringName = 'furryring'; var ringID = 'furryring'; var useIndex = true; var indexPage = '${RING}/userlist.html'; var useRandom = true;`;
const WIDGET = `
  var tag = document.getElementById(ringID);
  var thisIndex = sites.findIndex((site) => location.href.startsWith(site));
  function randomSite() { var others = sites.slice(); others.splice(thisIndex, 1); location.href = others[0]; }
  if (thisIndex < 0) {
    tag.insertAdjacentHTML('afterbegin', "<table><tr><td>i'll be in <a href='${RING}/' target='_parent'>furryring</a> as soon as the webmaster gets around to it!</td></tr></table>");
  } else {
    tag.insertAdjacentHTML('afterbegin', "<table><tr><td class='webring-prev'><a href='" + sites[1] + "' target='_parent'>&lt;&lt;</a></td><td class='webring-info'><a href='${RING}/' target='_parent'>" + ringName + "</a></br><span class='webring-links'><a href='javascript:void(0)' onclick='return randomSite();' target='_parent'>?</a> | <a href='" + indexPage + "'>list</a> | <a href='https://garlic.garden/onionring/' target='_parent'>!</a></span></td><td class='webring-next'><a href='" + sites[1] + "' target='_parent'>&gt;&gt;</a></td></tr></table>");
  }
`;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let checks = 0;

async function open(sites) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const state = { errors: [] };
  page.on('console', (message) => { if (message.type() === 'error') state.errors.push(message.text()); });
  page.on('pageerror', (error) => state.errors.push(String(error)));
  const script = (body) => (request) => (sites ? request.fulfill({ contentType: 'text/javascript', body }) : request.abort());
  await page.route(`${RING}/onionring-variables.js`, script(variables(sites)));
  await page.route(`${RING}/onionring-widget.js`, script(WIDGET));
  await page.route(`${NEIGHBOUR}**`, (request) => request.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Neighbour</title>' }));
  await page.goto(new URL('/buttons/', base).href, { waitUntil: 'load' });
  await page.getByRole('button', { name: 'Reject all' }).click();
  return { context, page, state };
}

const localRing = new URL('/', base).href;

try {
  // Before the ring's webmaster adds this site.
  {
    const { context, page, state } = await open([NEIGHBOUR]);
    await page.waitForSelector('#furryring table');
    assert.match(await page.textContent('#furryring'), /as soon as the webmaster/);
    assert.deepEqual(state.errors, [], 'no console errors, which includes CSP violations');
    await context.close();
    checks += 1;
  }

  // Once it's listed, the ring's links work and the page still fits.
  for (const width of [320, 768, 1280]) {
    const { context, page, state } = await open([localRing, NEIGHBOUR]);
    await page.setViewportSize({ width, height: 800 });
    await page.waitForSelector('#furryring .webring-info');
    assert.equal(await page.getAttribute('.webring-next a', 'href'), NEIGHBOUR);
    assert.equal(await page.getAttribute('.webring-prev a', 'href'), NEIGHBOUR);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(overflow, 0, `the page overflows at ${width}px`);
    const small = await page.$$eval('#furryring a', (links) => links.filter((link) => { const box = link.getBoundingClientRect(); return box.width < 24 || box.height < 24; }).map((link) => link.textContent));
    assert.deepEqual(small, [], `ring links too small to tap at ${width}px`);
    assert.deepEqual(state.errors, []);
    await context.close();
    checks += 1;
  }

  // The random link is the widget's one inline handler, allowed by its hash.
  {
    const { context, page } = await open([localRing, NEIGHBOUR]);
    await page.waitForSelector('#furryring .webring-links');
    await page.click('#furryring .webring-links a:first-child');
    await page.waitForURL(NEIGHBOUR);
    await context.close();
    checks += 1;
  }

  // With the ring unreachable, the page keeps its link and shows no empty box.
  {
    const { context, page } = await open(null);
    await page.waitForTimeout(200);
    assert.equal(await page.locator('#furryring table').count(), 0);
    assert.equal(await page.$eval('#furryring', (box) => box.getBoundingClientRect().height), 0);
    assert.equal(await page.getAttribute('#webring p a', 'href'), `${RING}/`);
    await context.close();
    checks += 1;
  }

  // No other page may run it.
  {
    const answer = await fetch(new URL('/about/', base));
    assert.doesNotMatch(answer.headers.get('content-security-policy'), /furryring/);
    checks += 1;
  }

  console.log(`[webring] ${checks} checks passed`);
} finally {
  await browser.close();
}
