// ============================================================================
// game.js — the state of a run and its rules.
//
// Modes (Game.state.mode):
//   'title'  the cave behind the title screen plays its melody to itself now and then
//   'play'   the player is in a cave
//   'over'   the run has ended: the last cave stays dark behind the result
//
// A cave is made from a seed: its shape, its crystals, their notes and the order they sound in (the
// melody). The player sings the melody back on the strip, note by note (Game.perform):
//   - A note counts while the strip's pitch is within RULES.TOLERANCE of it. Held for the cave's hold
//     time without a break, it is done: its crystal stays lit and the next note of the melody is wanted.
//   - Before the first note is done nothing can go wrong: the player searches freely.
//   - After that the finger must stay on the strip. Resting on the note just done costs nothing. From the
//     moment the pitch leaves a note, the player has the cave's transit time to reach the wanted one.
//   - Leaving the wanted note before its time is up starts its time over, and the same clock.
//   - A mistake is: the clock running out, the pitch settling on some other crystal's note for
//     RULES.SETTLE seconds, or the finger letting go. Then the melody is lost: everything goes dark and it
//     starts from the first note again. Notes already marked on the strip stay marked (DIFFICULTY.marks).
//   - A run begins with DIFFICULTY.notes lives, shown as notes along the top of the screen. Every lost
//     melody costs one. They are not given back. With none left the run is over (Game.over).
//   - All crystals lit: the cave opens (Game.finale) and the run goes on in the next one, where the hold
//     and transit times are a little shorter (RULES.HOLD, TRANSIT; Game.rule).
//
// Played with the voice ("Play with voice" on the title screen, mic.js) the rules are the same, with the
// microphone in place of the strip: a voice heard is the finger down, the note sung is the place held
// (in any octave: Game.heard), and falling silent is letting go.
//
// The finale is one long sequence on game time (Tween): the crystals flare and shatter, the lights left in
// their places fly at the back wall, the wall bursts, the camera flies through the passage, the next cave
// is made in the dark and the camera arrives in it. It cannot be interrupted except by leaving the run.
//
//   Game.init()               the cave behind the title screen
//   Game.start(level)         a new run on 'easy' | 'normal' | 'hard'
//   Game.stop()               back to the title screen (exit button)
//   Game.tapCave()            the player pressed the cave: it plays its melody
//   Game.playMelody()         the crystals shine and sound one by one in the melody's order
//   Game.update(dt)
// ============================================================================

