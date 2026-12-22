// What the marina sounds like, made on the spot with WebAudio: water under the
// docks, wind, halyards tapping, a gull now and then, feet on timber and an
// engine. Quiet on purpose. Nothing is created until the visitor asks for it.

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LEVEL = 0.55;

export function createSound(world, modes) {
  let ac = null, bus = null, n = null, timer = 0, wanted = false, playing = false, sleep = 0;
  let steps = 0, touches = 0, next = { lap: 0, tap: 0, gull: 0 }, breeze = 0.5;

  /** Looping noise with the ends blended, so there is no click where it joins. */
  function noise(seconds, brown) {
    const len = Math.floor(ac.sampleRate * seconds), fade = Math.floor(ac.sampleRate * 0.4), b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0), raw = new Float32Array(len + fade);
    let p = [0, 0, 0], y = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { y = (y + 0.02 * w) / 1.02; raw[i] = y * 3.2; } else { p[0] = 0.997 * p[0] + 0.0296 * w; p[1] = 0.985 * p[1] + 0.0325 * w; p[2] = 0.95 * p[2] + 0.048 * w; raw[i] = (p[0] + p[1] + p[2] + 0.05 * w) * 1.6; }
    }
    for (let i = 0; i < len; i++) { const k = i < fade ? i / fade : 1; d[i] = raw[i] * Math.sqrt(k) + (i < fade ? raw[len + i] * Math.sqrt(1 - k) : 0); }
    return b;
  }
  const filter = (type, f, q = 0.7) => { const x = ac.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
  const gain = (v = 0) => { const g = ac.createGain(); g.gain.value = v; return g; };
  const chain = (...a) => { a.reduce((p, q) => { p.connect(q); return q; }); return a[a.length - 1]; };
  const loop = (buffer) => { const s = ac.createBufferSource(); s.buffer = buffer; s.loop = true; s.start(0, Math.random() * buffer.duration); return s; };
  const ease = (param, v, t = 0.5) => param.setTargetAtTime(v, ac.currentTime, t);

  function build() {
    ac = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
    const soft = noise(7, false), deep = noise(9, true);
    bus = gain(0); const press = ac.createDynamicsCompressor(); press.threshold.value = -20; press.ratio.value = 3;
    chain(bus, press, ac.destination);
    // a hint of distance for things far off
    const far = gain(1), echo = ac.createDelay(1), back = gain(0.24), dull = filter('lowpass', 2400); echo.delayTime.value = 0.23;
    far.connect(bus); chain(far, echo, dull, back, echo); chain(dull, gain(0.3), bus);
    n = { soft, deep, far, water: gain(), sea: gain(), wind: gain(), rig: gain(), engine: gain(), wash: gain() };
    // water against floats and hulls: a bed that swells unevenly
    const bed = gain(0.7); for (const [f, a] of [[0.13, 0.2], [0.31, 0.14]]) { const o = ac.createOscillator(); o.frequency.value = f; chain(o, gain(a), bed.gain); o.start(); }
    chain(loop(soft), filter('highpass', 130), filter('lowpass', 620), bed, n.water, bus);
    const swell = gain(0.6); { const o = ac.createOscillator(); o.frequency.value = 0.11; chain(o, gain(0.38), swell.gain); o.start(); }
    chain(loop(deep), filter('lowpass', 460), swell, n.sea, bus);
    n.windTone = filter('bandpass', 380, 0.55); chain(loop(soft), n.windTone, n.wind, bus);
    n.rigTone = filter('bandpass', 1250, 9); chain(loop(soft), n.rigTone, n.rig, bus);
    // diesel: two low notes a touch apart, and the water it throws
    n.low = ac.createOscillator(); n.low.type = 'sawtooth'; n.high = ac.createOscillator(); n.high.type = 'triangle'; n.muffle = filter('lowpass', 170, 0.9);
    const throb = gain(0.72); n.beat = ac.createOscillator(); chain(n.beat, gain(0.25), throb.gain);
    n.low.connect(n.muffle); n.high.connect(n.muffle); chain(n.muffle, throb, n.engine, bus);
    [n.low, n.high, n.beat].forEach((o) => o.start());
    chain(loop(soft), filter('bandpass', 820, 0.5), n.wash, bus);
  }

  /** A short burst of filtered noise: the raw material for laps, steps and knocks. */
  function puff({ at = 0, type = 'bandpass', from, to = from, q = 1, long, loud, pan = 0, rise = 0.006, out = bus }) {
    const t = ac.currentTime + at, s = ac.createBufferSource(), f = filter(type, from, q), g = gain(0), p = ac.createStereoPanner?.() || gain(1);
    s.buffer = n.soft; if (p.pan) p.pan.value = pan;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + long);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    chain(s, f, g, p, out); s.start(t, Math.random() * 5, long + 0.05); s.stop(t + long + 0.06);
  }
  function note({ at = 0, type = 'sine', path, long, loud, pan = 0, rise = 0.003, out = bus }) {
    const t = ac.currentTime + at, o = ac.createOscillator(), g = gain(0), p = ac.createStereoPanner?.() || gain(1);
    o.type = type; if (p.pan) p.pan.value = pan;
    path.forEach(([k, f], i) => (i ? o.frequency.exponentialRampToValueAtTime(f, t + k * long) : o.frequency.setValueAtTime(f, t)));
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    chain(o, g, p, out); o.start(t); o.stop(t + long + 0.02);
  }

  const lap = (k) => { const pan = rand(-0.8, 0.8), f = rand(380, 760); puff({ from: f, to: f * 0.45, q: 1.6, long: rand(0.16, 0.42), loud: 0.16 * k, pan, rise: 0.03 }); if (Math.random() < 0.55) puff({ at: rand(0.12, 0.3), from: f * 1.35, to: f * 0.6, q: 2, long: 0.16, loud: 0.09 * k, pan, rise: 0.02 }); };
  function halyard(k) { // slack rope on an aluminium mast
    const pan = rand(-0.9, 0.9), f = rand(0.86, 1.18), gap = rand(0.17, 0.42), many = 1 + Math.floor(rand(1, 5));
    for (let i = 0; i < many; i++) { const at = i * gap * rand(0.86, 1.12), l = k * rand(0.5, 1); for (const [hz, a, d] of [[1870, 1, 0.16], [3120, 0.55, 0.1], [4710, 0.28, 0.06]]) note({ at, path: [[0, hz * f]], long: d, loud: 0.011 * a * l, pan, out: n.far }); }
  }
  function gull() {
    const pan = rand(-0.9, 0.9), f = rand(0.88, 1.12), many = Math.floor(rand(2, 6)), loud = rand(0.006, 0.013);
    let at = 0;
    for (let i = 0; i < many; i++) { const long = rand(0.24, 0.4) * (i ? 1 : 1.5), l = loud * (1 - i * 0.1); note({ at, type: 'sawtooth', path: [[0, 820 * f], [0.25, 1420 * f], [0.55, 1310 * f], [1, 860 * f]], long, loud: l * 0.5, pan, rise: 0.04, out: n.far }); note({ at, path: [[0, 1640 * f], [0.25, 2840 * f], [1, 1700 * f]], long, loud: l * 0.45, pan, rise: 0.05, out: n.far }); at += long + rand(0.05, 0.14); }
  }
  function step(floor) {
    const side = steps % 2 ? 0.12 : -0.12, v = rand(0.8, 1.1);
    if (floor === 'quay') { puff({ from: 1900, to: 900, q: 0.9, long: 0.05, loud: 0.05 * v, pan: side }); note({ path: [[0, 120], [1, 70]], long: 0.06, loud: 0.05 * v, pan: side }); return; }
    const metal = floor === 'gangway';
    note({ path: [[0, metal ? 190 : 128], [1, metal ? 120 : 66]], long: metal ? 0.13 : 0.1, loud: 0.17 * v, pan: side }); // the hollow under the boards
    puff({ from: metal ? 1100 : 620, to: metal ? 700 : 260, q: metal ? 4 : 1.8, long: 0.07, loud: 0.085 * v, pan: side });
    if (Math.random() < 0.06) note({ at: 0.05, type: 'triangle', path: [[0, 310], [0.6, 385], [1, 340]], long: 0.26, loud: 0.006, pan: side, rise: 0.05 });
  }
  const thud = () => { note({ path: [[0, 96], [1, 42]], long: 0.34, loud: 0.3 }); puff({ from: 420, to: 130, q: 0.8, long: 0.22, loud: 0.2 }); puff({ at: 0.06, from: 900, to: 380, q: 3, long: 0.3, loud: 0.03, rise: 0.05 }); };

  function tick() {
    if (!playing || ac.state !== 'running') return;
    const { live, camera } = world, t = ac.currentTime, c = camera.position, mode = modes.mode;
    const high = clamp((c.y - 12) / 260, 0, 1), close = 1 - high, storm = live.storm, open = world.shelter.at(c.x, c.z), day = 1 - live.night;
    const inland = clamp((-c.z - 30) / 160, 0, 1); // quieter water away from the edge
    breeze = clamp(breeze + rand(-0.09, 0.09), 0.15, 1);
    ease(n.water.gain, (0.13 + 0.07 * storm) * (0.3 + 0.7 * close) * (1 - 0.75 * inland), 0.8);
    ease(n.sea.gain, (0.05 + 0.5 * storm) * (0.18 + 0.82 * open), 1.1);
    ease(n.wind.gain, (0.07 + 0.05 * high + 0.3 * storm) * (0.45 + 0.75 * breeze), 0.9);
    ease(n.windTone.frequency, 260 + 260 * breeze + 380 * storm, 1.2);
    ease(n.rig.gain, storm * 0.09 * breeze * close, 0.8); ease(n.rigTone.frequency, 900 + 700 * breeze, 0.9);

    const k = close * (1 - inland);
    if (t > next.lap) { next.lap = t + rand(0.35, 1.7) / (1 + 1.6 * storm); if (k > 0.1) lap(k * (0.6 + 0.7 * storm)); }
    if (t > next.tap) { next.tap = t + rand(2.2, 8) / (1 + 5 * storm); halyard((0.35 + 0.65 * close) * (0.7 + 0.9 * storm)); }
    if (t > next.gull) { if (next.gull && day > 0.4 && storm < 0.7) gull(); next.gull = t + rand(16, 48); }

    const foot = modes.walk?.steps || 0;
    if (mode === 'walk' && foot !== steps) { steps = foot; step(modes.walk.floor); } else steps = foot;
    const h = mode === 'helm' && modes.enabled !== false ? modes.helm : null, on = h && !h.berthed;
    const lever = on ? Math.abs(h.throttle) : 0, sp = on ? h.speed() : 0, size = h ? 40 / h.length : 1;
    ease(n.engine.gain, on ? 0.034 + 0.05 * lever : 0, on ? 0.25 : 0.7);
    const f = (31 + 44 * lever) * Math.sqrt(size); ease(n.low.frequency, f, 0.35); ease(n.high.frequency, f * 2.01, 0.35); ease(n.beat.frequency, f / 4, 0.35); ease(n.muffle.frequency, 150 + 260 * lever, 0.3);
    ease(n.wash.gain, on ? clamp(sp / 10, 0, 1) * 0.085 : 0, 0.5);
    const hits = h?.run?.touches || 0; if (hits > touches) thud(); touches = hits;
  }
  const hide = () => { if (!ac || !playing) return; if (document.hidden) ac.suspend(); else ac.resume(); };

  return {
    get playing() { return playing; },
    get context() { return ac; },
    /** Call from a click or a key press. Resolves true once it is running. */
    async on() {
      clearTimeout(sleep); wanted = true;
      if (!ac) build();
      await ac.resume(); // waits for as long as the browser refuses
      if (!wanted) return false;
      playing = true; steps = modes.walk?.steps || 0;
      bus.gain.cancelScheduledValues(ac.currentTime); bus.gain.setTargetAtTime(LEVEL, ac.currentTime, 0.7);
      clearInterval(timer); timer = setInterval(tick, 60);
      document.addEventListener('visibilitychange', hide);
      return ac.state === 'running';
    },
    async off() {
      wanted = playing = false; clearInterval(timer); document.removeEventListener('visibilitychange', hide);
      if (!ac) return;
      bus.gain.cancelScheduledValues(ac.currentTime); bus.gain.setTargetAtTime(0, ac.currentTime, 0.12);
      clearTimeout(sleep); sleep = setTimeout(() => { if (!playing) ac.suspend(); }, 700);
    },
    /** Stop for good and let go of the audio device. */
    dispose() { wanted = playing = false; clearInterval(timer); clearTimeout(sleep); document.removeEventListener('visibilitychange', hide); ac?.close(); ac = null; },
  };
}
