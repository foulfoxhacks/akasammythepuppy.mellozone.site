// Small images built byte by byte for the media library's tests (worker/src/media.js): only the
// headers the checks read, with optional EXIF, GPS and XMP blocks, so a test can say exactly what a
// file holds. They don't decode as pictures; nothing on the server decodes them either.

const bytes = (...parts) => {
  const flat = parts.flatMap((part) => (typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : Array.from(part)));
  return new Uint8Array(flat);
};
const be16 = (n) => [(n >> 8) & 255, n & 255];
const be32 = (n) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const le16 = (n) => [n & 255, (n >> 8) & 255];
const le24 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
const le32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];

// A tiny TIFF header with one IFD entry: the GPS pointer (0x8825) when `gps`, else the make (0x010f).
const tiff = (gps) => [0x4d, 0x4d, 0x00, 0x2a, ...be32(8), ...be16(1), ...(gps ? [0x88, 0x25] : [0x01, 0x0f]), ...be16(4), ...be32(1), ...be32(0), ...be32(0)];

/** A baseline JPEG header (JFIF, then optional APP1 blocks, a frame header and the scan). */
export function jpeg(width, height, {exif = false, gps = false, xmp = false, seed = 0} = {}) {
  const segments = [[0xff, 0xe0, ...be16(16), ...bytes('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]];
  if (exif || gps) { const body = [...bytes('Exif\0\0'), ...tiff(gps)]; segments.push([0xff, 0xe1, ...be16(body.length + 2), ...body]); }
  if (xmp) { const body = [...bytes('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>')]; segments.push([0xff, 0xe1, ...be16(body.length + 2), ...body]); }
  segments.push([0xff, 0xc0, ...be16(17), 8, ...be16(height), ...be16(width), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  segments.push([0xff, 0xda, ...be16(12), 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0, seed & 255, 0xff, 0xd9]);
  return bytes([0xff, 0xd8], ...segments);
}

const chunk = (type, body) => [...be32(body.length), ...bytes(type), ...body, 0, 0, 0, 0];

/** A PNG: signature, IHDR, optional eXIf and XMP chunks, an IDAT and IEND. */
export function png(width, height, {exif = false, gps = false, xmp = false, seed = 0} = {}) {
  return bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    chunk('IHDR', [...be32(width), ...be32(height), 8, 6, 0, 0, 0]),
    exif || gps ? chunk('eXIf', tiff(gps)) : [],
    xmp ? chunk('iTXt', [...bytes('XML:com.adobe.xmp\0'), 0, 0, 0, 0, ...bytes('<x:xmpmeta/>')]) : [],
    chunk('IDAT', [0x78, 0x9c, seed & 255]),
    chunk('IEND', []));
}

const riff = (chunks) => {
  const body = chunks.flatMap(([type, data]) => [...bytes(type), ...le32(data.length), ...data, ...(data.length % 2 ? [0] : [])]);
  return bytes('RIFF', le32(body.length + 4), 'WEBP', body);
};

/** A lossless WebP (VP8L), or an extended one (VP8X) when it carries EXIF or XMP. */
export function webp(width, height, {exif = false, gps = false, xmp = false, seed = 0} = {}) {
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  const vp8l = ['VP8L', [0x2f, ...le32(bits), seed & 255]];
  if (!exif && !gps && !xmp) return riff([vp8l]);
  const flags = (exif || gps ? 0x08 : 0) | (xmp ? 0x04 : 0);
  return riff([['VP8X', [flags, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)]], vp8l,
    ...(exif || gps ? [['EXIF', tiff(gps)]] : []), ...(xmp ? [['XMP ', [...bytes('<x:xmpmeta/>')]]] : [])]);
}

export function gif(width, height, {xmp = false} = {}) {
  return bytes('GIF89a', le16(width), le16(height), [0, 0, 0],
    xmp ? [0x21, 0xff, 0x0b, ...bytes('XMP DataXMP'), 0x00] : [], [0x3b]);
}

const box = (type, body) => [...be32(body.length + 8), ...bytes(type), ...body];

/** An AVIF: ftyp, then a meta box with the image's size (ispe), and an Exif item when asked. */
export function avif(width, height, {exif = false} = {}) {
  const ispe = box('ispe', [0, 0, 0, 0, ...be32(width), ...be32(height)]);
  const iinf = box('iinf', [0, 0, 0, 0, ...be16(exif ? 2 : 1), ...box('infe', [2, 0, 0, 0, 0, 1, 0, 0, ...bytes('av01'), 0]),
    ...(exif ? box('infe', [2, 0, 0, 0, 0, 2, 0, 0, ...bytes('Exif'), 0]) : [])]);
  const meta = box('meta', [0, 0, 0, 0, ...iinf, ...box('iprp', box('ipco', ispe))]);
  return bytes(box('ftyp', [...bytes('avif'), 0, 0, 0, 0, ...bytes('mif1miaf')]), meta, box('mdat', [1, 2, 3]));
}

export const svg = () => bytes('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
