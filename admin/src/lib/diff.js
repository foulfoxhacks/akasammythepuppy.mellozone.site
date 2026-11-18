// Line differences between two versions of a post, for the history page's comparison.
//
// Myers' algorithm on lines, after setting aside the lines both versions start and end with, so an
// edit to one paragraph costs only that paragraph. Posts are at most 200 KB, but the console runs on
// Workers Free, so the search stops after MAX_EDITS changes and shows the rest of the middle as
// removed then added: still correct, just not the smallest difference.

export const CONTEXT = 3;
const MAX_EDITS = 1500;

/** A file's lines, without the empty one after its last line break. No file is no lines. */
export function splitLines(text) {
  if (text === null || text === undefined || text === '') return [];
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

// The shortest edit script between a and b (arrays of numbers), as [kind, aIndex, bIndex] steps,
// or null when it needs more than maxEdits changes.
function myers(a, b, maxEdits) {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace = [];
  for (let d = 0; d <= Math.min(max, maxEdits); d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, n, m);
    }
  }
  return null;
}

function backtrack(trace, n, m) {
  const steps = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const snapshot = trace[d];
    const at = (k) => snapshot[k + d + 1];
    const k = x - y;
    const previousK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const previousX = at(previousK);
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) { x--; y--; steps.push(['same', x, y]); }
    if (d > 0) {
      if (x === previousX) steps.push(['add', x, previousY]);
      else steps.push(['remove', previousX, y]);
    }
    x = previousX;
    y = previousY;
  }
  return steps.reverse();
}

/**
 * Every line of both versions in order, each marked same, add or remove, with its line number in
 * the old version (`old`) and the new one (`new`), or null where it has none.
 */
export function diffLines(before, after, {maxEdits = MAX_EDITS} = {}) {
  const a = splitLines(before);
  const b = splitLines(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }

  // Lines become numbers, so the search compares integers.
  const ids = new Map();
  const id = (line) => { if (!ids.has(line)) ids.set(line, ids.size); return ids.get(line); };
  const middleA = a.slice(start, endA).map(id);
  const middleB = b.slice(start, endB).map(id);
  const steps = myers(middleA, middleB, maxEdits)
    ?? [...middleA.map((_, index) => ['remove', index, 0]), ...middleB.map((_, index) => ['add', 0, index])];

  const ops = [];
  for (let index = 0; index < start; index++) ops.push({kind: 'same', text: a[index], old: index + 1, new: index + 1});
  for (const [kind, x, y] of steps) {
    if (kind === 'same') ops.push({kind, text: a[start + x], old: start + x + 1, new: start + y + 1});
    else if (kind === 'remove') ops.push({kind, text: a[start + x], old: start + x + 1, new: null});
    else ops.push({kind, text: b[start + y], old: null, new: start + y + 1});
  }
  for (let index = endA; index < a.length; index++) ops.push({kind: 'same', text: a[index], old: index + 1, new: endB + (index - endA) + 1});
  return ops;
}

export const diffStats = (ops) => ({
  added: ops.filter((op) => op.kind === 'add').length,
  removed: ops.filter((op) => op.kind === 'remove').length
});

/**
 * The rows to show: every change with CONTEXT unchanged lines either side, and a gap row
 * ({kind: 'gap', count}) for each run of unchanged lines left out.
 */
export function diffRows(ops, context = CONTEXT) {
  const near = new Array(ops.length).fill(false);
  ops.forEach((op, index) => {
    if (op.kind === 'same') return;
    for (let at = Math.max(0, index - context); at <= Math.min(ops.length - 1, index + context); at++) near[at] = true;
  });
  const rows = [];
  let hidden = 0;
  ops.forEach((op, index) => {
    if (near[index]) {
      if (hidden) rows.push({kind: 'gap', count: hidden});
      hidden = 0;
      rows.push(op);
    } else hidden++;
  });
  if (hidden) rows.push({kind: 'gap', count: hidden});
  return rows;
}
