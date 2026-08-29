#!/usr/bin/env node

import { readFile, writeFile, unlink } from 'node:fs/promises';

const path = 'tools/audit.py';
let text = await readFile(path, 'utf8');

const oldBlock = `  for loc in [BASE+'/',BASE+'/work/',BASE+'/connect/']:\n    if found.get(loc,('', '', ''))[0]!='2026-08-25': print(f'\\nERROR: sitemap lastmod does not match meaningful 2026-08-25 content update for {loc}'); failed=True\n  work_url=next((u for u in tree.getroot().findall('s:url',ns) if u.findtext('s:loc',default='',namespaces=ns)==BASE+'/work/'),None)\n  if work_url is None or work_url.findtext('s:lastmod',default='',namespaces=ns)!='2026-08-25': print('\\nERROR: Work sitemap lastmod must match the meaningful portfolio update'); failed=True`;

const newBlock = `  for loc in expected:\n    if found.get(loc,('', '', ''))[0]!='2026-08-29': print(f'\\nERROR: sitemap lastmod does not match meaningful 2026-08-29 creator entity update for {loc}'); failed=True\n  work_url=next((u for u in tree.getroot().findall('s:url',ns) if u.findtext('s:loc',default='',namespaces=ns)==BASE+'/work/'),None)\n  if work_url is None or work_url.findtext('s:lastmod',default='',namespaces=ns)!='2026-08-29': print('\\nERROR: Work sitemap lastmod must match the meaningful creator portfolio update'); failed=True`;

if (!text.includes(oldBlock)) throw new Error('Could not find the stale Aug. 25 sitemap invariant');
text = text.replace(oldBlock, newBlock);
await writeFile(path, text, 'utf8');
await unlink('tools/patch-search-audit-date.mjs');
console.log('Updated sitemap freshness invariant to the Aug. 29 creator entity rewrite.');