const Game = {
  state: null,
  run: 0,            // counts runs started and left: a finale that outlives its run stops at its next step

  fresh(mode, level) {
    return {
      mode, level, diff: CONFIG.DIFFICULTY[level],
      cave: 1,                 // number of the cave in this run
      seed: 0,
      tune: null,              // the cave's music (melody.js): the strip's pitch, the notes, their order
      order: [],               // the melody: crystal indices in the order they sound
      rules: null,             // this cave's times: { hold, transit }
      showing: false,          // the cave is playing its melody right now
      melody: 0,               // counts melodies started, so one that was cut off cannot carry on into the next
      perf: Game.freshPerf(false),
      marks: [],               // crystals whose notes are marked on the strip
      notes: CONFIG.DIFFICULTY[level].notes,                 // lives left in this run; notesMax: what it began with
      notesMax: CONFIG.DIFFICULTY[level].notes,
      record: false,           // this run has gone deeper than any before it on this difficulty
      fails: 0,                // mistakes made in this cave
      won: -1,                 // seconds since the cave was opened, or -1
      intro: false,            // the camera is still arriving in this cave: nothing counts yet
      voice: false,            // the run is played with the voice right now (mic.js), not on the strip
      deaf: 0,                 // seconds more that the microphone is not heard (the cave is playing its melody)
      lights: [],              // where the strip shows what is sounded, 0..1: the finger's place, or the sung note's (one or two)
      idle: CONFIG.ATTRACT.EVERY - CONFIG.ATTRACT.FIRST,     // title screen: seconds since the melody last played
    };
  },

  // The player's progress through the melody
  //   idx     which note of the melody is wanted now; the ones before it are lit
  //   hold    seconds the wanted note has been held
  //   on      the pitch is on the wanted note right now
  //   clock   seconds since the pitch left a note, or -1 while no clock runs
  //   wrong   the other crystal whose note the pitch is on (-1: none), and for how long
  //   wait    the finger was already down (or the voice sounding) when the cave appeared: it has to stop before it counts
  freshPerf: wait => ({ idx: 0, hold: 0, on: false, clock: -1, wrong: -1, wrongT: 0, wait }),

  // One of the times that shorten from cave to cave, for the cave the run is in
  rule: K => Math.max(K.LAST, K.FIRST - K.STEP * (Game.state.cave - 1)),

  init() {
    Game.state = Game.fresh('title', Results.data.last);
    Game.newCave();
  },

  // A new seed: a new cave, new crystals, a new melody
  newCave() {
    const S = Game.state, R = CONFIG.RULES, seed = S.seed = (Math.random() * 0x7fffffff) | 0, rnd = Util.rng(seed ^ 0x1f123b);
    Cave.reset(seed);
    Crystals.build(S.diff.crystals, seed);
    Cave.build();
    // each crystal gets the note of its rank (the biggest crystal the lowest), the melody names them in order
    S.tune = Melody.make(S.diff.crystals, rnd);
    for (const c of Crystals.list) c.midi = S.tune.notes[c.rank];
    S.order = S.tune.order.map(rank => Crystals.list.find(c => c.rank === rank).i);
    S.rules = { hold: Game.rule(R.HOLD), transit: Game.rule(R.TRANSIT) };
    S.showing = false; S.melody++;
    S.perf = Game.freshPerf(Game.down());
    S.marks = S.diff.marks === 'first' ? [S.order[0]] : [];
    S.fails = 0; S.won = -1; S.intro = false;
    // a run's cave may hold a bonus note in a bubble
    const B = S.diff.bubble;
    if (S.mode === 'play' && S.cave >= CONFIG.BUBBLE.FROM_CAVE && Math.random() < B.chance) Bubble.spawn(B.count[0] + Math.floor(Math.random() * (B.count[1] - B.count[0] + 1)));
    else Bubble.clear();
    Rig.snap();
  },

  start(level) {
    Game.run++;
    Tween.clear();
    Fx.reset();
    Game.state = Game.fresh('play', level);
    Game.newCave();
    Hud.startRun(Game.state);
    Mic.wake();                                      // "Play with voice" remembered from an earlier visit: the microphone is asked for now
  },

  // Leave the run. The cave stays behind the title screen, unless it was caught in the middle of its
  // opening: a half-shattered cave is no backdrop, so then a new one is made.
  stop() {
    const S = Game.state;
    if (S.mode === 'title') return;
    const opening = S.won >= 0 || S.intro;
    Game.run++;
    Tween.clear();                                   // whatever was in flight never finishes: its traces are cleared by hand
    Fx.reset();
    S.mode = 'title'; S.showing = false; S.idle = 0; S.won = -1; S.intro = false;
    S.perf = Game.freshPerf(false);
    if (opening) Game.newCave(); else { Crystals.darken(); Bubble.clear(); Rig.snap(); }
    Hud.endRun();
    Title.show();
  },

  // Is the player in a cave and free to act (no finale, no arrival)
  playing() { const S = Game.state; return S.mode === 'play' && S.won < 0 && !S.intro; },

  // A voice in the middle of the melody is not interrupted: the cave would sing over it, and the
  // microphone is not heard while the cave sings.
  tapCave() { if (Game.playing() && !(Mic.live && Mic.on && Game.state.perf.idx > 0)) Game.playMelody(); },

  async playMelody() {
    const S = Game.state, M = CONFIG.MELODY, level = S.mode === 'title' ? CONFIG.ATTRACT.VOLUME : 1;
    if (S.showing) return;
    S.showing = true;
    const mine = ++S.melody;
    if (S.mode === 'play') Bubble.listen();          // every listen costs the bubble one

    for (const i of S.order) {
      Crystals.sound(i, M.NOTE);
      Synth.ring(Crystals.list[i].midi, M.NOTE, level);
      await Tween.wait(M.NOTE + M.GAP);
      if (Game.state !== S || S.melody !== mine) return;         // the cave was left or changed meanwhile
    }
    S.showing = false;
  },

  update(dt) {
    const S = Game.state, A = CONFIG.ATTRACT, playing = Game.playing(), voice = S.voice = Mic.live;
    if (S.mode === 'title' && !S.showing && (S.idle += dt) >= A.EVERY) { S.idle = 0; Game.playMelody(); }

    // What the player sounds: the place held on the strip, or the note sung into the microphone. While
    // the cave plays its own melody, and a moment longer, the microphone is not heard: it hears the cave too.
    if (voice && S.showing) S.deaf = CONFIG.MIC.AFTER_MELODY; else if (S.deaf > 0) S.deaf -= dt;
    const down = voice ? Mic.on && S.deaf <= 0 : Input.down;
    const midi = voice ? Game.heard() : Melody.midiAt(S.tune, Input.u);
    S.lights.length = 0;
    if (down) { if (voice) for (const m of Mic.at) S.lights.push(Melody.uOf(S.tune, m)); else S.lights.push(Input.u); }

    // the strip sings for as long as it is held, at the pitch of the place it is held at; a voice sings for itself
    Synth.sing(playing && !voice && down && !S.perf.wait, midi);
    if (playing) Game.perform(dt, down, midi);
  },

  // Is the strip held, or a voice heard
  down: () => Mic.live ? Mic.on : Input.down,

  // The pitch on the strip that the sung note stands for. A voice is heard in every octave (Mic.fold), so
  // its note may lie on the strip twice. Then the wanted note's place counts first, then the place of the
  // note just done (resting on it costs nothing), then any other crystal's.
  heard() {
    const S = Game.state, R = CONFIG.RULES, P = S.perf, at = Mic.fold(S.tune);
    if (at.length < 2 || !Game.playing()) return at[0];
    const near = (i, midi) => Math.abs(midi - Crystals.list[i].midi) <= R.TOLERANCE + R.SLACK;
    const want = S.order[P.idx], done = P.idx > 0 ? S.order[P.idx - 1] : want;
    return at.find(m => near(want, m)) ?? at.find(m => near(done, m)) ?? at.find(m => Game.crystalAt(m) >= 0) ?? at[0];
  },

  // ---- singing the melody back ----------------------------------------------------------------------

  // down: the strip is held, or a voice is heard; midi: its pitch on the strip
  perform(dt, down, midi) {
    const S = Game.state, R = CONFIG.RULES, P = S.perf;
    if (P.wait) { P.wait = down; return; }
    if (!down) {
      if (P.idx > 0) Game.fail('release');
      else if (P.hold > 0) { P.hold = 0; P.on = false; Crystals.charge(S.order[0], 0); }
      return;
    }

    const target = S.order[P.idx];
    if (Math.abs(midi - Crystals.list[target].midi) <= R.TOLERANCE + (P.on ? R.SLACK : 0)) {
      P.on = true; P.clock = -1; P.wrong = -1; P.wrongT = 0;
      P.hold += dt;
      Crystals.charge(target, Math.min(1, P.hold / S.rules.hold));
      if (P.hold >= S.rules.hold) Game.lock();
      return;
    }
    if (P.on) {                                      // left the note before its time was up: it starts over
      P.on = false; P.hold = 0;
      Crystals.charge(target, 0);
      if (P.idx > 0) P.clock = 0;
    }
    if (P.idx === 0) return;                         // nothing is lit yet: the player may search freely
    if (P.clock < 0) {
      // resting on the note just done costs nothing: the clock starts when the pitch leaves it
      if (Math.abs(midi - Crystals.list[S.order[P.idx - 1]].midi) > R.TOLERANCE + R.SLACK) P.clock = 0;
      return;
    }
    P.clock += dt;
    // passing over other notes on the way is fine; staying on one is a wrong note
    const at = Game.crystalAt(midi);
    if (at >= 0 && at === P.wrong) P.wrongT += dt; else { P.wrong = at; P.wrongT = 0; }
    if (P.wrongT >= R.SETTLE) Game.fail('wrong');
    else if (P.clock >= S.rules.transit) Game.fail('slow');
  },

  // The crystal whose note this pitch is, or -1
  crystalAt(midi) {
    for (const c of Crystals.list) if (Math.abs(midi - c.midi) <= CONFIG.RULES.TOLERANCE) return c.i;
    return -1;
  },

  // The wanted note has been held long enough: its crystal stays lit and answers, the next note is wanted
  lock() {
    const S = Game.state, R = CONFIG.RULES, P = S.perf, i = S.order[P.idx];
    Crystals.light(i, true);
    Crystals.sound(i, R.LOCK_RING);
    Synth.ring(Crystals.list[i].midi, R.LOCK_RING, R.LOCK_LEVEL);
    if (S.diff.marks !== 'none' && !S.marks.includes(i)) S.marks.push(i);
    P.idx++; P.hold = 0; P.on = false; P.clock = -1; P.wrong = -1; P.wrongT = 0;
    if (P.idx >= S.order.length) Game.win();
  },

  // reason: 'slow' | 'wrong' | 'release'. The melody is lost: everything goes dark, one of the run's notes
  // is gone, and the melody starts from its first note again. With no notes left the run is over.
  fail(reason) {
    const S = Game.state, lit = S.order.slice(0, S.perf.idx).map(i => Crystals.list[i].midi);
    Crystals.darken();
    S.perf = Game.freshPerf(false);
    S.fails++; S.notes--;
    Fx.flash('dark');
    if (S.notes <= 0) { Game.over(); return; }
    Synth.droop(lit);
    Hud.say(Hud.text(reason));
  },

  // The last note is lost. The cave stays dark for a moment, then the run's result comes up.
  async over() {
    const S = Game.state, run = Game.run;
    S.mode = 'over';
    Bubble.pop(false);                               // a bonus note still waiting is lost with the run
    Synth.droop(Crystals.list.map(c => c.midi), CONFIG.CUES.OVER);
    Hud.finale(true);                                // the strip and the hint step back: there is nothing left to do here
    await Tween.wait(CONFIG.UI.OVER_DELAY);
    if (Game.run === run) Hud.showOver(S);
  },

  // The melody was sung back
  win() {
    const S = Game.state;
    S.won = 0;
    if (Results.reach(S.level, S.cave)) S.record = true;
    Game.finale();
  },

  // The bubble lasted until the crystals shattered: it pops, and its note flies to the notes along the top.
  // It fills the first empty one; with none empty it joins the last and nothing is added (never past the
  // run's first count). Runs alongside the finale.
  async bonus() {
    const S = Game.state, run = Game.run, P = CONFIG.CUES.POP, tonic = S.tune.tonic, from = Bubble.screen();
    Bubble.pop(true);
    const slot = Math.min(S.notes, S.notesMax - 1);
    await Hud.flyNote(from, slot);
    if (Game.run !== run) return;
    S.notes = Math.min(S.notesMax, S.notes + 1);
    Hud.gained(slot);
    Synth.ring(tonic + P.UP, 0.3, P.RING);
  },

  // ---- the opening of the cave ----------------------------------------------------------------------

  async finale() {
    const S = Game.state, F = CONFIG.FINALE, R = CONFIG.RULES, C = CONFIG.CAMERA, Q = CONFIG.CUES, n = S.order.length, run = Game.run;
    const alive = () => Game.run === run;
    const wait = async seconds => { await Tween.wait(seconds); return alive(); };
    const gate = Cave.gate.clone(), wisp = Fx.wisp, V = (x, y, z) => new THREE.Vector3(x, y, z);

    // 1. the whole choir answers, its notes running up from the lowest, and every crystal shines its brightest
    Crystals.list.slice().sort((a, b) => a.midi - b.midi).forEach((c, k) => {
      Crystals.sound(c.i, F.FLARE + n * F.SHATTER_GAP);
      Synth.ring(c.midi, R.WIN_RING, R.WIN_LEVEL, k * R.WIN_STEP);
    });
    Fx.flash('bright');
    Hud.say(Hud.TEXT.win);
    if (!await wait(F.FLARE)) return;
    Hud.finale(true);

    // 2. they shatter one after another, in the melody's order; a light is left where each stood
    for (const i of S.order) {
      const c = Crystals.list[i];
      Crystals.shatter(i);
      Fx.burst('shatter', c.mid, c.color); Fx.shakeBy(F.SHAKE.shatter);
      Synth.shatter(c.midi);
      if (!await wait(F.SHATTER_GAP)) return;
    }
    if (Bubble.alive) Game.bonus();                  // the bubble that lasted pops, and its note flies to the others
    if (!await wait(F.HOVER)) return;

    // 3. the lights fly at the wall in the same order, each on its own bowed path, and strike it one by one
    const sh = Cave.shape(gate.z, { hw: 0, hh: 0, cx: 0, cy: 0, steep: 0 });
    await Promise.all(S.order.map(async (i, k) => {
      const c = Crystals.list[i], from = c.pos.clone();
      const to = V(gate.x + (Math.random() * 2 - 1) * sh.hw * F.SPREAD, gate.y + (Math.random() * 2 - 1) * sh.hh * F.SPREAD, gate.z + CONFIG.CAVE.PLUG.BULGE);
      const via = from.clone().lerp(to, 0.5);
      via.y += from.distanceTo(to) * F.ARC;
      await Tween.wait(k * F.VOLLEY_GAP);
      await Tween.run(F.FLY, e => {
        const a = (1 - e) * (1 - e), b = 2 * e * (1 - e), d = e * e;
        c.pos.set(a * from.x + b * via.x + d * to.x, a * from.y + b * via.y + d * to.y, a * from.z + b * via.z + d * to.z);
        Fx.burst('trail', c.pos, c.color);
      }, Util.easeIn);
      if (!alive()) return;
      c.power = 0;
      Cave.crack((k + 1) / n, c.color);
      Fx.burst('hit', to, c.color); Fx.shakeBy(F.SHAKE.hit);
      Synth.boom(Q.HIT); Synth.ring(c.midi, 0.2, 0.8);
    }));
    if (!alive() || !await wait(F.CRACK)) return;

    // 4. the wall bursts, and what is left of the lights gathers into one: the wisp
    Cave.breakPlug();
    Fx.burst('wall', gate, [1, 1, 1]); Fx.shakeBy(F.SHAKE.wall); Fx.flash('bright');
    Synth.boom(Q.WALL);
    // it hangs just inside the hall, where its light falls on the broken wall and the floor
    const hang = V(gate.x, gate.y + F.WISP_AT[0], gate.z + F.WISP_AT[1]);
    wisp.on = true; wisp.power = 1; wisp.pos.copy(hang);
    if (!await wait(F.BREAK)) return;

    // 5. the camera flies through the hall into the passage, the wisp ahead of it, and the picture goes dark.
    //    The way is the line of sight to the passage, which is kept clear of rock (Crystals.hides).
    const start = Rig.pos.clone(), look = Rig.look.clone(), end = V(gate.x, gate.y + F.FLY_Y, gate.z - F.DEPTH), far = V(end.x, end.y, end.z - 12);
    Rig.held = true;
    Synth.whoosh(F.FLIGHT);
    await Tween.run(F.FLIGHT, e => {
      Rig.pos.lerpVectors(start, end, e);
      Rig.look.lerpVectors(look, far, Math.min(1, e * 2.5));
      wisp.pos.lerpVectors(hang, far, e);
      Hud.curtain(Util.smoothstep(F.FADE_AT, 1, e));
    }, Util.easeInOut);
    if (!alive()) return;

    // 6. the next cave is made in the dark; the camera drifts to its place, the wisp flies in and goes out
    S.cave++;
    Game.newCave();
    S.intro = true;
    Fx.clear();
    Hud.newCave(false);
    const rest = V(C.POS[0], C.POS[1], C.POS[2]), from = V(rest.x, rest.y + F.ARRIVE_FROM[0], rest.z + F.ARRIVE_FROM[1]);
    const w0 = V(F.WISP_IN[0], F.WISP_IN[1], F.WISP_IN[2]), w1 = V(F.WISP_OUT[0], F.WISP_OUT[1], F.WISP_OUT[2]);
    Rig.held = true; Rig.pos.copy(from);
    wisp.pos.copy(w0);
    if (!await wait(F.DARK)) return;
    Hud.finale(false);
    await Tween.run(F.ARRIVE, e => {
      Rig.pos.lerpVectors(from, rest, e);
      wisp.pos.lerpVectors(w0, w1, e);
      wisp.power = 1 - Util.smoothstep(0.5, 1, e);
      Hud.curtain(1 - Util.smoothstep(0, 0.45, e));
    }, Util.easeOut);
    if (!alive()) return;
    wisp.on = false;
    Rig.held = false;
    S.intro = false;
  },
};
