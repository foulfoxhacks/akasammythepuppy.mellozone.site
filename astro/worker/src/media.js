// The media library (admin/README.md, phase 4): images Sammy uploads from the console, kept in the
// R2 bucket `creator-media` (binding MEDIA) and described in D1 (media_items, media_variants,
// media_settings; migration 0012). The console imports this module at build time, like
// redirects.js, so both Workers check uploads and read the tables with the same code.
//
// - Every stored object is named by the SHA-256 of its own bytes, so a key never changes meaning
//   and its public address (/media/<hash>) can be cached for a year. An extension would put the
//   address under the asset layer's `/*.png` rules (WORKER_SKIPS), so there is none.
// - Only JPEG, PNG, WebP, AVIF and GIF are taken, by their first bytes, never by name or the type
//   the browser claims. SVG is refused: it can carry script.
// - The browser re-encodes each image through a canvas before it is sent, which drops EXIF, and
//   makes the WebP variants (640, 1280, 1920 wide) there too: Queues and paid image transforms are
//   out (README, "Spec items that change"). This module checks the result: no EXIF, GPS or XMP
//   block may be left in an original or a variant.
// - An item without alt text is not used: the public route answers 404 for it until it has some.
// - The library has a total size limit (the quota); an upload that would pass it is refused.

export const MEDIA_PREFIX = '/media/';
export const HASH_PATTERN = /^[0-9a-f]{64}$/;
export const MAX_ORIGINAL_BYTES = 15 * 1024 * 1024;
export const MAX_VARIANT_BYTES = 8 * 1024 * 1024;
export const VARIANT_WIDTHS = [640, 1280, 1920];
export const MAX_DIMENSION = 12000;
export const MB = 1024 * 1024;
export const GB = 1024 * MB;
export const DEFAULT_QUOTA_BYTES = 2 * GB;
export const MIN_QUOTA_BYTES = 50 * MB;
// R2's free storage. The limit is a guard for the site, not a bill, so it can't go higher.
export const MAX_QUOTA_BYTES = 10 * GB;
export const LIMITS = {name: 200, alt: 300};
export const PUBLIC_CACHE = 'public, max-age=31536000, immutable';

export const TYPES = {
  'image/jpeg': {label: 'JPEG', id: 'jpeg'},
  'image/png': {label: 'PNG', id: 'png'},
  'image/webp': {label: 'WebP', id: 'webp'},
  'image/avif': {label: 'AVIF', id: 'avif'},
  'image/gif': {label: 'GIF', id: 'gif'}
};
export const TYPE_IDS = Object.fromEntries(Object.entries(TYPES).map(([type, {id}]) => [id, type]));

/** What the storage needs, for the pages that can't work without it. */
export const SETUP_STEPS = [
  'An R2 bucket named creator-media, bound as MEDIA to the creator site’s Worker (astro/wrangler.jsonc) and to the console’s Worker (admin/wrangler.jsonc).',
  'Migration 0012_media.sql applied to the creator-site database.'
];

const ascii = (bytes, start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u32be = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32le = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const asBytes = (input) => input instanceof Uint8Array ? input : new Uint8Array(input);

/** ISO BMFF boxes from `start` to `end`: [{type, start, end, body}] (body is where its content starts). */
function boxes(bytes, start = 0, end = bytes.length) {
  const out = [];
  let at = start;
  while (at + 8 <= end) {
    let size = u32be(bytes, at);
    const type = ascii(bytes, at + 4, 4);
    let body = at + 8;
    if (size === 1 && at + 16 <= end) { size = u32be(bytes, at + 8) * 2 ** 32 + u32be(bytes, at + 12); body = at + 16; }
    else if (size === 0) size = end - at;
    if (size < body - at || at + size > end) break;
    out.push({type, start: at, end: at + size, body});
    at += size;
  }
  return out;
}

/**
 * The image type from the first bytes: one of TYPES, 'image/svg+xml' (which is refused, but named
 * so the refusal can say why), or null.
 */
export function sniffType(input) {
  const b = asBytes(input);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, i) => b[i] === value)) return 'image/png';
  if (b.length >= 6 && /^GIF8[79]a$/.test(ascii(b, 0, 6))) return 'image/gif';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'image/webp';
  if (b.length >= 16 && ascii(b, 4, 4) === 'ftyp') {
    const size = Math.min(u32be(b, 0), b.length);
    const brands = [ascii(b, 8, 4)];
    for (let at = 16; at + 4 <= size; at += 4) brands.push(ascii(b, at, 4));
    if (brands.includes('avif') || brands.includes('avis')) return 'image/avif';
    return null;
  }
  const head = new TextDecoder('utf-8', {fatal: false}).decode(b.subarray(0, 1024)).replace(/^\uFEFF/, '').trimStart().toLowerCase();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype svg|<svg[\s>])/.test(head)) return 'image/svg+xml';
  return null;
}

