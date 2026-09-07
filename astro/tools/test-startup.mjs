import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const motion = await readFile(new URL('../public/assets/js/site-motion.js', import.meta.url), 'utf8');

test('startup motion never touches content, starts timers, or requires session storage', () => {
  for (const reduced of [true, false]) for (const fine of [true, false]) for (const supportsAnimation of [true, false]) {
    const listeners = [];
    const context = {
      window: {
        matchMedia: query => ({ matches: query.includes('reduced-motion') ? reduced : fine }),
        addEventListener: (type, callback, options) => listeners.push({type,callback,options}),
        get sessionStorage() { throw Error('Storage unavailable'); },
        setTimeout() { throw Error('No startup timer permitted'); }
      },
      Element: { prototype: supportsAnimation ? { animate() {} } : {} },
      get document() { throw Error('Startup must not mutate or hide the document'); }
    };
    vm.runInNewContext(motion, context);
    assert.equal(listeners.length, !reduced && fine && supportsAnimation ? 1 : 0);
    for (const listener of listeners) {
      assert.equal(listener.type, 'pointermove');
      assert.equal(listener.options.passive, true);
    }
  }
});
