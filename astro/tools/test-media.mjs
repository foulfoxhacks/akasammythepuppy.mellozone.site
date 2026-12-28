// The media library's checks and public route (worker/src/media.js): types by their first bytes,
// SVG refused, EXIF, GPS and XMP found, sizes read from headers, content-hash keys, the quota, the
// usage scan, and /media/<hash> served through the site Worker from a stand-in R2 bucket and D1
// played by node:sqlite with the site's real schema.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/src/worker.js';
import {
  DEFAULT_QUOTA_BYTES, MAX_ORIGINAL_BYTES, MB, PUBLIC_CACHE, checkImage, checkUpload, deleteMedia, findMetadata, imageSize, insertMedia,
  isMediaKey, listMedia, mediaReferences, mediaResponse, mediaSetup, parseMediaPath, quotaCheck, readAlt, readQuota, readQuotaSetting,
  saveQuotaSetting, sha256Hex, sniffType, storeUpload, totalBytes, updateAlt, usageByItem, usedBytes
} from '../worker/src/media.js';
import { reservedReason } from '../worker/src/redirects.js';
import { CONSOLE_PATHS } from '../worker/src/admin-console.js';
import { mediaUsage } from './admin-report.mjs';
import { avif, gif, jpeg, png, svg, webp } from './lib/media-fixtures.mjs';

const SITE = 'https://akasammythepuppy.me';
const schema = await fs.readFile(new URL('./site-db.sql', import.meta.url), 'utf8');
const hex = (data) => createHash('sha256').update(data).digest('hex');

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  return {
    raw: db,
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      const api = {
        bind: (...values) => { args = values; return api; },
        all: async () => ({ results: statement.all(...args) }),
        first: async () => statement.get(...args) ?? null,
        run: async () => ({ meta: { changes: Number(statement.run(...args).changes) } })
      };
      return api;
    }
  };
}

/** An R2 bucket in memory, with the calls the library makes. */
function r2() {
  const objects = new Map();
  const object = (key) => {
    const stored = objects.get(key);
    return stored ? { key, size: stored.bytes.length, httpMetadata: stored.httpMetadata, body: new Blob([stored.bytes]).stream() } : null;
  };
  return {
    objects,
    put: async (key, bytes, options = {}) => {
      if (options.sha256 && options.sha256 !== hex(bytes)) throw new Error('checksum mismatch');
      objects.set(key, { bytes: new Uint8Array(bytes), httpMetadata: options.httpMetadata ?? {} });
    },
    get: async (key) => object(key),
    head: async (key) => object(key),
    delete: async (keys) => { for (const key of [keys].flat()) objects.delete(key); },
    createMultipartUpload: async () => { throw new Error('unused'); }
  };
}

test('types are told by their first bytes, and SVG is named so it can be refused', () => {
  assert.equal(sniffType(jpeg(10, 10)), 'image/jpeg');
  assert.equal(sniffType(png(10, 10)), 'image/png');
  assert.equal(sniffType(webp(10, 10)), 'image/webp');
  assert.equal(sniffType(webp(10, 10, { exif: true })), 'image/webp');
  assert.equal(sniffType(gif(10, 10)), 'image/gif');
  assert.equal(sniffType(avif(10, 10)), 'image/avif');
  assert.equal(sniffType(svg()), 'image/svg+xml');
  assert.equal(sniffType(new TextEncoder().encode('  <svg xmlns="http://www.w3.org/2000/svg"/>')), 'image/svg+xml');
  assert.equal(sniffType(new TextEncoder().encode('<!-- hi --><svg></svg>')), 'image/svg+xml');
  assert.equal(sniffType(new TextEncoder().encode('<html><body>not an image</body></html>')), null);
  assert.equal(sniffType(new TextEncoder().encode('%PDF-1.7')), null);
  assert.equal(sniffType(new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode('ftypmp42')])), null, 'an MP4 is not AVIF');
  assert.equal(sniffType(new Uint8Array()), null);
});

test('sizes are read from each format’s own header', () => {
  assert.deepEqual(imageSize(jpeg(1600, 900)), { width: 1600, height: 900 });
  assert.deepEqual(imageSize(jpeg(1600, 900, { exif: true, xmp: true })), { width: 1600, height: 900 }, 'past APP1 blocks');
  assert.deepEqual(imageSize(png(3000, 2000)), { width: 3000, height: 2000 });
  assert.deepEqual(imageSize(webp(640, 360)), { width: 640, height: 360 });
  assert.deepEqual(imageSize(webp(1280, 720, { exif: true })), { width: 1280, height: 720 }, 'VP8X');
  assert.deepEqual(imageSize(gif(320, 200)), { width: 320, height: 200 });
  assert.deepEqual(imageSize(avif(4000, 3000)), { width: 4000, height: 3000 });
  assert.equal(imageSize(new Uint8Array([0xff, 0xd8, 0xff])), null);
});

