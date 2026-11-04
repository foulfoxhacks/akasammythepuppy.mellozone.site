/* FoxAmp: every note here is synthesised live in the browser, so the site needs
   no audio files at all. To write a new tune, add an entry to TUNES. One bar = 16 steps,
   '.' is a rest and '-' holds the previous note. */
window.Amp = (function () {
  var NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  function hz(n) {
    var m = /^([A-G]#?)(\d)$/.exec(n);
    return 440 * Math.pow(2, (NOTE[m[1]] + (+m[2] + 1) * 12 - 69) / 12);
  }

  var TUNES = [
    {
      name: 'den_theme.mid', bpm: 148, lead: 'square', arp: 'square', leadVol: .13,
      chords: ['D3 F#3 A3', 'A2 C#3 E3', 'B2 D3 F#3', 'G2 B2 D3', 'D3 F#3 A3', 'A2 C#3 E3', 'B2 D3 F#3', 'G2 B2 D3'],
      lead_notes: [
        'F#5 . A5 . D6 . A5 . F#5 . E5 . D5 . E5 .',
        'E5 . A5 . C#6 . A5 . E5 . C#5 . E5 . A5 .',
        'F#5 . B5 . D6 . B5 . A5 . F#5 . D5 . F#5 .',
        'G5 . B5 . D6 . E6 . D6 . B5 . A5 - - -',
        'A5 - - F#5 A5 . D6 - - - C#6 . B5 . A5 .',
        'E6 - - C#6 E6 . A5 - - - B5 . C#6 . A5 .',
        'D6 - - B5 D6 . F#6 . E6 . D6 . C#6 . B5 .',
        'G5 . B5 . D6 . G5 . A5 . C#6 . E6 . A6 .'
      ], drums: 'k.h.s.h.k.k.s.hh'
    },
    {
      name: 'sunset_dock.mid', bpm: 80, lead: 'triangle', arp: 'sine', leadVol: .2,
      chords: ['F3 A3 C4 E4', 'E3 G3 B3 D4', 'D3 F3 A3 C4', 'C3 E3 G3 B3'],
      lead_notes: [
        'A5 - - - G5 - E5 - - - - - . . . .',
        'G5 - - - E5 - D5 - - - - - . . . .',
        'F5 - - - E5 - C5 - - - D5 - - - . .',
        'E5 - - - - - - - . . G4 - A4 - B4 -'
      ], drums: 'k...h...k.h.h...'
    },
    {
      name: 'flower_field.mid', bpm: 166, lead: 'sawtooth', arp: 'square', leadVol: .08,
      chords: ['A2 C3 E3', 'F2 A2 C3', 'C3 E3 G3', 'G2 B2 D3'],
      lead_notes: [
        'A5 . C6 . E6 . C6 . A5 - - . G5 . A5 .',
        'F5 . A5 . C6 . A5 . G5 . F5 . E5 - - .',
        'G5 . C6 . E6 . G6 . E6 . C6 . D6 . E6 .',
        'D6 . B5 . G5 . B5 . D6 - - - . . . .'
      ], drums: 'k.hhs.hhk.hks.hh'
    }
  ];

  var ctx, master, filter, analyser, noiseBuf;
  var playing = false, idx = 0, step = 0, nextT = 0, timer = null, startT = 0, elapsed = 0;
  var volume = 0.35, sfxOn = true;
  var onChange = function () {};

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volume;
    filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 5200;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    filter.connect(master); master.connect(analyser); analyser.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * .4, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  function tone(t, f, dur, type, vol, slide) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + .006);
    g.gain.setValueAtTime(vol, t + dur * .6);
    g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    o.connect(g); g.connect(filter);
    o.start(t); o.stop(t + dur + .02);
  }
  function hiss(t, dur, vol, hp) {
    var s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = hp;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(filter);
    s.start(t); s.stop(t + dur + .02);
  }

  function bar(arr, b) { return arr[b % arr.length]; }
  function playStep(tune, s, t) {
    var sec = 60 / tune.bpm / 4;
    var b = Math.floor(s / 16), i = s % 16;
    var line = bar(tune.lead_notes, b).split(' ');
    var n = line[i];
    if (n !== '.' && n !== '-') {
      var hold = 1;
      while (line[i + hold] === '-') hold++;
      tone(t, hz(n), sec * hold * .95, tune.lead, tune.leadVol);
    }
    var ch = bar(tune.chords, b).split(' ');
    if (i % 2 === 0) tone(t, hz(ch[(i / 2) % ch.length].replace(/\d/, function (d) { return +d + 1; })), sec * 1.6, tune.arp, .045);
    if (i % 4 === 0 || i === 6 || i === 14) tone(t, hz(ch[0]) / (i === 6 ? 1 : 2), sec * 1.8, 'triangle', .22);
    var dr = tune.drums[i];
    if (dr === 'k') tone(t, 130, .1, 'sine', .34, 42);
    else if (dr === 's') { hiss(t, .1, .14, 1400); tone(t, 200, .06, 'triangle', .09, 120); }
    else if (dr === 'h') hiss(t, .03, .05, 7000);
  }

  function pump() {
    var tune = TUNES[idx];
    var sec = 60 / tune.bpm / 4;
    while (nextT < ctx.currentTime + .14) {
      playStep(tune, step, nextT);
      nextT += sec;
      step++;
    }
  }

  function play() {
    if (playing || !ensure()) return;
    playing = true;
    step = 0;
    nextT = ctx.currentTime + .06;
    startT = ctx.currentTime;
    elapsed = 0;
    timer = setInterval(pump, 40);
    onChange();
  }
  function stop() {
    playing = false;
    clearInterval(timer);
    onChange();
  }
  function go(d) {
    idx = (idx + d + TUNES.length) % TUNES.length;
    if (playing) { stop(); play(); } else onChange();
  }

  var sfx = {
    blip: function (t) { tone(t, 880, .05, 'square', .05); },
    boop: function (t) { tone(t, 500, .13, 'sine', .22, 1100); },
    coin: function (t) { tone(t, 988, .07, 'square', .08); tone(t + .07, 1319, .2, 'square', .08); },
    hurt: function (t) { tone(t, 260, .22, 'sawtooth', .1, 70); },
    bark: function (t) {
      [0, .17].forEach(function (o) {
        tone(t + o, 620, .1, 'sawtooth', .2, 170);
        hiss(t + o, .05, .08, 900);
      });
    },
    howl: function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(280, t);
      o.frequency.exponentialRampToValueAtTime(780, t + .7);
      o.frequency.setValueAtTime(780, t + 1.5);
      o.frequency.exponentialRampToValueAtTime(380, t + 2.5);
      l.frequency.value = 5.5; lg.gain.value = 14; l.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(.16, t + .3);
      g.gain.setValueAtTime(.16, t + 1.7);
      g.gain.linearRampToValueAtTime(0, t + 2.5);
      o.connect(g); g.connect(filter);
      o.start(t); l.start(t); o.stop(t + 2.6); l.stop(t + 2.6);
    },
    ufo: function (t) {
      for (var i = 0; i < 5; i++) tone(t + i * .09, 500 + i * 160, .1, 'sine', .09, 900 + i * 160);
    },
    // a short, quiet impression of a 56k handshake
    dial: function (t) {
      [[697, 1336], [770, 1477], [852, 1209], [941, 1336], [770, 1209], [852, 1477]].forEach(function (p, i) {
        tone(t + i * .13, p[0], .1, 'sine', .05);
        tone(t + i * .13, p[1], .1, 'sine', .05);
      });
      var u = t + .95;
      tone(u, 2100, .5, 'sine', .05);
      tone(u + .55, 980, .3, 'sine', .05);
      tone(u + .55, 1180, .3, 'square', .02);
      hiss(u + .9, .9, .05, 1600);
      tone(u + 1, 1800, .7, 'square', .012, 1200);
    }
  };

  return {
    tunes: TUNES,
    play: play,
    stop: stop,
    next: function () { go(1); },
    prev: function () { go(-1); },
    isPlaying: function () { return playing; },
    current: function () { return TUNES[idx]; },
    time: function () { return playing && ctx ? ctx.currentTime - startT : 0; },
    setVolume: function (v) { volume = v; if (master) master.gain.value = v; },
    setSfx: function (on) { sfxOn = on; },
    sfxOn: function () { return sfxOn; },
    sfx: function (name) {
      if (!sfxOn || !sfx[name] || !ensure()) return;
      sfx[name](ctx.currentTime + .01);
    },
    levels: function (out) { if (!analyser) return false; analyser.getByteFrequencyData(out); return true; },
    onChange: function (f) { onChange = f; }
  };
})();
