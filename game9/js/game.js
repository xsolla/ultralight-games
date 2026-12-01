// ============================================================================
// game.js — the state of a run and its rules: speed and boost, steering targets, collisions, pickups,
// scoring, hull damage, stages, the crash and the end of the run.
//
// Modes (Game.state.mode):
//   'title'  the canyon keeps flying behind the title screen, an autopilot follows the safe line
//   'play'   the player flies
//   'crash'  the hull is gone: the glider falls for HULL.CRASH_TIME
//   'over'   results are up, the world drifts on
//
// Everything is measured in canyon coordinates: x across, y up, s along. state.dist is the glider's s;
// it only ever grows. Other modules place themselves from it (world z = -(s - dist)).
//
//   Game.init()               the canyon behind the title screen
//   Game.start(level)         a new run on 'easy' | 'normal' | 'hard'
//   Game.stop()               back to the title screen (exit button, Menu)
//   Game.pause(on)
//   Game.update(dt, t)        one step of the world
// ============================================================================

const Game = {
  state: null,
  _g: { x: 0, y: 0 },

  fresh(mode, level) {
    const D = CONFIG.DIFFICULTY[level];
    return {
      mode, level, diff: D,
      dist: 0, speed: 0, time: 0,
      hull: D.hull, hullMax: D.hull, invuln: 0, recover: 0, slow: 0, crashT: 0,
      energy: CONFIG.BOOST.START, boosting: false, boostK: 0,
      score: 0, frac: 0, rings: 0, perfects: 0, streak: 0, mult: 1, bestMult: 1, motes: 0, near: 0,
      stage: 0, themeIndex: 0, paused: false,
    };
  },

  init() {
    Game.state = Game.fresh('title', CONFIG.DIFFICULTY.DEFAULT);
    Game.newCanyon(true);
  },

  // A new seed: new turns, new terrain, an empty canyon to fill
  newCanyon(attract) {
    const S = Game.state, seed = (Math.random() * 0x7fffffff) | 0;
    Track.reset(seed, S.diff);
    Bend.reset(Util.rng(seed ^ 0x2545f));
    Terrain.reset(); Obstacles.reset(); Pickups.reset(); Fx.reset();
    Level.reset(seed, S.diff, attract);
    const g = Track.guide(0, Game._g);
    Glider.reset(g.x, g.y);
    Glider.lastSample = 0;
    Rig.snap();
  },

  start(level) {
    const T = CONFIG.THEMES;
    Tween.clear();
    const S = Game.state = Game.fresh('play', level);
    Game.newCanyon(false);
    S.themeIndex = Math.random() * T.ORDER.length | 0;          // a different canyon to open each run
    Theme.set(T.ORDER[S.themeIndex], true);
    Music.newRun();
    Input.center();
    Hud.startRun(S);
    Hud.banner('Stage 1', Theme.name(Theme.current));
    Sfx.play('runStart');
  },

  // Leave the run; the same canyon keeps flying behind the title screen
  stop() {
    const S = Game.state;
    if (S.mode === 'title') return;
    Tween.clear();
    S.mode = 'title'; S.paused = false; S.boosting = false; S.invuln = 0;
    Level.attract = true;
    const g = Track.guide(S.dist, Game._g);
    Glider.reset(g.x, g.y);
    Theme.set(CONFIG.THEMES.TITLE, false);
    Hud.endRun();
    Title.show();
  },

  pause(on) {
    const S = Game.state;
    if (S.mode !== 'play' || S.paused === on) return;
    S.paused = on;
    if (!on) Tilt.recenter();                    // the phone may have been put down: the angle held now is neutral
    Hud.showPause(on);
  },

  // Points go through here: everything is doubled while boosting. label: a floating pop-up.
  award(points, label, cls) {
    const S = Game.state, pts = Math.round(points * (S.boosting ? CONFIG.BOOST.SCORE : 1));
    S.score += pts;
    if (label) Hud.pop(`${label} +${Util.fmt(pts)}`, cls);
    return pts;
  },

  update(dt, t) {
    const S = Game.state, F = CONFIG.FLIGHT, B = CONFIG.BOOST, H = CONFIG.HULL, prev = S.dist;
    const play = S.mode === 'play';
    S.time += dt;

    // ---- speed
    let speed;
    if (play) {
      const D = S.diff, want = Input.boost;
      // The boost switches on only from a full gauge and burns until the button is let go or the gauge is
      // empty. Held down, it therefore fires again by itself each time the gauge has filled up.
      if (!S.boosting && want && S.energy >= B.START_AT) { S.boosting = true; Sfx.play('boostStart'); }
      else if (S.boosting && (!want || S.energy <= 0)) { S.boosting = false; Sfx.play('boostEnd'); }
      if (S.boosting) S.energy = Math.max(0, S.energy - B.DRAIN * dt);
      S.slow = Math.max(0, S.slow - dt);
      const cruise = D.v0 + (D.v1 - D.v0) * (1 - Math.exp(-S.dist / D.ramp));
      const intro = 0.55 + 0.45 * Util.smoothstep(0, CONFIG.STAGE.INTRO, S.time);
      const dip = Util.lerp(1, H.SLOW, S.slow / H.SLOW_TIME);
      S.boostK = Util.damp(S.boostK, S.boosting ? 1 : 0, B.RATE, dt);
      speed = cruise * intro * dip * (1 + (B.SPEED - 1) * S.boostK);
    } else {
      S.boostK = Util.damp(S.boostK, 0, B.RATE, dt);
      const target = S.mode === 'title' ? CONFIG.ATTRACT.SPEED : S.mode === 'crash' ? 16 : 7;
      speed = Util.damp(S.speed, target, 1.6, dt);
    }
    S.speed = speed;
    S.dist += speed * dt;
    Level.extend(S.dist + CONFIG.WORLD.AHEAD - 60);

    // ---- steering
    const yMid = (F.Y_MIN + F.Y_MAX) / 2, yHalf = (F.Y_MAX - F.Y_MIN) / 2;
    if (play) {
      S.invuln = Math.max(0, S.invuln - dt);
      if (S.recover > 0) {
        // just hit something: pulled back onto the safe line for a moment
        S.recover -= dt;
        const g = Track.guide(S.dist, Game._g);
        Glider.steer(g.x, g.y, dt, 1.5);
      } else {
        Glider.steer(Input.nx * F.X_RANGE, yMid + Input.ny * yHalf, dt);
      }
      if (S.invuln > 0) Game.slide();
    } else if (S.mode === 'title') {
      const g = Track.guide(S.dist + CONFIG.ATTRACT.LOOK * speed, Game._g);
      Glider.steer(g.x, g.y, dt);
    } else if (S.mode === 'crash') {
      Game.fall(dt);
    } else {
      // results are up: the (hidden) glider drifts back to the safe line and takes the camera with it
      const g = Track.guide(S.dist, Game._g);
      Glider.steer(g.x, g.y, dt, 0.35);
    }

    // ---- what the glider meets
    if (play) {
      const hit = S.invuln > 0 ? null : Game.collide(prev);
      const near = Obstacles.nearMiss(Glider.x, Glider.y, prev, S.dist);
      if (hit) Game.hit(hit);
      else if (near && S.invuln <= 0) { S.near++; Game.award(CONFIG.SCORE.NEAR * S.mult, 'Close call', 'near'); Sfx.play('nearMiss'); }
    }
    if (S.mode === 'play' || S.mode === 'title') Game.collect(play);

    if (S.mode === 'play') {
      // distance is score too
      S.frac += speed * dt * CONFIG.SCORE.METRE * (S.boosting ? B.SCORE : 1);
      const whole = Math.floor(S.frac);
      S.score += whole; S.frac -= whole;

      const stage = Math.floor(S.dist / CONFIG.STAGE.LENGTH);
      if (stage > S.stage) Game.nextStage(stage);

      if (Glider.y < F.SKIM_Y && Track.height(Glider.x, S.dist) < 0) Fx.spray(Glider.x, S.dist, speed, dt);
    }
    Theme.streakGlow = S.mode === 'play' ? (S.mult - 1) / (CONFIG.SCORE.MULT_MAX - 1) : 0;
  },

  // Body and wing tips against the ground, then against spires and arches
  collide(prev) {
    const F = CONFIG.FLIGHT, x = Glider.x, y = Glider.y, s = Game.state.dist;
    if (y - F.RADIUS < Track.height(x, s)) return 'wall';
    if (y - F.WING_LIFT < Track.height(x - F.WING, s) || y - F.WING_LIFT < Track.height(x + F.WING, s)) return 'wall';
    return Obstacles.test(x, y, prev, s);
  },

  // While ghosting after a hit the glider cannot be hurt, but it must not fly inside the rock either:
  // it is nudged back toward the middle of the canyon until it is clear of the ground.
  slide() {
    const F = CONFIG.FLIGHT, s = Game.state.dist, c = Track.center(s);
    for (let i = 0; i < 30 && Glider.y - F.RADIUS - 0.4 < Track.height(Glider.x, s); i++) {
      Glider.x += Math.sign(c - Glider.x) * 0.5;
      Glider.vx = 0;
    }
  },

  // Damage from any source, rock or a missed ring: one hull point, the streak, the boost, and then `ghost`
  // seconds during which nothing can hurt the glider again.
  damage(ghost) {
    const S = Game.state;
    S.hull--;
    S.streak = 0; S.mult = 1;
    S.invuln = ghost;
    if (S.boosting) { S.boosting = false; Sfx.play('boostEnd'); }
    Fx.flash('hit');
    Hud.hullHit();
    if (S.hull <= 0) Game.crash();
  },

  // A collision: on top of the damage the glider is knocked back to the safe line and loses speed
  hit(kind) {
    const S = Game.state, H = CONFIG.HULL;
    S.recover = H.RECOVER; S.slow = H.SLOW_TIME;
    Fx.burst('hit', Glider.x, Glider.y, S.dist, S.speed);
    Fx.shakeBy(CONFIG.FX.HIT_SHAKE);
    Sfx.play(kind === 'wall' ? 'wallHit' : 'rockHit');
    Game.damage(H.INVULN);
  },

  // A ring went by untaken: that is damage too. While already ghosting only the streak is lost, so a ring
  // that could not be reached because of a knock into the rock a moment earlier does not cost a second hull
  // point. The ghosting after a miss itself is short (MISS_INVULN), so the next missed ring counts again.
  missed() {
    const S = Game.state;
    Sfx.play(S.mult > 1 ? 'streakLost' : 'ringMiss');
    if (S.invuln > 0) {
      if (S.mult > 1) Hud.pop('Streak lost', 'bad');
      S.streak = 0; S.mult = 1;
      return;
    }
    Hud.pop('Ring missed', 'bad');
    Fx.shakeBy(CONFIG.FX.MISS_SHAKE);
    Game.damage(CONFIG.HULL.MISS_INVULN);
  },

  crash() {
    const S = Game.state;
    S.mode = 'crash'; S.crashT = 0;
    Glider.vy = 7; Glider.vx *= 0.4;
    Fx.burst('crash', Glider.x, Glider.y, S.dist, S.speed);
    Fx.shakeBy(CONFIG.FX.CRASH_SHAKE);
    Sfx.play('crash');
  },

  // The glider tumbles down, trailing smoke, until the results come up
  fall(dt) {
    const S = Game.state;
    S.crashT += dt;
    Glider.vy -= 26 * dt;
    Glider.x += Glider.vx * dt; Glider.y += Glider.vy * dt;
    Glider.spin += 7.5 * dt;
    const ground = Math.max(Track.height(Glider.x, S.dist), 0) + 0.6;
    if (Glider.y < ground) {
      if (Glider.shown) { Fx.burst('hit', Glider.x, ground, S.dist, S.speed); Fx.shakeBy(0.8); Glider.shown = false; }
      Glider.y = ground; Glider.vy = 0;
    }
    if (Glider.shown) Fx.smoke(Glider.x, Glider.y, S.dist, S.speed);
    if (S.crashT >= CONFIG.HULL.CRASH_TIME) Game.finish();
  },

  finish() {
    const S = Game.state;
    S.mode = 'over';
    Glider.shown = false;
    const place = Results.record(S.level, { score: S.score, dist: Math.floor(S.dist), rings: S.rings, mult: S.bestMult, stage: S.stage + 1 });
    Hud.showOver(S, place);
    Sfx.play(place === 0 ? 'newRecord' : 'runOver');
  },

  nextStage(stage) {
    const S = Game.state, T = CONFIG.THEMES;
    S.stage = stage;
    S.themeIndex = (S.themeIndex + 1) % T.ORDER.length;
    Theme.set(T.ORDER[S.themeIndex], false);
    Game.award(CONFIG.SCORE.STAGE * stage, 'Stage clear', 'stage');
    Hud.banner(`Stage ${stage + 1}`, Theme.name(Theme.current));
    Sfx.play('stageEnter');
  },

  // Rings, motes and repairs. On the title screen the autopilot takes rings for show: no score, no sound.
  collect(play) {
    const S = Game.state, C = CONFIG.SCORE, B = CONFIG.BOOST, M = CONFIG.MOTES, x = Glider.x, y = Glider.y;

    for (const ring of Pickups.rings) {
      if (ring.state !== 'idle' || ring.s > S.dist) continue;
      const d = Math.hypot(x - ring.x, y - ring.y);
      if (d > ring.r + CONFIG.RINGS.GRACE) {
        Pickups.missRing(ring);
        if (play && S.mode === 'play') Game.missed();
        continue;
      }
      Pickups.popRing(ring);
      if (!play) continue;
      const perfect = d <= ring.r * C.PERFECT_FRAC;
      S.rings++; S.streak++;
      if (perfect) S.perfects++;
      const mult = Math.min(C.MULT_MAX, 1 + Math.floor(S.streak / C.STREAK_STEP));
      if (mult > S.mult) { Sfx.play('streakUp'); Hud.multUp(mult); }
      S.mult = mult; S.bestMult = Math.max(S.bestMult, mult);
      S.energy = Math.min(1, S.energy + (S.boosting ? B.RING_BOOSTING : B.RING));
      Game.award((C.RING + (perfect ? C.PERFECT : 0)) * mult, perfect ? 'Perfect' : 'Ring', perfect ? 'perfect' : 'ring');
      Fx.burst(perfect ? 'perfect' : 'ring', ring.x, ring.y, S.dist, S.speed);
      Sfx.play(perfect ? 'ringPerfect' : 'ringPass');
    }

    const motes = Pickups.motes;
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i], sRel = m.s - S.dist;
      if (sRel > 3 || sRel < -3) continue;
      const dx = m.x - x, dy = m.y - y;
      if (dx * dx + dy * dy > M.COLLECT * M.COLLECT) continue;
      motes.splice(i, 1);
      if (!play || S.mode !== 'play') continue;
      S.motes++;
      S.energy = Math.min(1, S.energy + (S.boosting ? B.MOTE_BOOSTING : B.MOTE));
      Game.award(C.MOTE * S.mult);
      Fx.burst('mote', x, y, S.dist, S.speed);
      Sfx.play('mote');
    }

    if (!play || S.mode !== 'play') return;              // a missed ring may just have ended the run
    const R = CONFIG.REPAIR;
    for (const r of Pickups.repairs) {
      if (r.taken || Math.abs(r.s - S.dist) > 3) continue;
      if (Math.hypot(r.x - x, r.y - y) > R.RADIUS) continue;
      r.taken = true;
      if (S.hull < S.hullMax) { S.hull++; Hud.pop('Hull repaired', 'repair'); }
      else Game.award(C.REPAIR, 'Bonus', 'repair');
      Fx.burst('repair', x, y, S.dist, S.speed);
      Fx.flash('good');
      Sfx.play('repair');
    }
  },
};