test('EXIF, GPS and XMP are found in every format, and a clean file has none', () => {
  for (const make of [jpeg, png, webp]) {
    assert.deepEqual(findMetadata(make(100, 100)), [], `${make.name} clean`);
    assert.deepEqual(findMetadata(make(100, 100, { exif: true })), ['EXIF'], `${make.name} EXIF`);
    assert.deepEqual(findMetadata(make(100, 100, { gps: true })).sort(), ['EXIF', 'GPS'], `${make.name} GPS`);
    assert.deepEqual(findMetadata(make(100, 100, { xmp: true })), ['XMP'], `${make.name} XMP`);
  }
  assert.deepEqual(findMetadata(avif(100, 100)), []);
  assert.deepEqual(findMetadata(avif(100, 100, { exif: true })), ['EXIF']);
  assert.deepEqual(findMetadata(gif(100, 100)), []);
  assert.deepEqual(findMetadata(gif(100, 100, { xmp: true })), ['XMP']);
});

test('an image is refused for its type, size, damage or leftover metadata, with the reason', () => {
  assert.match(checkImage(svg()).error, /SVG files can carry script/);
  assert.match(checkImage(new TextEncoder().encode('hello')).error, /isn’t a JPEG, PNG, WebP, AVIF or GIF/);
  assert.match(checkImage(new Uint8Array()).error, /empty/);
  assert.match(checkImage(new Uint8Array(MAX_ORIGINAL_BYTES + 1)).error, /The most is 15 MB/);
  assert.match(checkImage(jpeg(100, 100, { gps: true })).error, /location \(GPS\) data/);
  assert.match(checkImage(png(100, 100, { exif: true })).error, /camera \(EXIF\) data/);
  assert.match(checkImage(webp(100, 100, { xmp: true })).error, /XMP metadata/);
  assert.match(checkImage(png(20000, 10)).error, /12000 pixels a side/);
  assert.match(checkImage(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])).error, /may be damaged/);
  assert.deepEqual(checkImage(jpeg(1600, 900)), { type: 'image/jpeg', size: { width: 1600, height: 900 } });
});