/** Width and height read from the image's own header, or null when they can't be found. */
export function imageSize(input, type = sniffType(input)) {
  const b = asBytes(input);
  try {
    if (type === 'image/png' && b.length >= 24 && ascii(b, 12, 4) === 'IHDR') return {width: u32be(b, 16), height: u32be(b, 20)};
    if (type === 'image/gif' && b.length >= 10) return {width: u16le(b, 6), height: u16le(b, 8)};
    if (type === 'image/jpeg') {
      let at = 2;
      while (at + 4 <= b.length) {
        if (b[at] !== 0xff) return null;
        const marker = b[at + 1];
        if (marker === 0xff) { at += 1; continue; }
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }
        const length = u16be(b, at + 2);
        // Start of frame: every SOFn except DHT (C4), JPG (C8) and DAC (CC).
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && at + 9 <= b.length) return {width: u16be(b, at + 7), height: u16be(b, at + 5)};
        if (marker === 0xda || marker === 0xd9) return null;
        at += 2 + length;
      }
      return null;
    }
    if (type === 'image/webp') {
      for (const chunk of riffChunks(b)) {
        const at = chunk.body;
        if (chunk.type === 'VP8X') return {width: u24le(b, at + 4) + 1, height: u24le(b, at + 7) + 1};
        if (chunk.type === 'VP8L' && b[at] === 0x2f) {
          const bits = u32le(b, at + 1);
          return {width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1};
        }
        if (chunk.type === 'VP8 ' && b[at + 3] === 0x9d && b[at + 4] === 0x01 && b[at + 5] === 0x2a) return {width: u16le(b, at + 6) & 0x3fff, height: u16le(b, at + 8) & 0x3fff};
      }
      return null;
    }
    if (type === 'image/avif') {
      const find = (list, name) => list.find((box) => box.type === name);
      const meta = find(boxes(b), 'meta');
      if (!meta) return null;
      const iprp = find(boxes(b, meta.body + 4, meta.end), 'iprp');
      const ipco = iprp && find(boxes(b, iprp.body, iprp.end), 'ipco');
      const ispe = ipco && find(boxes(b, ipco.body, ipco.end), 'ispe');
      return ispe ? {width: u32be(b, ispe.body + 4), height: u32be(b, ispe.body + 8)} : null;
    }
  } catch {
    return null;
  }
  return null;
}

function riffChunks(b) {
  const out = [];
  let at = 12;
  const end = Math.min(b.length, u32le(b, 4) + 8);
  while (at + 8 <= end) {
    const size = u32le(b, at + 4);
    out.push({type: ascii(b, at, 4), body: at + 8, end: at + 8 + size});
    at += 8 + size + (size % 2);
  }
  return out;
}

