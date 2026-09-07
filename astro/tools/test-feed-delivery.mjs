import {test} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {PUBLIC_ROOT, assetPath, serializeJsonLd} from './feed-contract.mjs';
import {ROOT as socialRoot} from './poll-social-feed.mjs';
import {ROOT as communityRoot} from './poll-mellozone-blog.mjs';
import {verifyRendered,visibleItems} from './check-feed-delivery.mjs';

test('Both pollers write to the same public directory the build deploys',()=>{
  assert.equal(socialRoot,PUBLIC_ROOT);assert.equal(communityRoot,PUBLIC_ROOT);
  assert.equal(path.basename(PUBLIC_ROOT),'public');
});
test('Feed cache paths cannot escape their designated directories',()=>{
  assert.equal(assetPath('/assets/social-cache/post.webp'),path.join(PUBLIC_ROOT,'assets/social-cache/post.webp'));
  for(const url of ['/assets/social-cache/../../secret','https://example.com/image.webp','/assets/data/state.json'])assert.throws(()=>assetPath(url));
});
test('An unchanged build cannot silently pass with fresh JSON but old HTML',()=>{
  const data={items:[{title:'Fresh & current',url:'https://mellozone.site/blog/new'}]};
  assert.throws(()=>verifyRendered('community',data,'<div>Old article</div>'));
  verifyRendered('community',data,'<div data-static-community-feed><a href="https://mellozone.site/blog/new">Fresh &amp; current</a></div>');
});
test('Platform quotas match the initial HTML renderer',()=>{
  const items=['tiktok','instagram','bluesky','youtube'].flatMap(platform=>Array.from({length:8},(_,i)=>({platform,title:`${platform}${i}`})));
  assert.equal(visibleItems('social',{items}).length,16);
  assert.throws(()=>visibleItems('social',{items:[]}));
});
test('Live-state JSON alone cannot hide an outdated public status label',()=>{
  assert.throws(()=>verifyRendered('live',{live:true},'<p data-live-state="offline">Offline</p>'));
  verifyRendered('live',{live:false},'<p data-live-state="offline">Offline</p>');
});
test('Upstream stream titles cannot terminate a JSON-LD script element',()=>{
  const value={name:'A </script><script>alert(1)</script> title'};
  const result=serializeJsonLd(value);
  assert.ok(!result.includes('<'));assert.deepEqual(JSON.parse(result),value);
});