test('an upload’s variants must be smaller WebP copies at the set widths, and every key is the hash of its bytes', async () => {
  const original = jpeg(2400, 1600);
  const variants = [webp(1280, 853), webp(640, 427), webp(1920, 1280)];
  const { value } = await checkUpload({ original, variants, name: '  Stream   setup.jpg ', alt: ' Sammy at the desk ' });
  assert.equal(value.hash, hex(original));
  assert.ok(isMediaKey(value.hash));
  assert.equal(value.name, 'Stream setup.jpg');
  assert.equal(value.alt, 'Sammy at the desk');
  assert.deepEqual(value.variants.map((variant) => variant.width), [640, 1280, 1920], 'sorted by width');
  for (const variant of value.variants) assert.equal(variant.hash, hex(variant.bytes));
  assert.equal(totalBytes(value), original.length + variants.reduce((sum, item) => sum + item.length, 0));
  assert.equal(await sha256Hex(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

  assert.match((await checkUpload({ original, variants: [png(640, 427)] })).error, /isn’t a WebP image/);
  assert.match((await checkUpload({ original, variants: [webp(800, 533)] })).error, /800 pixels wide/);
  assert.match((await checkUpload({ original: jpeg(1000, 800), variants: [webp(1280, 1024)] })).error, /isn’t smaller than the original/);
  assert.match((await checkUpload({ original, variants: [webp(640, 427), webp(640, 427, { seed: 1 })] })).error, /Two smaller copies are 640/);
  assert.match((await checkUpload({ original, variants: [webp(640, 427, { exif: true })] })).error, /Smaller copy 1 still has camera/);
  assert.match((await checkUpload({ original, alt: 'x'.repeat(301) })).error, /Keep alt text to 300/);
  assert.match((await checkUpload({ original: svg() })).error, /SVG/);
  assert.match((await checkUpload({ original, name: '' })).value.name, /^image-\d{4}-\d{2}-\d{2}$/);
});

test('keys and addresses: only a bare 64-character hash is a media address', () => {
  const key = 'a'.repeat(64);
  assert.equal(parseMediaPath(`/media/${key}`), key);
  for (const bad of [`/media/${key}.png`, `/media/${key}/`, `/media/${'A'.repeat(64)}`, `/media/${'a'.repeat(63)}`, '/media/', '/media-kit/', `/media/../${key}`]) {
    assert.equal(parseMediaPath(bad), null, bad);
  }
  assert.match(reservedReason('/media/anything'), /media library/, 'a redirect can’t take the media addresses');
  assert.equal(reservedReason('/media-kit-old/'), null);
});

test('the quota counts originals and variants, and a limit is typed in megabytes within bounds', async () => {
  assert.deepEqual(quotaCheck(90, 10, 100), { ok: true, used: 90, quota: 100, remaining: 10, after: 100 });
  assert.equal(quotaCheck(90, 11, 100).ok, false);
  assert.deepEqual(readQuota('500'), { value: 500 * MB });
  assert.match(readQuota('10').error, /lower than 50 MB/);
  assert.match(readQuota('20000').error, /higher than 10 GB/);
  assert.match(readQuota('lots').error, /as a number/);
  assert.deepEqual(readAlt('  a  dog \n on a bed '), { value: 'a dog on a bed' });

  const db = d1();
  assert.equal(await readQuotaSetting(db), DEFAULT_QUOTA_BYTES);
  await saveQuotaSetting(db, 300 * MB);
  assert.equal(await readQuotaSetting(db), 300 * MB);
  const { value } = await checkUpload({ original: png(2000, 1000), variants: [webp(640, 320)], alt: 'A banner' });
  await insertMedia(db, value, { by: 'foulfoxhacks' });
  assert.deepEqual(await usedBytes(db), { bytes: totalBytes(value), items: 1 });
  assert.equal(await insertMedia(db, value, { by: 'foulfoxhacks' }), false, 'the same bytes are stored once');
});

test('the tables are listed, searched, filtered, edited and deleted with the real schema', async () => {
  const db = d1();
  const bucket = r2();
  const env = { SITE_DB: db, MEDIA: bucket };
  assert.deepEqual(await mediaSetup(env), { ready: true, bucket: true, tables: true, steps: [] });
  const one = (await checkUpload({ original: jpeg(2000, 1500), variants: [webp(640, 480), webp(1280, 960)], name: 'desk.jpg', alt: 'A tidy desk' })).value;
  const two = (await checkUpload({ original: png(500, 500), name: 'Badge_100%.png' })).value;
  assert.deepEqual(await storeUpload(env, one, { by: 'foulfoxhacks', now: new Date('2026-12-20T10:00:00Z') }), { created: true, hash: one.hash });
  await storeUpload(env, two, { by: 'foulfoxhacks', now: new Date('2026-12-21T10:00:00Z') });
  assert.equal(bucket.objects.size, 4, 'two originals and two variants');
  assert.equal(bucket.objects.get(one.hash).httpMetadata.contentType, 'image/jpeg');
  assert.equal(bucket.objects.get(one.variants[0].hash).httpMetadata.cacheControl, PUBLIC_CACHE);
  assert.equal((await storeUpload(env, one, { by: 'x' })).created, false);

  assert.deepEqual((await listMedia(db)).map((item) => item.name), ['Badge_100%.png', 'desk.jpg'], 'newest first');
  assert.deepEqual((await listMedia(db, { q: 'TIDY' })).map((item) => item.name), ['desk.jpg'], 'alt text is searched');
  assert.deepEqual((await listMedia(db, { q: '100%' })).map((item) => item.name), ['Badge_100%.png'], 'LIKE wildcards are literal');
  assert.deepEqual((await listMedia(db, { q: '_' })).map((item) => item.name), ['Badge_100%.png']);
  assert.deepEqual((await listMedia(db, { type: 'png' })).map((item) => item.name), ['Badge_100%.png']);
  assert.deepEqual((await listMedia(db, { alt: 'missing' })).map((item) => item.name), ['Badge_100%.png']);
  assert.deepEqual((await listMedia(db, { alt: 'present' }))[0].variants.map((variant) => variant.width), [640, 1280]);

  assert.equal(await updateAlt(db, two.hash, 'A round badge'), true);
  assert.equal((await listMedia(db, { alt: 'missing' })).length, 0);
  const removed = await deleteMedia(env, one.hash);
  assert.equal(removed.name, 'desk.jpg');
  assert.equal(bucket.objects.size, 1, 'the original and its variants are gone from R2');
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM media_variants').get().n, 0);
  assert.equal(await deleteMedia(env, one.hash), null);
});

test('without the bucket or the migration, the library says what is missing instead of failing', async () => {
  const bare = { prepare: () => ({ bind() { return this; }, first: async () => { throw new Error('no such table: media_items'); } }) };
  const setup = await mediaSetup({ SITE_DB: bare });
  assert.equal(setup.ready, false);
  assert.equal(setup.steps.length, 2);
  assert.match(setup.steps[0], /creator-media, bound as MEDIA/);
  assert.match(setup.steps[1], /0012_media\.sql/);
  assert.deepEqual((await mediaSetup({ SITE_DB: d1() })).steps.length, 1);
  assert.equal(await readQuotaSetting(bare), DEFAULT_QUOTA_BYTES);
});

test('usage: /media/ addresses are found in any text, and a variant’s use counts for its item', () => {
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  assert.deepEqual(mediaReferences(`![x](/media/${a}) and https://akasammythepuppy.me/media/${b} and /media/${a}`), [a, b]);
  assert.deepEqual(mediaReferences(`/media/${a}0`), [], 'a longer run of hex is not a key');
  const items = [{ hash: a, variants: [{ hash: b }] }, { hash: 'c'.repeat(64), variants: [] }];
  const usage = usageByItem([
    { key: b, kind: 'blog', label: 'A post', href: '/admin/content/edit?file=blog%2Fx.md' },
    { key: b, kind: 'blog', label: 'A post', href: '/admin/content/edit?file=blog%2Fx.md' },
    { key: a, kind: 'page', label: '/about/', href: 'javascript:alert(1)' },
    { key: 'd'.repeat(64), kind: 'page', label: '/x/', href: '/x/' }
  ], items);
  assert.deepEqual(usage.get(a), [{ kind: 'blog', label: 'A post', href: '/admin/content/edit?file=blog%2Fx.md' }, { kind: 'page', label: '/about/', href: null }]);
  assert.equal(usage.get('c'.repeat(64)), undefined);
  assert.equal(usageByItem(undefined, items), null, 'a report from before the library knows nothing');
});

test('the build report lists media addresses in content, records and built pages, once each', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'media-report-'));
  const key = 'e'.repeat(64);
  try {
    await fs.mkdir(`${dir}/about`, { recursive: true });
    await fs.mkdir(`${dir}/admin`, { recursive: true });
    await fs.writeFile(`${dir}/about/index.html`, `<img src="/media/${key}" alt="x">`);
    await fs.writeFile(`${dir}/admin/index.html`, `<img src="/media/${key}">`);
    await fs.writeFile(`${dir}/index.html`, '<p>none</p>');
    const found = await mediaUsage(dir, { blog: [], changelog: [] });
    assert.deepEqual(found, [{ key, kind: 'page', label: '/about/', href: '/about/' }]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('the console’s media pages and uploads are forwarded to it', () => {
  for (const path of ['/admin/media', '/admin/media/', '/admin/media/orphans', '/admin/media/settings', `/admin/media/${'a'.repeat(64)}`, '/admin/api/media/upload', `/admin/api/media/file/${'a'.repeat(64)}`]) {
    assert.ok(CONSOLE_PATHS.some((pattern) => pattern.test(path)), path);
  }
});

test('/media/<hash> is served from R2 for a year, only once the item has alt text, with 304s and HEAD', async () => {
  const db = d1();
  const bucket = r2();
  const original = png(2000, 1000);
  const { value } = await checkUpload({ original, variants: [webp(640, 320)], name: 'banner.png' });
  await storeUpload({ SITE_DB: db, MEDIA: bucket }, value, { by: 'foulfoxhacks' });
  const env = { SITE_DB: db, MEDIA: bucket };
  const fetchMedia = (key, init) => worker.fetch(new Request(`${SITE}/media/${key}`, init), env);

  assert.equal((await fetchMedia(value.hash)).status, 404, 'no alt text yet: not served');
  await updateAlt(db, value.hash, 'A banner');
  const served = await fetchMedia(value.hash);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.equal(served.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(served.headers.get('etag'), `"${value.hash}"`);
  assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
  assert.match(served.headers.get('content-security-policy'), /sandbox/);
  assert.equal(served.headers.get('content-length'), String(original.length));
  assert.deepEqual(new Uint8Array(await served.arrayBuffer()), original);

  const variant = await fetchMedia(value.variants[0].hash);
  assert.equal(variant.status, 200);
  assert.equal(variant.headers.get('content-type'), 'image/webp');

  const head = await fetchMedia(value.hash, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const cached = await fetchMedia(value.hash, { headers: { 'if-none-match': `W/"${value.hash}"` } });
  assert.equal(cached.status, 304);
  assert.equal((await fetchMedia(value.hash, { method: 'POST' })).status, 405);
  assert.equal((await fetchMedia('f'.repeat(64))).status, 404);
  assert.equal((await fetchMedia(`${value.hash}.png`)).status, 404);

  const noBucket = await worker.fetch(new Request(`${SITE}/media/${value.hash}`), { SITE_DB: db });
  assert.equal(noBucket.status, 404, 'without the bucket the address answers not found');
  const broken = await mediaResponse(new Request(`${SITE}/media/${value.hash}`), { MEDIA: bucket, SITE_DB: { prepare: () => ({ bind() { return this; }, first: async () => { throw new Error('no such table'); } }) } });
  assert.equal(broken.status, 503);
  assert.equal(broken.headers.get('cache-control'), 'no-store');

  bucket.objects.delete(value.hash);
  assert.equal((await fetchMedia(value.hash)).status, 404, 'a row without its object is not found');
});
