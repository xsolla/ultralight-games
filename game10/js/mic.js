// ============================================================================
// mic.js — playing with the voice: the microphone in place of the strip.
//
// The title screen has a switch, "Play with voice" (title.js). Switching it on asks the browser for the
// microphone. While it is listened to (Mic.live), the note the player sings is what the strip would have
// sounded: game.js reads Mic.on and Mic.fold in place of Input.down and Input.u. The rules are the same.
//
// What is heard
//   Every frame the last MIC.FFT samples are read from an AnalyserNode and their pitch is found by YIN
//   (de Cheveigné and Kawahara, 2002): the sound is compared with itself shifted by every lag, and the
//   first lag at which the two nearly agree is its period (Mic.pitch). A sound that is too quiet, or agrees
//   with itself nowhere, has no pitch: breath, noise, the consonants of speech.
//   A voice is "on" once a pitch has lasted ONSET seconds, and stays on through gaps shorter than GRACE:
//   that is the finger on the strip. Its pitch is smoothed a little, which also evens out a singer's waver.
//
// A voice is heard in every octave
//   People do not share a range, and the strip sounds higher than most of them sing. So only the note
//   counts, not its octave: a sung A is every A on the strip (Mic.fold). The strip is wider than an
//   octave, so some notes fall on it twice and show two lights. It also makes the commonest mistake of
//   any pitch finder, being an octave off, harmless.
//
// The game's own sound
//   The microphone hears the speaker too. The browser is asked to cancel that echo (MIC.ASK); noise
//   suppression and automatic gain are asked off, because they are made for speech and wear a held note
//   down. Nothing the microphone picks up is played back, kept, or sent anywhere: it ends in an analyser.
//
// The microphone is read through the synthesiser's audio context (synth.js), which therefore keeps
// running while it is listened to, also with the sound button "off".
//
//   Mic.init()                 the remembered choice; whether this browser has a microphone to give
//   Mic.set(on)                the switch: ask for the microphone and listen, or let it go
//   Mic.wake()                 a run starts: open the microphone if the choice is remembered from last time
//   Mic.update(dt)             listen (every frame)
//   Mic.fold(tune)             the sung note as pitches on the strip: one or two (also left in Mic.at)
//   Mic.pitch(samples, rate)   Hz, or 0
//   Mic.pretend(midi)          debug: a voice at this pitch without a microphone
// ============================================================================

