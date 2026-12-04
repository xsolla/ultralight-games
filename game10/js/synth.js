// ============================================================================
// synth.js — every sound of the cave, made with the Web Audio API, not from files. (The buttons' two
// sounds are files: sfx.js.)
//
// This departs from the sibling games, which use plain <audio> only, and it has to: a tone whose pitch
// follows the finger cannot be played from files. The siblings avoid Web Audio because decoding fetched
// files is blocked on file://; nothing is fetched or decoded here, so the page still works from file://.
//
// Signal path:
//   crystal notes, theremin --> dry ----------------------------------> master --> compressor --> out
//                           \-> send --> short delay --> cave echo --/
//   - A crystal note (Synth.ring) is struck glass that goes on singing: a few partials at the uneven
//     multiples of a wine glass, the higher ones dying sooner, and under them the pure note swelling in,
//     sung by two voices a few cents apart so that it beats slowly. Its nodes live for one note.
//   - The theremin (Synth.sing) is one oscillator that runs all the time; pressing the strip opens its
//     gain and moves its pitch. A waver comes in once a note is held.
//   - The cave echo is a convolution with a generated burst of noise that fades and grows duller.
//
// The browser gives no sound before the player's first press, so the audio context is made on that
// press. It sounds while the sound button is not "off" (chrome.js) and the page is visible. There is no
// music, so for now the button's "music off" state sounds the same as "on".
//
// Played with the voice (mic.js), the microphone is read through this same context, and the theremin is
// silent: the player's own voice is the instrument.
//
//   Synth.init()                   first-press and page-visibility listeners
//   Synth.sync()                   start or stop according to the state (the sound button calls it)
//   Synth.ring(midi, hold, level, delay)   a crystal sounds the note for `hold` seconds, then rings out
//   Synth.droop(midis, D)          a mistake, or the end of the run: these notes sag and die
//   Synth.shatter(midi)            a crystal flies apart
//   Synth.boom(K)                  a light strikes the wall (CUES.HIT), the wall bursts (CUES.WALL)
//   Synth.pop()                    the bonus bubble bursts
//   Synth.whoosh(time)           the flight through the passage
//   Synth.sing(on, midi)           the theremin: call every frame with the strip's state
// ============================================================================

