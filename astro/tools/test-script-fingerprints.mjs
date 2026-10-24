import test from 'node:test';
import assert from 'node:assert/strict';
import {fingerprintedScript,rewriteScripts} from './fingerprint-scripts.mjs';

test('script cache identity follows bytes and does not alter external scripts or authored text',()=>{
  const first=fingerprintedScript('site-v18.min.js',Buffer.from('first'));
  assert.equal(first,fingerprintedScript('site-v18.min.js',Buffer.from('first')));
  assert.notEqual(first,fingerprintedScript('site-v18.min.js',Buffer.from('second')));
  assert.throws(()=>fingerprintedScript('../secret.js',Buffer.from('')));
  const external='<script src="https://example.com/site-v18.min.js"></script>';
  const text='<p>/assets/js/site-v18.min.js?v=old</p>';
  const input='<script defer src="/assets/js/site-v18.min.js?v=old"></script>'+external+text;
  const manifest=new Map([['/assets/js/site-v18.min.js',first]]);
  const result=rewriteScripts(input,manifest);
  assert.equal(result,`<script defer src="${first}"></script>`+external+text);
  assert.equal(rewriteScripts(result,manifest),result);
});