const includesAscii = (b, text, start = 0, end = b.length) => {
  const needle = [...text].map((c) => c.charCodeAt(0));
  outer: for (let i = start; i + needle.length <= end; i++) {
    for (let j = 0; j < needle.length; j++) if (b[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
};

// The GPS IFD pointer (tag 0x8825) in either byte order, inside an EXIF block.
const hasGpsTag = (b, start, end) => {
  for (let i = start; i + 1 < end; i++) if ((b[i] === 0x88 && b[i + 1] === 0x25) || (b[i] === 0x25 && b[i + 1] === 0x88)) return true;
  return false;
};

/**
 * The metadata blocks left in an image: 'EXIF', 'GPS' (inside EXIF) and 'XMP'. An upload with any
 * of them is refused, because the browser's canvas should have removed them.
 */
export function findMetadata(input, type = sniffType(input)) {
  const b = asBytes(input);
  const found = new Set();
  if (type === 'image/jpeg') {
    let at = 2;
    while (at + 4 <= b.length) {
      if (b[at] !== 0xff) break;
      const marker = b[at + 1];
      if (marker === 0xff) { at += 1; continue; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }
      if (marker === 0xda || marker === 0xd9) break;
      const length = u16be(b, at + 2);
      const end = Math.min(b.length, at + 2 + length);
      if (marker === 0xe1) {
        if (ascii(b, at + 4, 6) === 'Exif\0\0') {
          found.add('EXIF');
          if (hasGpsTag(b, at + 10, end)) found.add('GPS');
        } else if (includesAscii(b, 'http://ns.adobe.com/xap/1.0/', at + 4, Math.min(end, at + 40))) found.add('XMP');
      }
      at += 2 + length;
    }
  } else if (type === 'image/png') {
    let at = 8;
    while (at + 12 <= b.length) {
      const length = u32be(b, at);
      const chunk = ascii(b, at + 4, 4);
      if (chunk === 'eXIf') { found.add('EXIF'); if (hasGpsTag(b, at + 8, at + 8 + length)) found.add('GPS'); }
      if (['iTXt', 'tEXt', 'zTXt'].includes(chunk) && ascii(b, at + 8, 17) === 'XML:com.adobe.xmp') found.add('XMP');
      if (chunk === 'IEND') break;
      at += 12 + length;
    }
  } else if (type === 'image/webp') {
    for (const chunk of riffChunks(b)) {
      if (chunk.type === 'EXIF') { found.add('EXIF'); if (hasGpsTag(b, chunk.body, Math.min(chunk.end, b.length))) found.add('GPS'); }
      if (chunk.type === 'XMP ') found.add('XMP');
    }
  } else if (type === 'image/avif') {
    // Item types in the meta box: an 'Exif' item, or XMP stored as an rdf+xml 'mime' item.
    const meta = boxes(b).find((box) => box.type === 'meta');
    if (meta) {
      if (includesAscii(b, 'Exif', meta.body, meta.end)) found.add('EXIF');
      if (includesAscii(b, 'application/rdf+xml', meta.body, meta.end)) found.add('XMP');
    }
  } else if (type === 'image/gif') {
    if (includesAscii(b, 'XMP DataXMP')) found.add('XMP');
  }
  return [...found];
}

export async function sha256Hex(input) {
  const digest = await crypto.subtle.digest('SHA-256', asBytes(input));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const isMediaKey = (value) => typeof value === 'string' && HASH_PATTERN.test(value);
export const mediaPath = (hash) => `${MEDIA_PREFIX}${hash}`;

/** The key a public /media/ address names, or null. Only the bare hash is an address. */
export function parseMediaPath(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith(MEDIA_PREFIX)) return null;
  const key = pathname.slice(MEDIA_PREFIX.length);
  return isMediaKey(key) ? key : null;
}

export const formatBytes = (bytes) => {
  const value = Number(bytes) || 0;
  if (value >= GB) return `${(value / GB).toFixed(value >= 10 * GB ? 0 : 1)} GB`;
  if (value >= MB) return `${(value / MB).toFixed(value >= 10 * MB ? 0 : 1)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} KB`;
  return `${value} bytes`;
};

/** Whether `adding` more bytes fit under the quota: {ok, used, quota, remaining, after}. */
export function quotaCheck(used, adding, quota) {
  const after = (Number(used) || 0) + (Number(adding) || 0);
  return {ok: after <= quota, used: Number(used) || 0, quota, remaining: Math.max(0, quota - (Number(used) || 0)), after};
}

/** A quota typed in megabytes, as {value} in bytes or {error}. */
export function readQuota(input) {
  const megabytes = Number(String(input ?? '').trim());
  if (!Number.isFinite(megabytes) || megabytes <= 0) return {error: 'Give the limit in megabytes, as a number.'};
  const bytes = Math.round(megabytes * MB);
  if (bytes < MIN_QUOTA_BYTES) return {error: `The limit can’t be lower than ${formatBytes(MIN_QUOTA_BYTES)}.`};
  if (bytes > MAX_QUOTA_BYTES) return {error: `The limit can’t be higher than ${formatBytes(MAX_QUOTA_BYTES)}, the storage R2 gives for free.`};
  return {value: bytes};
}

export const cleanText = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Alt text as stored, or {error}. Empty is allowed: the item just can't be used yet. */
export function readAlt(input) {
  const raw = String(input ?? '').replace(/\s+/g, ' ').trim();
  if (raw.length > LIMITS.alt) return {error: `Keep alt text to ${LIMITS.alt} characters. It has ${raw.length}.`};
  return {value: cleanText(raw, LIMITS.alt)};
}

const describeMetadata = (found) => found.includes('GPS') ? 'location (GPS) data' : found.includes('EXIF') ? 'camera (EXIF) data' : 'XMP metadata';

/** One image's checks: {type, size} or {error}. */
export function checkImage(bytes, {label = 'The file', max = MAX_ORIGINAL_BYTES} = {}) {
  if (!bytes?.length) return {error: `${label} is empty.`};
  if (bytes.length > max) return {error: `${label} is ${formatBytes(bytes.length)}. The most is ${formatBytes(max)}.`};
  const type = sniffType(bytes);
  if (type === 'image/svg+xml') return {error: `${label} is an SVG. SVG files can carry script, so they aren’t taken.`};
  if (!type) return {error: `${label} isn’t a JPEG, PNG, WebP, AVIF or GIF image.`};
  const size = imageSize(bytes, type);
  if (!size || !size.width || !size.height) return {error: `${label} doesn’t say how big it is, so it may be damaged.`};
  if (size.width > MAX_DIMENSION || size.height > MAX_DIMENSION) return {error: `${label} is ${size.width} × ${size.height}. The most is ${MAX_DIMENSION} pixels a side.`};
  const found = findMetadata(bytes, type);
  if (found.length) return {error: `${label} still has ${describeMetadata(found)} in it. Upload it from this page, which removes it.`};
  return {type, size};
}

/**
 * An upload's checks: the original and its variants, with their hashes. {value} or {error}.
 * `variants` are WebP images narrower than the original, each at one of VARIANT_WIDTHS.
 */
export async function checkUpload({original, variants = [], name, alt}) {
  const image = checkImage(original);
  if (image.error) return {error: image.error};
  const altText = readAlt(alt);
  if (altText.error) return {error: altText.error};
  const out = [];
  const widths = new Set();
  if (variants.length > VARIANT_WIDTHS.length) return {error: `Send at most ${VARIANT_WIDTHS.length} smaller copies.`};
  for (const [index, bytes] of variants.entries()) {
    const label = `Smaller copy ${index + 1}`;
    const variant = checkImage(bytes, {label, max: MAX_VARIANT_BYTES});
    if (variant.error) return {error: variant.error};
    if (variant.type !== 'image/webp') return {error: `${label} isn’t a WebP image.`};
    if (!VARIANT_WIDTHS.includes(variant.size.width)) return {error: `${label} is ${variant.size.width} pixels wide. Smaller copies are ${VARIANT_WIDTHS.join(', ')} wide.`};
    if (variant.size.width >= image.size.width) return {error: `${label} isn’t smaller than the original.`};
    if (widths.has(variant.size.width)) return {error: `Two smaller copies are ${variant.size.width} pixels wide.`};
    widths.add(variant.size.width);
    out.push({hash: await sha256Hex(bytes), bytes, type: variant.type, width: variant.size.width, height: variant.size.height});
  }
  const fallbackName = `image-${new Date().toISOString().slice(0, 10)}`;
  return {value: {
    hash: await sha256Hex(original),
    bytes: original,
    type: image.type,
    width: image.size.width,
    height: image.size.height,
    name: cleanText(name, LIMITS.name) || fallbackName,
    alt: altText.value,
    variants: out.sort((a, b) => a.width - b.width)
  }};
}

export const totalBytes = (upload) => upload.bytes.length + upload.variants.reduce((sum, variant) => sum + variant.bytes.length, 0);

// ---- Usage: where each item is referenced -------------------------------------------------------

const REFERENCE = /\/media\/([0-9a-f]{64})(?![0-9a-f])/g;

/** Every media key a text refers to (a /media/<hash> address, absolute or not). */
export function mediaReferences(text) {
  return [...new Set([...String(text ?? '').matchAll(REFERENCE)].map((match) => match[1]))];
}

/**
 * Where each item is used, from the build report's `media` list ({key, kind, label, href}): a Map
 * from an item's hash to its places, counting a reference to any of its variants. null when the
 * report has no list (built before the media library), so nothing can be called unused.
 */
export function usageByItem(references, items) {
  if (!Array.isArray(references)) return null;
  const owner = new Map();
  for (const item of items) {
    owner.set(item.hash, item.hash);
    for (const variant of item.variants ?? []) owner.set(variant.hash, item.hash);
  }
  const usage = new Map();
  for (const reference of references) {
    const item = owner.get(reference?.key);
    if (!item) continue;
    const places = usage.get(item) ?? [];
    if (!places.some((place) => place.kind === reference.kind && place.label === reference.label)) places.push({kind: String(reference.kind ?? ''), label: String(reference.label ?? ''), href: typeof reference.href === 'string' && /^\/(?![/\\])/.test(reference.href) ? reference.href : null});
    usage.set(item, places);
  }
  return usage;
}

// ---- D1 ----------------------------------------------------------------------------------------

/** Whether migration 0012 has been applied. */
export async function mediaTablesReady(db) {
  if (!db) return false;
  try {
    await db.prepare('SELECT 1 FROM media_items LIMIT 1').first();
    await db.prepare('SELECT 1 FROM media_variants LIMIT 1').first();
    return true;
  } catch {
    return false;
  }
}

/** The storage's state for a page: {ready, bucket, tables, steps}. */
export async function mediaSetup(env) {
  const bucket = Boolean(env?.MEDIA && typeof env.MEDIA.put === 'function');
  const tables = await mediaTablesReady(env?.SITE_DB);
  return {ready: bucket && tables, bucket, tables, steps: SETUP_STEPS.filter((_, index) => (index === 0 ? !bucket : !tables))};
}

async function variantsFor(db, hashes) {
  if (!hashes.length) return new Map();
  const {results} = await db.prepare(`SELECT hash, item, width, height, bytes, content_type FROM media_variants
    WHERE item IN (${hashes.map(() => '?').join(', ')}) ORDER BY width`).bind(...hashes).all();
  const map = new Map();
  for (const row of results ?? []) map.set(row.item, [...(map.get(row.item) ?? []), row]);
  return map;
}

/**
 * Items newest first, with their variants. `q` matches the name or the alt text; `type` is one of
 * TYPES' ids; `alt` is 'missing' or 'present'.
 */
export async function listMedia(db, {q = '', type = '', alt = '', limit = 500} = {}) {
  const clauses = [];
  const values = [];
  const query = cleanText(q, 100).toLowerCase();
  if (query) {
    const like = `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    clauses.push("(lower(name) LIKE ? ESCAPE '\\' OR lower(alt) LIKE ? ESCAPE '\\')");
    values.push(like, like);
  }
  if (TYPE_IDS[type]) { clauses.push('content_type = ?'); values.push(TYPE_IDS[type]); }
  if (alt === 'missing') clauses.push("alt = ''");
  if (alt === 'present') clauses.push("alt <> ''");
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const {results} = await db.prepare(`SELECT hash, name, content_type, bytes, width, height, alt, created_at, created_by, updated_at
    FROM media_items ${where} ORDER BY created_at DESC, hash LIMIT ?`).bind(...values, limit).all();
  const items = results ?? [];
  const variants = await variantsFor(db, items.map((item) => item.hash));
  return items.map((item) => ({...item, variants: variants.get(item.hash) ?? []}));
}

export async function getMedia(db, hash) {
  if (!isMediaKey(hash)) return null;
  const item = await db.prepare(`SELECT hash, name, content_type, bytes, width, height, alt, created_at, created_by, updated_at
    FROM media_items WHERE hash = ?`).bind(hash).first();
  if (!item) return null;
  return {...item, variants: (await variantsFor(db, [hash])).get(hash) ?? []};
}

/** Bytes stored, originals and variants together. */
export async function usedBytes(db) {
  const row = await db.prepare(`SELECT
    (SELECT COALESCE(SUM(bytes), 0) FROM media_items) + (SELECT COALESCE(SUM(bytes), 0) FROM media_variants) AS total,
    (SELECT COUNT(*) FROM media_items) AS items`).first();
  return {bytes: Number(row?.total ?? 0), items: Number(row?.items ?? 0)};
}

export async function readQuotaSetting(db) {
  try {
    const row = await db.prepare("SELECT value FROM media_settings WHERE key = 'quota_bytes'").first();
    const value = Number(row?.value);
    return Number.isFinite(value) && value >= MIN_QUOTA_BYTES && value <= MAX_QUOTA_BYTES ? value : DEFAULT_QUOTA_BYTES;
  } catch {
    return DEFAULT_QUOTA_BYTES;
  }
}

export async function saveQuotaSetting(db, bytes, now = new Date()) {
  await db.prepare(`INSERT INTO media_settings (key, value, updated_at) VALUES ('quota_bytes', ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).bind(String(bytes), now.toISOString()).run();
}

/** Records a checked upload. An item already stored (same bytes) is left as it is. */
export async function insertMedia(db, upload, {by, now = new Date()} = {}) {
  const at = now.toISOString();
  const result = await db.prepare(`INSERT OR IGNORE INTO media_items (hash, name, content_type, bytes, width, height, alt, created_at, created_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(upload.hash, upload.name, upload.type, upload.bytes.length, upload.width, upload.height, upload.alt, at, by ?? 'unknown', at).run();
  if (!(result.meta?.changes > 0)) return false;
  for (const variant of upload.variants) {
    await db.prepare(`INSERT OR IGNORE INTO media_variants (hash, item, width, height, bytes, content_type) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(variant.hash, upload.hash, variant.width, variant.height, variant.bytes.length, variant.type).run();
  }
  return true;
}

export async function updateAlt(db, hash, alt, now = new Date()) {
  const result = await db.prepare('UPDATE media_items SET alt = ?, updated_at = ? WHERE hash = ?').bind(alt, now.toISOString(), hash).run();
  return result.meta?.changes > 0;
}

/** Removes an item's rows and returns the R2 keys to delete (its own and its variants'). */
export async function deleteMediaRows(db, hash) {
  const item = await getMedia(db, hash);
  if (!item) return null;
  await db.prepare('DELETE FROM media_variants WHERE item = ?').bind(hash).run();
  await db.prepare('DELETE FROM media_items WHERE hash = ?').bind(hash).run();
  return {item, keys: [hash, ...item.variants.map((variant) => variant.hash)]};
}

/** Stores a checked upload in R2 and D1. {created, hash} or throws. */
export async function storeUpload(env, upload, {by, now} = {}) {
  const existing = await getMedia(env.SITE_DB, upload.hash);
  if (existing) return {created: false, hash: upload.hash, item: existing};
  const put = (object) => env.MEDIA.put(object.hash, object.bytes, {httpMetadata: {contentType: object.type, cacheControl: PUBLIC_CACHE}, sha256: object.hash});
  await Promise.all([put(upload), ...upload.variants.map(put)]);
  await insertMedia(env.SITE_DB, upload, {by, now});
  return {created: true, hash: upload.hash};
}

/** Deletes an item from D1, then its objects from R2. The item it removed, or null. */
export async function deleteMedia(env, hash) {
  const removed = await deleteMediaRows(env.SITE_DB, hash);
  if (!removed) return null;
  await env.MEDIA.delete(removed.keys);
  return removed.item;
}

// ---- The public route --------------------------------------------------------------------------

/** What the public route may serve at a key: {type, alt} for an item or a variant, or null. */
export async function lookupPublic(db, key) {
  return db.prepare(`SELECT content_type AS type, alt FROM media_items WHERE hash = ?1
    UNION ALL SELECT v.content_type AS type, i.alt FROM media_variants v JOIN media_items i ON i.hash = v.item WHERE v.hash = ?1
    LIMIT 1`).bind(key).first();
}

const plain = (status, text, extra = {}) => new Response(text, {status, headers: {'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra}});

/**
 * GET or HEAD /media/<hash>: the stored image, cached for a year (its address can't change what it
 * names), or 404 when it isn't stored, has no alt text yet, or the storage isn't set up.
 */
export async function mediaResponse(request, env) {
  const key = parseMediaPath(new URL(request.url).pathname);
  if (!['GET', 'HEAD'].includes(request.method)) return plain(405, 'Method not allowed', {allow: 'GET, HEAD'});
  if (!key || !env.MEDIA || !env.SITE_DB) return plain(404, 'Not found');
  let row;
  try {
    row = await lookupPublic(env.SITE_DB, key);
  } catch {
    return plain(503, 'Media is unavailable just now.', {'retry-after': '60'});
  }
  if (!row || !row.alt || !TYPES[row.type]) return plain(404, 'Not found');
  const etag = `"${key}"`;
  const headers = {
    'content-type': row.type,
    'cache-control': PUBLIC_CACHE,
    etag,
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
    'cross-origin-resource-policy': 'cross-origin'
  };
  const match = request.headers.get('if-none-match');
  if (match && match.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag)) return new Response(null, {status: 304, headers});
  const object = request.method === 'HEAD' ? await env.MEDIA.head(key) : await env.MEDIA.get(key);
  if (!object) return plain(404, 'Not found');
  headers['content-length'] = String(object.size);
  return new Response(request.method === 'HEAD' ? null : object.body, {status: 200, headers});
}
