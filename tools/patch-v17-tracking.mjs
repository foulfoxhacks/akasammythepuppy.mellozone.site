import fs from 'node:fs/promises';

const files=[
  'index.html',
  'about/index.html',
  'work/index.html',
  'community/index.html',
  'schedule/index.html',
  'connect/index.html',
  'live/index.html'
];

for (const file of files) {
  let source=await fs.readFile(file,'utf8');
  const oldDecl="const pageCategory = document.body?.dataset?.metaCategory || document.body?.className || 'creator-site';";
  const newDecl="const getPageCategory = () => document.body?.dataset?.metaCategory || document.body?.className || 'creator-site';";
  if(source.includes(oldDecl)) source=source.replace(oldDecl,newDecl);
  source=source.replace(/content_category:\s*pageCategory,/g,'content_category: getPageCategory(),');
  await fs.writeFile(file,source);
}
console.log('[tracking] canonical page category lookup patched');
