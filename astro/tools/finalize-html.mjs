#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

const attrValue = (attrs, name) => attrs.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1] || '';
const normalizeText = (value) => String(value || '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/[↗←→]+$/u, '')
  .trim()
  .slice(0, 180);
const escapeAttribute = (value) => String(value).replace(/&(?!(?:[a-z]+|#\d+|#x[\da-f]+);)/gi, '&amp;').replace(/"/g, '&quot;');
const addAttribute = (tag, name, value) => tag.replace(/\s*\/?>$/, (ending) => ` ${name}="${escapeAttribute(value)}"${ending}`);

function finalizeDocument(document) {
  const protectedBlocks = [];
  let html = document.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, (block) => {
    const token = `___SAMMY_PROTECTED_${protectedBlocks.length}___`;
    protectedBlocks.push(block);
    return token;
  });

  html = html.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (full, attrs, inner) => {
    if (/\btitle=["']/i.test(attrs)) return full;
    const title = normalizeText(attrValue(attrs, 'aria-label') || inner) || attrValue(attrs, 'href');
    if (!title) throw new Error('anchor has no usable title source');
    return `${addAttribute(`<a${attrs}>`, 'title', title)}${inner}</a>`;
  });

  html = html.replace(/<img\b[^>]*>/gi, (tag) => {
    if (/\btitle=["']/i.test(tag) || /\baria-hidden=["']true["']/i.test(tag)) return tag;
    const alt = normalizeText(attrValue(tag, 'alt'));
    return alt ? addAttribute(tag, 'title', alt) : tag;
  });

  return html.replace(/___SAMMY_PROTECTED_(\d+)___/g, (_, index) => protectedBlocks[Number(index)]);
}

async function htmlFiles(directory) {
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await htmlFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.html')) files.push(full);
  }
  return files;
}

const files = await htmlFiles(DIST);
for (const file of files) {
  const original = await fs.readFile(file, 'utf8');
  await fs.writeFile(file, finalizeDocument(original), 'utf8');
}
console.log(`[html-finalize] ${files.length} HTML document(s)`);