const Mic = {
  wanted: false,     // the switch on the title screen
  // 'off' | 'asking' | 'live' | 'refused' (the player or the browser said no) | 'failed' (no microphone
  // answered) | 'none' (this browser has none to give)
  state: 'off',
  live: false,       // state === 'live': the microphone is being listened to
  on: false,         // a voice is heard right now
  midi: 0,           // its pitch, smoothed. Only its place within the octave means anything (Mic.fold)
  level: 0,          // its loudness, 0..1, for the title screen's switch
  clear: 0,          // how sure the last pitch was, 0..1
  at: [],            // the last answer of Mic.fold
  fake: null,        // debug (Mic.pretend)

  stream: null, nodes: [], analyser: null, buf: null, diff: null,
  asks: 0,           // counts requests: an answer that arrives after the switch went off is dropped
  heard: 0, lost: 0, // seconds the pitch has lasted; seconds it has been missing
  recent: [],        // the last three readings

  init() {
    const M = CONFIG.MIC, md = navigator.mediaDevices;
    Mic.buf = new Float32Array(M.FFT);
    Mic.diff = new Float32Array(M.FFT - M.WINDOW + 1);
    if (!md || !md.getUserMedia || !(window.AudioContext || window.webkitAudioContext)) { Mic.state = 'none'; return; }
    try { Mic.wanted = localStorage.getItem(M.KEY) === '1'; } catch (e) { /* no storage: off */ }
  },

  set(on) {
    if (Mic.state === 'none') return;
    Mic.wanted = on;
    Mic.save();
    if (on) Mic.open(); else Mic.close('off');
  },

  save() { try { localStorage.setItem(CONFIG.MIC.KEY, Mic.wanted ? '1' : '0'); } catch (e) { /* not remembered, still works */ } },

  wake() { if (Mic.wanted && Mic.state !== 'live' && Mic.state !== 'asking') Mic.open(); },

  // Every change of state goes through here: the audio clock, the title screen's switch, and in a run a
  // line saying the microphone is gone (the strip takes over).
  to(state) {
    Mic.state = state; Mic.live = state === 'live';
    Mic.on = false; Mic.heard = 0; Mic.lost = 0; Mic.level = 0; Mic.recent.length = 0;
    Synth.sync();
    Title.drawVoice();
    if ((state === 'refused' || state === 'failed') && Game.state.mode === 'play') Hud.say(Hud.TEXT.noMic);
  },

  async open() {
    const M = CONFIG.MIC;
    Synth.unlock();                                  // the microphone is read through the synthesiser's context
    const ctx = Synth.ctx;
    if (!ctx) { Mic.to('none'); return; }
    const ask = ++Mic.asks;
    Mic.to('asking');
    // iPhone: sound and microphone together need this kind of session ('playback', which synth.js sets, records nothing)
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { /* older Safari */ }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: M.ASK }); }
    catch (e) {
      if (ask === Mic.asks) Mic.fail(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'refused' : 'failed');
      return;
    }
    if (ask !== Mic.asks) { for (const t of stream.getTracks()) t.stop(); return; }    // switched off while the browser was asking

    // rumble below the voices and everything above their overtones is cut away, then the analyser. The
    // silent gain at the end only keeps the chain running: nothing of the microphone is ever heard.
    const src = ctx.createMediaStreamSource(stream), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), an = ctx.createAnalyser(), mute = ctx.createGain();
    hp.type = 'highpass'; hp.frequency.value = M.BAND[0];
    lp.type = 'lowpass'; lp.frequency.value = M.BAND[1];
    an.fftSize = M.FFT; an.smoothingTimeConstant = 0;
    mute.gain.value = 0;
    src.connect(hp); hp.connect(lp); lp.connect(an); an.connect(mute); mute.connect(ctx.destination);
    for (const t of stream.getTracks()) t.onended = () => { if (Mic.stream === stream) Mic.fail('failed'); };    // unplugged, or the permission was taken back
    Mic.stream = stream; Mic.nodes = [src, hp, lp, an, mute]; Mic.analyser = an;
    Mic.to('live');
  },

  close(state = 'off') {
    Mic.asks++;
    if (Mic.stream) for (const t of Mic.stream.getTracks()) { t.onended = null; t.stop(); }
    for (const n of Mic.nodes) n.disconnect();
    Mic.stream = null; Mic.nodes = []; Mic.analyser = null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older Safari */ }
    Mic.to(state);
  },

  // It could not be opened, or it went away: the switch goes off with it
  fail(state) { Mic.wanted = false; Mic.save(); Mic.close(state); },

  update(dt) {
    if (!Mic.live) return;
    const M = CONFIG.MIC;
    let midi = 0, rms = 0;
    if (Mic.fake !== null) { midi = Mic.fake; rms = midi ? M.LOUD * 0.5 : 0; }
    else if (Mic.analyser && Synth.ctx.state === 'running') {      // a stopped clock would hand back the same old samples
      const x = Mic.buf, W = M.WINDOW;
      Mic.analyser.getFloatTimeDomainData(x);
      for (let i = 0; i < W; i++) rms += x[i] * x[i];
      rms = Math.sqrt(rms / W);
      // a voice already heard may grow quieter than one has to be to start
      const hz = rms >= M.LEVEL * (Mic.on ? M.KEEP : 1) ? Mic.pitch(x, Synth.ctx.sampleRate) : 0;
      if (hz) midi = 69 + 12 * Math.log2(hz / 440);
    }
    Mic.level = Util.damp(Mic.level, Util.clamp(rms / M.LOUD, 0, 1), M.METER, dt);
    Mic.hear(midi, dt);
  },

  // One reading: a pitch as a MIDI number, or 0 for none
  hear(midi, dt) {
    const M = CONFIG.MIC, r = Mic.recent;
    if (!midi) {
      Mic.heard = 0; r.length = 0;
      if (Mic.on && (Mic.lost += dt) > M.GRACE) Mic.on = false;
      return;
    }
    Mic.lost = 0; Mic.heard += dt;
    // readings are compared within the octave: each is brought next to the pitch being followed
    const ref = Mic.on ? Mic.midi : r.length ? r[0] : midi;
    r.push(midi - 12 * Math.round((midi - ref) / 12));
    if (r.length > 3) r.shift();
    // the middle one of the last three: a single stray reading changes nothing
    const mid = r.length < 3 ? r[r.length - 1] : Math.max(Math.min(r[0], r[1]), Math.min(Math.max(r[0], r[1]), r[2]));
    if (Mic.on) Mic.midi = Util.damp(Mic.midi, mid, M.SMOOTH, dt);
    else if (Mic.heard >= M.ONSET) { Mic.on = true; Mic.midi = mid; }
  },

  // The sung note as pitches on the strip, lowest first. A voice is heard in every octave, so its note is
  // wherever that note lies on the strip: once, or twice where the strip is wider than an octave.
  fold(tune) {
    const at = Mic.at, top = tune.low + CONFIG.MELODY.RANGE;
    at.length = 0;
    for (let m = tune.low + ((Mic.midi - tune.low) % 12 + 12) % 12; m <= top; m += 12) at.push(m);
    return at;
  },

  // The pitch of a stretch of sound in Hz, or 0 if it has none. x: at least MIC.FFT samples.
  // YIN: d[t] says how badly the sound disagrees with itself t samples later, scaled so that 1 is "as
  // badly as at shorter lags" and 0 is "not at all". The period is the bottom of the first dip under
  // CLEAR. If there is none, the deepest dip is taken, provided it gets under LOOSE (a voice over other
  // sound); and of several dips about as deep the first, since every multiple of the period dips too.
  pitch(x, rate) {
    const M = CONFIG.MIC, W = M.WINDOW, d = Mic.diff;
    const lo = Math.max(2, Math.floor(rate / M.HZ[1])), hi = Math.min(x.length - W - 1, d.length - 2, Math.ceil(rate / M.HZ[0]));
    let sum = 0, tau = 0, closed = false;
    d[0] = 1;
    for (let t = 1; t <= hi + 1; t++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const e = x[j] - x[j + t]; s += e * e; }
      sum += s;
      d[t] = sum > 0 ? s * t / sum : 1;
      if (t < lo) continue;
      // the first stretch under CLEAR is the dip; its deepest point is the period (in noise the way down
      // has small dips of its own, so the first of those would read sharp)
      if (d[t] < M.CLEAR) { if (!tau || d[t] < d[tau]) tau = t; }
      else if (tau) { closed = true; break; }
    }
    if (tau && !closed) return 0;                    // still under at the end of the range: a slope, not a dip (a hum below the voices)
    if (!tau) {
      let low = 1;
      for (let c = lo; c <= hi; c++) if (d[c] < low) low = d[c];
      if (low > M.LOOSE) return 0;
      for (let c = lo; c <= hi; c++) {
        if (d[c] <= low + M.NEAR) { if (!tau || d[c] < d[tau]) tau = c; }
        else if (tau) break;
      }
      if (tau <= lo || tau >= hi) return 0;          // lowest at an end of the range: a slope again
    }
    // the true bottom lies between samples: a parabola through the three around it
    const a = d[tau - 1], b = d[tau], c = d[tau + 1], bend = a - 2 * b + c;
    Mic.clear = 1 - b;
    return rate / (tau + (bend > 0 ? Util.clamp((a - c) / (2 * bend), -1, 1) : 0));
  },

  // Debug: a voice at this pitch (a MIDI number; 0 is silence) in place of the microphone, which is not
  // opened. null ends it.
  pretend(midi) {
    Mic.fake = midi;
    if (midi === null) { if (!Mic.stream && Mic.live) Mic.to('off'); }
    else if (!Mic.live) Mic.to('live');
  },
};
