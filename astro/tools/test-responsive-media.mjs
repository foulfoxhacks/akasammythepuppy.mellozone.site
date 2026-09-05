import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { requestedWidths, localImage, canResize, variant } from './responsive-media.mjs';

test('validate bounded variant counts and local-only source paths', () => {
  assert.deepEqual(requestedWidths('512,192,320,320'), [192,320,512]);
  for (const invalid of ['', '0', '4097', '100.5', '32,64,96,128,160']) assert.throws(() => requestedWidths(invalid));
  for (const invalid of ['https://example.com/a.jpg', '/assets/images/../../secret.png', '/assets/images/%2e%2e/a.png', '/assets/images/logo.svg']) assert.throws(() => localImage(invalid, process.cwd()));
});

test('leave animation and EXIF-oriented sources untouched', () => {
  const normal = { format:'webp', width:512, height:512 };
  assert.equal(canResize(normal), true);
  assert.equal(canResize({...normal, pages:2}), false);
  assert.equal(canResize({...normal, orientation:6}), false);
  assert.equal(canResize({...normal, format:'svg'}), false);
});

test('derivatives preserve aspect ratio and transparency without enlarging or mutating originals', async () => {
  const buffer = await sharp({ create:{width:512,height:256,channels:4,background:{r:238,g:137,b:35,alpha:.6}}}).png().toBuffer();
  const copy = Buffer.from(buffer);
  const resized = await variant(buffer, 192);
  assert.ok(resized);
  assert.equal(resized.width,192);
  assert.equal(resized.height,96);
  assert.ok(resized.data.length < buffer.length);
  assert.equal((await sharp(resized.data).metadata()).hasAlpha, true);
  assert.deepEqual(buffer, copy);
  assert.equal(await variant(buffer, 1024), null);
});