const Synth = {
  ctx: null, master: null, dry: null, send: null, noise: null,
  th: null,          // the theremin: { osc, gain, depth, on, midi }

  init() {
    // Which event counts as the player's permission differs by device (a touch only when it lifts), so
    // listen to them all: making and resuming the context again is harmless.
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) addEventListener(ev, Synth.unlock, true);
    document.addEventListener('visibilitychange', Synth.sync);
  },

  unlock() {
    if (!Synth.ctx) Synth.build();
    Synth.sync();
  },

  build() {
    const AC = window.AudioContext || window.webkitAudioContext, S = CONFIG.SYNTH;
    if (!AC) return;
    let ctx;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
    // iPhone: without this, sound made by Web Audio obeys the ring/silent switch
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older Safari: it stays as it is */ }
    Synth.ctx = ctx;

    const master = Synth.master = ctx.createGain(), comp = ctx.createDynamicsCompressor();
    master.gain.value = 0;
    // several ringing notes and the echo add up: the compressor keeps the sum from clipping
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.25;
    master.connect(comp); comp.connect(ctx.destination);

    const pre = ctx.createDelay(0.2), echo = ctx.createConvolver(), wet = ctx.createGain();
    pre.delayTime.value = S.REVERB.PRE; echo.buffer = Synth.impulse(ctx); wet.gain.value = S.REVERB.WET;
    Synth.dry = ctx.createGain(); Synth.send = ctx.createGain();
    Synth.dry.connect(master);
    Synth.send.connect(pre); pre.connect(echo); echo.connect(wet); wet.connect(master);

    // two seconds of noise, the raw stuff of every hiss, rumble and rush of air
    const noise = Synth.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = noise.getChannelData(0), rnd = Util.rng(0xa1e);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;

    Synth.buildTheremin();
  },

  // What the cave answers to a clap: noise that fades and loses its high sounds as it goes, after a few
  // distinct early echoes. Different in each ear, which is what makes it wide.
  impulse(ctx) {
    const R = CONFIG.SYNTH.REVERB, rate = ctx.sampleRate, n = Math.floor(rate * R.LENGTH), buf = ctx.createBuffer(2, n, rate), rnd = Util.rng(0x5eed);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / rate;
        low += Util.lerp(R.BRIGHT[0], R.BRIGHT[1], Math.sqrt(t / R.LENGTH)) * (rnd() * 2 - 1 - low);       // a low-pass that closes with time
        d[i] = low * Math.exp(-t / R.DECAY) * Math.min(1, t / 0.004);
      }
      for (const [ms, level] of R.EARLY) {
        const i = Math.floor((ms + ch * 2.5) / 1000 * rate);
        if (i < n) d[i] += level * (rnd() < 0.5 ? -1 : 1);
      }
    }
    return buf;
  },

  buildTheremin() {
    const ctx = Synth.ctx, T = CONFIG.THEREMIN;
    const osc = ctx.createOscillator(), soft = ctx.createBiquadFilter(), gain = ctx.createGain(), send = ctx.createGain();
    const waver = ctx.createOscillator(), depth = ctx.createGain();
    const real = new Float32Array(T.HARMONICS.length + 1), imag = new Float32Array(T.HARMONICS.length + 1);
    T.HARMONICS.forEach((level, i) => { imag[i + 1] = level; });
    osc.setPeriodicWave(ctx.createPeriodicWave(real, imag));
    soft.type = 'lowpass'; soft.frequency.value = T.LOWPASS; soft.Q.value = 0.5;
    gain.gain.value = 0; send.gain.value = T.REVERB;
    waver.frequency.value = T.VIBRATO_RATE; depth.gain.value = 0;
    waver.connect(depth); depth.connect(osc.detune);                 // the waver moves the pitch, in cents
    osc.connect(soft); soft.connect(gain); gain.connect(Synth.dry); gain.connect(send); send.connect(Synth.send);
    osc.start(); waver.start();
    Synth.th = { osc, gain, depth, on: false, midi: 0 };
  },

  audible: () => !!Synth.ctx && Chrome.sound !== 'off' && !document.hidden,

  sync() {
    const ctx = Synth.ctx;
    if (!ctx) return;
    // the microphone is read through this context (mic.js), so the clock runs while that is listened to, heard or not
    const on = Synth.audible(), run = on || (Mic.live && !document.hidden);
    Synth.master.gain.setTargetAtTime(on ? CONFIG.SYNTH.VOLUME : 0, ctx.currentTime, 0.02);
    // a hidden page stops the audio clock as well; it starts again with the page, or with the next press
    const p = run ? (ctx.state !== 'running' ? ctx.resume() : null) : (document.hidden && ctx.state === 'running' ? ctx.suspend() : null);
    if (p && p.catch) p.catch(() => {});
  },

  // delay: seconds from now to its strike
  ring(midi, hold, level = 1, delay = 0) {
    const ctx = Synth.ctx, V = CONFIG.VOICE;
    if (!Synth.audible() || ctx.state !== 'running') return;         // a note scheduled on a stopped clock would sound late
    const t0 = ctx.currentTime + 0.01 + delay, f = Melody.hz(midi), out = ctx.createGain(), send = ctx.createGain();
    out.gain.value = V.VOLUME * level; send.gain.value = V.REVERB;
    out.connect(Synth.dry); out.connect(send); send.connect(Synth.send);

    let last = null, lastEnd = 0;
    const voice = (freq, cents, shape, end) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = freq; o.detune.value = cents;
      g.gain.setValueAtTime(0, t0);
      shape(g.gain);
      o.connect(g); g.connect(out);
      o.start(t0); o.stop(end);
      if (end > lastEnd) { lastEnd = end; last = o; }
    };
    // the strike
    for (const [ratio, loud, decay] of V.PARTIALS) {
      voice(f * ratio, 0, gain => { gain.linearRampToValueAtTime(loud, t0 + V.STRIKE); gain.setTargetAtTime(0, t0 + V.STRIKE, decay); }, t0 + V.STRIKE + decay * 7);
    }
    // the song
    for (const cents of [-V.DETUNE, V.DETUNE]) {
      voice(f, cents, gain => { gain.linearRampToValueAtTime(V.SING, t0 + V.SWELL); gain.setValueAtTime(V.SING, t0 + hold); gain.setTargetAtTime(0, t0 + hold, V.RELEASE); },
        t0 + Math.max(hold, V.SWELL) + V.RELEASE * 7);
    }
    last.onended = () => { out.disconnect(); send.disconnect(); };
  },

  // ---- sounds that are not notes --------------------------------------------------------------------

  // A gain feeding both the dry path and the cave's echo; whatever is connected to it is heard
  bus() {
    const ctx = Synth.ctx, out = ctx.createGain(), send = ctx.createGain();
    send.gain.value = CONFIG.CUES.REVERB;
    out.connect(Synth.dry); out.connect(send); send.connect(Synth.send);
    return { out, free: () => { out.disconnect(); send.disconnect(); } };
  },

  // Noise through a filter that sweeps from f0 to f1 Hz over `time` seconds. It rises to `level` in `rise`
  // seconds and then dies away over `time`. type: 'lowpass' | 'highpass' | 'bandpass'.
  hiss(bus, type, f0, f1, time, level, rise = 0.004) {
    const ctx = Synth.ctx, t0 = ctx.currentTime + 0.01, src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = Synth.noise; src.loop = true;
    filter.type = type; filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(f0, t0); filter.frequency.exponentialRampToValueAtTime(f1, t0 + rise + time);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(level, t0 + rise); g.gain.setTargetAtTime(0, t0 + rise, time / 4);
    src.connect(filter); filter.connect(g); g.connect(bus.out);
    src.start(t0, Math.random()); src.stop(t0 + rise + time * 1.6);
    return src;
  },

  // A crystal shatters: a hiss of high noise, and a scatter of tiny notes far above the crystal's own
  shatter(midi) {
    const ctx = Synth.ctx, K = CONFIG.CUES.SHATTER;
    if (!Synth.audible() || ctx.state !== 'running') return;
    const bus = Synth.bus(), t0 = ctx.currentTime + 0.01, f = Melody.hz(midi);
    const last = Synth.hiss(bus, 'highpass', 2200, 6500, K.TIME, K.NOISE);
    for (let k = 0; k < K.TINKLES; k++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), at = t0 + Math.random() * K.SPREAD;
      o.type = 'sine'; o.frequency.value = Math.min(9000, f * (3 + Math.random() * 9));
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(K.TINKLE, at + 0.003); g.gain.setTargetAtTime(0, at + 0.003, 0.03 + Math.random() * 0.07);
      o.connect(g); g.connect(bus.out);
      o.start(at); o.stop(at + 0.6);
    }
    last.onended = bus.free;
  },

  // Something heavy strikes or gives way: a low thump falling in pitch, and a rumble of low noise.
  // K: a row of CONFIG.CUES (HIT, WALL).
  boom(K) {
    const ctx = Synth.ctx;
    if (!Synth.audible() || ctx.state !== 'running') return;
    const bus = Synth.bus(), t0 = ctx.currentTime + 0.01, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(K.FROM, t0); o.frequency.exponentialRampToValueAtTime(K.TO, t0 + K.TIME);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(K.THUMP, t0 + 0.005); g.gain.setTargetAtTime(0, t0 + 0.005, K.TIME / 3);
    o.connect(g); g.connect(bus.out);
    o.start(t0); o.stop(t0 + K.TIME * 2.5);
    Synth.hiss(bus, 'lowpass', 1400, 140, K.TIME * 1.4, K.RUMBLE).onended = bus.free;
  },

  // The bubble pops: a quick blip falling in pitch, and a click of high noise
  pop() {
    const ctx = Synth.ctx, K = CONFIG.CUES.POP;
    if (!Synth.audible() || ctx.state !== 'running') return;
    const bus = Synth.bus(), t0 = ctx.currentTime + 0.01, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(K.FROM, t0); o.frequency.exponentialRampToValueAtTime(K.TO, t0 + K.TIME);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(K.BLIP, t0 + 0.002); g.gain.setTargetAtTime(0, t0 + 0.002, K.TIME / 3);
    o.connect(g); g.connect(bus.out);
    o.start(t0); o.stop(t0 + K.TIME * 4);
    o.onended = bus.free;
    Synth.hiss(bus, 'highpass', 3200, 1600, 0.03, K.NOISE, 0.001);
  },

  // The flight: air rushing past for `time` seconds, rising in pitch
  whoosh(time) {
    const ctx = Synth.ctx;
    if (!Synth.audible() || ctx.state !== 'running') return;
    const bus = Synth.bus();
    Synth.hiss(bus, 'bandpass', 260, 1500, time * 0.4, CONFIG.CUES.WHOOSH, time * 0.6).onended = bus.free;
  },

  // A mistake: the crystals that were lit lose their voices. Their notes sound once more, sag and die.
  // D: how (a row of CONFIG.CUES: DARK for a mistake, OVER for the end of the run).
  droop(midis, D = CONFIG.CUES.DARK) {
    const ctx = Synth.ctx;
    if (!midis.length || !Synth.audible() || ctx.state !== 'running') return;
    const t0 = ctx.currentTime + 0.01, out = ctx.createGain(), send = ctx.createGain();
    out.gain.setValueAtTime(D.VOLUME / Math.sqrt(midis.length), t0);          // many notes are no louder than one
    out.gain.setTargetAtTime(0, t0, D.TIME / 3);
    send.gain.value = D.REVERB;
    out.connect(Synth.dry); out.connect(send); send.connect(Synth.send);
    let last = null;
    for (const midi of midis) {
      const o = last = ctx.createOscillator();
      o.type = 'sine'; o.frequency.value = Melody.hz(midi);
      o.detune.setValueAtTime(0, t0); o.detune.linearRampToValueAtTime(-D.FALL, t0 + D.TIME);
      o.connect(out);
      o.start(t0); o.stop(t0 + D.TIME * 2);
    }
    last.onended = () => { out.disconnect(); send.disconnect(); };
  },

  sing(on, midi) {
    const th = Synth.th, T = CONFIG.THEREMIN;
    if (!th) return;
    const now = Synth.ctx.currentTime;
    if (on && (midi !== th.midi || !th.on)) {
      const f = Melody.hz(midi);
      th.midi = midi;
      // a new press starts on its own note; while held, the pitch glides after the finger
      if (th.on) th.osc.frequency.setTargetAtTime(f, now, T.GLIDE);
      else { th.osc.frequency.cancelScheduledValues(now); th.osc.frequency.setValueAtTime(f, now); }
    }
    if (on === th.on) return;
    th.on = on;
    th.gain.gain.cancelScheduledValues(now);
    th.gain.gain.setTargetAtTime(on ? T.VOLUME : 0, now, on ? T.ATTACK : T.RELEASE);
    th.depth.gain.cancelScheduledValues(now);
    th.depth.gain.setTargetAtTime(on ? T.VIBRATO_CENTS : 0, now + (on ? T.VIBRATO_DELAY : 0), on ? 0.25 : 0.05);
  },
};
