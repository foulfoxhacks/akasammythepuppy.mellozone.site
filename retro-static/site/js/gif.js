/* A small animated GIF encoder for the tools people use on this site, so nothing needs a library
   or a server.

     var bytes = DenGif.encode({
       width: 88, height: 31,
       frames: [imageData.data, ...],  // RGBA, as canvas getImageData returns it
       delay: 10,                      // hundredths of a second: one number, or one per frame
       loop: 0                         // 0 loops forever
     });

   It returns a Uint8Array. Pixels under 50% alpha become transparent. All frames share one palette:
   past 255 colors they are merged by dropping low bits, which suits pixel art. */
(function (root) {
  function collect(frames, bits) {
    var mask = (0xff << (8 - bits)) & 0xff;
    var seen = new Map();
    for (var f = 0; f < frames.length; f++) {
      var d = frames[f];
      for (var i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        var key = ((d[i] & mask) << 16) | ((d[i + 1] & mask) << 8) | (d[i + 2] & mask);
        if (!seen.has(key)) {
          seen.set(key, seen.size + 1); // index 0 is transparent
          if (seen.size > 255) return null;
        }
      }
    }
    return { seen: seen, mask: mask };
  }

  function palette(frames) {
    for (var bits = 8; bits >= 1; bits--) {
      var found = collect(frames, bits);
      if (found) return found;
    }
    throw new Error('palette');
  }

  function indexed(data, pal) {
    var out = new Uint8Array(data.length / 4), m = pal.mask;
    for (var i = 0, p = 0; i < data.length; i += 4, p++) {
      out[p] = data[i + 3] < 128 ? 0 : pal.seen.get(((data[i] & m) << 16) | ((data[i + 1] & m) << 8) | (data[i + 2] & m));
    }
    return out;
  }

  function lzw(pixels, minCode, out) {
    var clear = 1 << minCode, end = clear + 1;
    var next, width, table;
    var bitBuffer = 0, bitCount = 0, block = [];

    function flush() {
      out.push(block.length);
      for (var i = 0; i < block.length; i++) out.push(block[i]);
      block = [];
    }
    function put(code) {
      bitBuffer |= code << bitCount;
      bitCount += width;
      while (bitCount >= 8) {
        block.push(bitBuffer & 0xff);
        if (block.length === 255) flush();
        bitBuffer >>>= 8;
        bitCount -= 8;
      }
    }
    function reset() {
      table = new Map();
      next = end + 1;
      width = minCode + 1;
    }

    out.push(minCode);
    reset();
    put(clear);
    var prefix = pixels[0];
    for (var i = 1; i < pixels.length; i++) {
      var k = pixels[i], key = prefix * 256 + k;
      if (table.has(key)) {
        prefix = table.get(key);
        continue;
      }
      put(prefix);
      if (next < 4096) {
        // The decoder widens one code later than this table grows, so widen past the boundary.
        if (next === (1 << width) && width < 12) width++;
        table.set(key, next++);
      } else {
        put(clear);
        reset();
      }
      prefix = k;
    }
    put(prefix);
    put(end);
    if (bitCount > 0) block.push(bitBuffer & 0xff);
    if (block.length) flush();
    out.push(0);
  }

  function encode(options) {
    var w = options.width, h = options.height, frames = options.frames;
    var pal = palette(frames);
    var size = pal.seen.size + 1;
    var depth = 1;
    while ((1 << depth) < size) depth++;
    var out = [];
    var text = function (s) { for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); };
    var word = function (n) { out.push(n & 0xff, (n >> 8) & 0xff); };

    text('GIF89a');
    word(w); word(h);
    out.push(0x80 | ((depth - 1) << 4) | (depth - 1), 0, 0);
    var colors = new Uint8Array((1 << depth) * 3);
    pal.seen.forEach(function (index, key) {
      colors[index * 3] = (key >> 16) & 0xff;
      colors[index * 3 + 1] = (key >> 8) & 0xff;
      colors[index * 3 + 2] = key & 0xff;
    });
    for (var c = 0; c < colors.length; c++) out.push(colors[c]);

    if (frames.length > 1) {
      out.push(0x21, 0xff, 11);
      text('NETSCAPE2.0');
      out.push(3, 1);
      word(options.loop === undefined ? 0 : options.loop);
      out.push(0);
    }

    for (var f = 0; f < frames.length; f++) {
      var delay = Array.isArray(options.delay) ? options.delay[f] : options.delay;
      out.push(0x21, 0xf9, 4, (2 << 2) | 1); // restore to background, index 0 transparent
      word(delay === undefined ? 10 : delay);
      out.push(0, 0);
      out.push(0x2c);
      word(0); word(0); word(w); word(h);
      out.push(0);
      lzw(indexed(frames[f], pal), Math.max(2, depth), out);
    }
    out.push(0x3b);
    return Uint8Array.from(out);
  }

  root.DenGif = { encode: encode };
})(typeof window === 'undefined' ? globalThis : window);
