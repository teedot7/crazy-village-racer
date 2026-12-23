// Crazy Village Racer audio: everything synthesised with WebAudio.
const KEY = 'village-racer.muted';
const clamp = (v, lo = 0, hi = 1) => (v > lo ? (v < hi ? v : hi) : lo); // NaN -> lo
const IDLE_MS = 300;
const STEP = 60 / 130 / 4; // sixteenth note at 130bpm
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// D, A, Bm, G
const CHORDS = [[50, 62, 66, 69], [45, 61, 64, 69], [47, 62, 66, 71], [43, 62, 67, 71]];
const ARP = [1, 0, 2, 0, 3, 0, 2, 1, 0, 2, 0, 3, 0, 2, 1, 0];

export function createAudio() {
  let ctx = null, master = null, sfx = null, musicBus = null, noiseBuf = null;
  let engine = null, squeal, road, grass, wind, rain, whoosh, rivalVoices = [];
  let muted = false, musicOn = false, musicTimer = null, watchTimer = null;
  let step = 0, nextTime = 0, lastUpdate = -1e9;
  try { muted = localStorage.getItem(KEY) === '1'; } catch { /* no storage */ }

  const now = () => (globalThis.performance ? performance.now() : Date.now());
  const set = (param, v, tc = 0.05) => param.setTargetAtTime(v, ctx.currentTime, tc);

  function gain(v, dest) {
    const g = ctx.createGain();
    g.gain.value = v;
    if (dest) g.connect(dest);
    return g;
  }
  function filter(type, f, q, dest) {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    if (dest) n.connect(dest);
    return n;
  }
  function osc(type, f, dest, detune = 0) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(dest);
    o.start();
    return o;
  }
  function noise(dest, rate = 1) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(dest);
    s.start(0, Math.random());
    return s;
  }
  // continuous filtered-noise layer, silent until driven
  function layer(type, f, q, rate) {
    const g = gain(0, sfx);
    const flt = filter(type, f, q, g);
    noise(flt, rate);
    return { g: g.gain, f: flt.frequency };
  }

  function makeEngine() {
    const out = gain(0, sfx);
    const lp = filter('lowpass', 400, 1.2, out);
    const a = gain(0.3, lp), b = gain(0.2, lp), s = gain(0.45, lp), n = gain(0.05, lp);
    const o1 = osc('sawtooth', 50, a, -8);
    const o2 = osc('square', 50, b, 9);
    const sub = osc('sine', 25, s);
    noise(n, 0.5);
    return { out: out.gain, lp: lp.frequency, f1: o1.frequency, f2: o2.frequency, fs: sub.frequency, n: n.gain };
  }
  function makeRival(i) {
    const out = gain(0, sfx);
    const lp = filter('lowpass', 700, 0.8, out);
    const o = osc('sawtooth', 60, lp, (i - 1.5) * 11);
    const o2 = osc('square', 30, lp, 5);
    return { out: out.gain, lp: lp.frequency, f: o.frequency, f2: o2.frequency };
  }

  function build() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 12;
    comp.ratio.value = 5;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    comp.connect(ctx.destination);
    master = gain(muted ? 0 : 0.7, comp);
    sfx = gain(1, master);
    musicBus = gain(0.16, master);

    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    engine = makeEngine();
    squeal = layer('bandpass', 1500, 9, 1);
    road = layer('lowpass', 180, 0.7, 0.6);
    grass = layer('bandpass', 2600, 0.8, 0.8);
    wind = layer('bandpass', 500, 0.5, 0.9);
    rain = layer('highpass', 3000, 0.4, 1.1);
    whoosh = layer('bandpass', 800, 1.6, 1);
    rivalVoices = [0, 1, 2, 3].map(makeRival);
  }

  // fade driving sounds when the game stops calling update (menus, pause)
  function hush() {
    set(engine.out, 0, 0.12);
    for (const l of [squeal, road, grass, wind, rain, whoosh]) set(l.g, 0, 0.12);
    for (const r of rivalVoices) set(r.out, 0, 0.12);
  }
  function watch() {
    if (lastUpdate > 0 && now() - lastUpdate > IDLE_MS) { lastUpdate = -1e9; hush(); }
  }

  function env(t, peak, attack, dur, dest) {
    const g = gain(0, dest);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    return g;
  }
  function tone(t, type, f, peak, dur, { to, attack = 0.005, dest = sfx } = {}) {
    const o = osc(type, f, env(t, peak, attack, dur, dest));
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    o.stop(t + dur + 0.02);
  }
  function burst(t, type, f, peak, dur, { to, attack = 0.003, q = 1, dest = sfx } = {}) {
    const flt = filter(type, f, q, env(t, peak, attack, dur, dest));
    flt.frequency.setValueAtTime(f, t);
    if (to) flt.frequency.exponentialRampToValueAtTime(to, t + dur);
    noise(flt).stop(t + dur + 0.02);
  }

  const SHOTS = {
    count: (t) => tone(t, 'square', 440, 0.18, 0.22),
    go: (t) => { tone(t, 'square', 880, 0.18, 0.6); tone(t, 'triangle', 1320, 0.14, 0.6); },
    lap: (t) => [76, 81].forEach((m, i) => tone(t + i * 0.11, 'triangle', hz(m), 0.25, 0.35)),
    finish: (t) => [62, 66, 69, 74, 69, 74].forEach((m, i) =>
      tone(t + i * 0.13, 'square', hz(m), 0.13, i === 5 ? 0.9 : 0.2)),
    hit: (t) => {
      burst(t, 'lowpass', 1400, 0.55, 0.25, { to: 150 });
      tone(t, 'sine', 130, 0.45, 0.22, { to: 40 });
    },
    tick: (t) => tone(t, 'square', 1900, 0.025, 0.02, { attack: 0.002 }),
    tock: (t) => tone(t, 'square', 1300, 0.025, 0.02, { attack: 0.002 }),
    horn: (t) => { for (const f of [392, 494]) tone(t, 'sawtooth', f, 0.13, 0.55, { attack: 0.03 }); },
    click: (t) => tone(t, 'triangle', 1200, 0.15, 0.05, { to: 700 }),
    boost: (t) => {
      burst(t, 'bandpass', 300, 0.45, 0.7, { to: 3200, attack: 0.08, q: 2 });
      tone(t, 'sawtooth', 110, 0.1, 0.5, { to: 440, attack: 0.05 });
    },
    reset: (t) => tone(t, 'sine', 700, 0.22, 0.3, { to: 220 }),
  };

  function playStep(i, t) {
    const chord = CHORDS[(i >> 4) % CHORDS.length];
    const s = i % 16;
    if (s % 4 === 0) tone(t, 'sine', 120, 0.7, 0.16, { to: 45, dest: musicBus });
    if (s === 4 || s === 12) burst(t, 'bandpass', 1800, 0.35, 0.13, { dest: musicBus });
    if (s % 2 === 0) burst(t, 'highpass', 7000, s % 4 === 2 ? 0.2 : 0.09, 0.05, { dest: musicBus });
    if (s % 2 === 0) {
      tone(t, 'triangle', hz(chord[0] - 12 + (s % 8 === 6 ? 12 : 0)), 0.5, STEP * 1.7, { dest: musicBus });
    }
    // pluck line rests every other bar's second half so it breathes
    if (s % 2 === 0 && !(s >= 8 && (i >> 4) % 2 === 1)) {
      const note = chord[ARP[s]] ?? chord[1];
      tone(t, 'square', hz(note + ((i >> 6) % 2 ? 12 : 0)), 0.1, STEP * 1.6, { dest: musicBus });
    }
  }
  function schedule() {
    if (!ctx || !musicOn) return;
    if (ctx.state !== 'running' || muted) { nextTime = 0; return; }
    const t = ctx.currentTime;
    if (nextTime < t) nextTime = t + 0.05;
    while (nextTime < t + 0.2) {
      playStep(step, nextTime);
      step = (step + 1) % 256;
      nextTime += STEP;
    }
  }
  function syncMusic() {
    if (!ctx) return;
    if (musicOn && !musicTimer) {
      set(musicBus.gain, 0.16, 0.05);
      step = 0;
      nextTime = 0;
      musicTimer = setInterval(schedule, 50);
      schedule();
    } else if (!musicOn && musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
      set(musicBus.gain, 0, 0.05);
    }
  }

  return {
    resume() {
      try {
        if (!ctx) {
          build();
          if (!ctx) return;
          watchTimer = setInterval(watch, 100);
        }
        if (ctx.state === 'suspended') ctx.resume()?.catch?.(() => {});
        syncMusic();
      } catch { ctx = null; } // audio is optional
    },

    update({ rpm = 0, throttle = 0, speed = 0, slip = 0, surface = 'road', boosting = false, wet = 0 } = {}, dt) {
      if (!ctx) return;
      lastUpdate = now();
      const r = clamp(rpm), th = clamp(throttle), sp = Math.abs(speed) || 0;
      const v = clamp(sp / 45), moving = clamp(sp / 6), onGrass = surface === 'grass';
      const f = 42 + r * 165;
      set(engine.f1, f, 0.04);
      set(engine.f2, f * 1.005, 0.04);
      set(engine.fs, f * 0.5, 0.04);
      set(engine.lp, 260 + th * 1700 + r * 900, 0.06);
      set(engine.out, 0.14 + th * 0.11 + r * 0.05, 0.06);
      set(engine.n, 0.03 + th * 0.12);

      const sq = onGrass ? 0 : clamp((slip - 0.25) / 0.6) * moving;
      set(squeal.g, sq * 0.22 * (1 - clamp(wet) * 0.6), 0.05);
      set(squeal.f, 1200 + clamp(slip) * 500 + v * 300, 0.08);
      set(road.g, onGrass ? v * 0.12 : v * 0.3, 0.1);
      set(road.f, 120 + v * 300, 0.1);
      set(grass.g, onGrass ? moving * (0.08 + v * 0.14) : 0, 0.08);
      set(wind.g, v * v * 0.2, 0.15);
      set(wind.f, 300 + v * 900, 0.15);
      set(rain.g, clamp(wet) * (0.05 + v * 0.07), 0.3);
      set(whoosh.g, boosting ? 0.2 : 0, boosting ? 0.06 : 0.2);
      set(whoosh.f, boosting ? 1800 : 600, 0.3);
    },

    rivals(list) {
      if (!ctx) return;
      const near = (list || []).slice().sort((a, b) => a.dist - b.dist);
      for (let i = 0; i < rivalVoices.length; i++) {
        const voice = rivalVoices[i], c = near[i];
        const d = c ? Math.max(0, c.dist) : Infinity;
        if (!(d < 90)) { set(voice.out, 0, 0.1); continue; }
        const r = clamp(c.rpm), f = 45 + r * 160, fall = 1 - d / 90;
        set(voice.out, 0.09 * fall * fall / (1 + d / 25), 0.1);
        set(voice.f, f, 0.06);
        set(voice.f2, f * 0.5, 0.06);
        set(voice.lp, 300 + 1500 * fall, 0.1);
      }
    },

    play(name) {
      if (!ctx || muted || !Object.hasOwn(SHOTS, name)) return;
      SHOTS[name](ctx.currentTime + 0.005);
    },

    setMuted(b) {
      muted = !!b;
      try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* no storage */ }
      if (ctx) set(master.gain, muted ? 0 : 0.7, 0.03);
    },
    get muted() { return muted; },

    music(on) {
      musicOn = !!on;
      syncMusic();
    },
  };
}
