#!/usr/bin/env node
// Times every step of `npm run build` on its own: each command of the prebuild, build and
// postbuild scripts in package.json, in order, as npm would run them. Records each step's wall
// time and its peak resident memory (sampled from /proc every 50 ms, the process tree included),
// then the output's file count and size. Writes .astro/perf/<label>/build.json.
//
//   node tools/profile-build.mjs [label]
//
// Run it twice in a row for a cold and then a warm build; delete dist/ and .astro/ caches first
// for a truly cold one. It changes nothing the build would not.

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const label = process.argv[2] || 'build';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Use a simple label');
const { scripts } = JSON.parse(await fs.readFile('package.json', 'utf8'));
// `npm run minify:assets` inside prebuild is itself a script; expand it to what it runs.
const expand = (command) => command.replace(/^npm run ([\w:-]+)$/, (whole, name) => scripts[name] ?? whole);
const steps = ['prebuild', 'build', 'postbuild'].flatMap((phase) => scripts[phase].split(/\s*&&\s*/).map((command) => ({ phase, command: expand(command) })));

async function treeRss(pid) {
  // Sum VmRSS of the process and its descendants.
  let total = 0;
  const children = new Map();
  for (const entry of await fs.readdir('/proc').catch(() => [])) {
    if (!/^\d+$/.test(entry)) continue;
    const stat = await fs.readFile(`/proc/${entry}/stat`, 'utf8').catch(() => null);
    if (!stat) continue;
    const parent = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(Number(entry));
  }
  const queue = [pid];
  while (queue.length) {
    const current = queue.shift();
    const status = await fs.readFile(`/proc/${current}/status`, 'utf8').catch(() => '');
    total += Number(status.match(/VmRSS:\s+(\d+)/)?.[1] ?? 0);
    queue.push(...(children.get(current) ?? []));
  }
  return total * 1024;
}

function run(command) {
  return new Promise((resolve) => {
    const started = process.hrtime.bigint();
    const child = spawn(command, { shell: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PATH: `${path.resolve('node_modules/.bin')}:${process.env.PATH}`, ASTRO_TELEMETRY_DISABLED: '1' } });
    let peak = 0;
    let log = '';
    child.stdout.on('data', (chunk) => { log += chunk; });
    child.stderr.on('data', (chunk) => { log += chunk; });
    const timer = setInterval(async () => { peak = Math.max(peak, await treeRss(child.pid)); }, 50);
    child.on('close', (code) => {
      clearInterval(timer);
      resolve({ code, ms: Number(process.hrtime.bigint() - started) / 1e6, peakRssBytes: peak, log });
    });
  });
}

async function walk(directory) {
  let files = 0;
  let bytes = 0;
  for (const entry of await fs.readdir(directory, { withFileTypes: true }).catch(() => [])) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) { const inner = await walk(full); files += inner.files; bytes += inner.bytes; } else { files += 1; bytes += (await fs.stat(full)).size; }
  }
  return { files, bytes };
}

const results = [];
const started = Date.now();
for (const step of steps) {
  const result = await run(step.command);
  results.push({ ...step, ms: Math.round(result.ms), peakRssMb: Math.round(result.peakRssBytes / 1048576), code: result.code });
  console.log(`${step.phase.padEnd(9)} ${String(Math.round(result.ms)).padStart(7)} ms ${String(Math.round(result.peakRssBytes / 1048576)).padStart(5)} MB  ${step.command}`);
  if (result.code !== 0) { console.error(result.log.slice(-2000)); process.exitCode = 1; break; }
}
const output = await walk('dist');
const totalMs = Date.now() - started;
console.log(`total     ${String(totalMs).padStart(7)} ms; dist: ${output.files} files, ${(output.bytes / 1048576).toFixed(1)} MB`);
const directory = path.resolve('.astro/perf', label);
await fs.mkdir(directory, { recursive: true });
await fs.writeFile(path.join(directory, 'build.json'), `${JSON.stringify({ label, measuredAt: new Date().toISOString(), node: process.version, totalMs, dist: output, steps: results }, null, 2)}\n`);
