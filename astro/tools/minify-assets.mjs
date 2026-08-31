#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const input = path.join(root, 'public', 'assets', 'js', 'site-v18.js');
const output = path.join(root, 'public', 'assets', 'js', 'site-v18.min.js');
const source = await fs.readFile(input, 'utf8');
const result = await transform(source, {
  loader: 'js',
  minify: true,
  format: 'iife',
  target: 'es2022',
  legalComments: 'none'
});
await fs.writeFile(output, result.code, 'utf8');
console.log(`[minify] ${path.relative(root, input)} -> ${path.relative(root, output)}`);
