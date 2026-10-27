import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {scriptHashes} from './generate-csp.mjs';

test('CSP hashes preserve executable inline bytes and ignore external scripts and JSON-LD',()=>{
  const script='\nwindow.label = "Sammy 🦊";\n';
  const expected=`'sha256-${createHash('sha256').update(script).digest('base64')}'`;
  assert.deepEqual(scriptHashes(`<script>${script}</script><script src="/app.js"></script><script type="application/ld+json">{"@type":"Person"}</script><script type=application/ld+json>{}</script><script type="application/json" id="client-strings">{"Online":"En ligne"}</script><script> </script>`),[expected]);
  assert.notDeepEqual(scriptHashes(`<script>${script.trim()}</script>`),[expected]);
  assert.deepEqual(scriptHashes(`<script data-src="label">${script}</script>`),[expected]);
});
