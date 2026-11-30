// ============================================================================
// level.js — what the canyon is filled with. A streaming generator: as the glider advances it lays out
// rings, motes, spires, arches and repair crosses up to a point well beyond the haze, in order of distance,
// from one seeded generator per run.
//
// Fairness comes from the safe line (Track.guide). Rings and motes sit on it. Every obstacle is placed
// against it: a spire keeps DIFFICULTY.clear metres to its side, a high arch leaves room under itself and a
// low one leaves room over itself right where the line passes. So following the lights is always possible,
// and everything off the line is the player's own risk.
//
//   Level.reset(seed, diff, attract)
//   Level.extend(to)            generate everything up to distance `to`
// ============================================================================

const Level = {
  rand: null, diff: null, attract: false,
  nextRing: 0, lastRing: 0, nextSpire: 0, nextArch: 0, nextRepair: 0,
  _g: { x: 0, y: 0 },

  reset(seed, diff, attract) {
    const C = CONFIG;
    Level.rand = Util.rng(seed ^ 0x51ed27);
    Level.diff = diff; Level.attract = !!attract;
    Level.nextRing = C.RINGS.FIRST; Level.lastRing = 30;
    Level.nextSpire = C.SPIRES.FIRST; Level.nextArch = C.ARCHES.FIRST; Level.nextRepair = C.REPAIR.GAP;
  },

  // A [early, late] pair blended by how far the canyon has tightened
  ramp: (pair, s) => Util.lerp(pair[0], pair[1], Track.progress(s)),

  extend(to) {
    const rand = Level.rand, D = Level.diff, g = Level._g;
    const R = CONFIG.RINGS, M = CONFIG.MOTES, S = CONFIG.SPIRES, A = CONFIG.ARCHES, P = CONFIG.REPAIR, F = CONFIG.FLIGHT;

    // ---- arches first: spires keep away from them
    while (Level.nextArch < to) {
      const s = Level.nextArch, c = Track.center(s), half = Track.halfWidth(s);
      Track.guide(s, g);
      const t = Math.min(Math.abs((g.x - c) / half), 1.6), depth = Util.lerp(A.DEPTH[0], A.DEPTH[1], rand());
      if (g.y < A.SPLIT_Y) {
        // high arch, flown under: its underside sags toward the walls, so lift it by the sag at the line
        const yb0 = Math.max(g.y + A.HIGH_CLEAR + A.SAG * Math.pow(t, 2.2), A.HIGH_MIN);
        Obstacles.addArch(s, c, half, yb0, yb0 + Util.lerp(A.THICK[0], A.THICK[1], rand()), depth, rand);
      } else {
        // low bridge, flown over: its top rises toward the walls
        const yt0 = Math.min(g.y - A.LOW_CLEAR - A.BULGE * t * t, A.LOW_MAX);
        Obstacles.addArch(s, c, half, yt0 - A.LOW_THICK, yt0, depth, rand);
      }
      Level.nextArch += Level.ramp(D.archGap, s) * (0.7 + rand() * 0.6);
    }

    // ---- rings on the safe line, motes strung between them
    // The ring positions step by ringGap from RINGS.FIRST: the same grid the slalom turns sit on (Track.weave),
    // so on Normal and Hard consecutive rings are on opposite sides. The jitter moves a ring, not the grid.
    while (Level.nextRing < to) {
      const base = Level.nextRing, s = base + (rand() * 2 - 1) * R.JITTER;
      Track.guide(s, g);
      Pickups.addRing(s, g.x, g.y, D.ring);
      for (let m = Level.lastRing + M.EDGE; m <= s - M.EDGE; m += M.GAP) {
        Track.guide(m, g);
        const a = m / M.WAVE_LEN * Util.TAU;
        Pickups.addMote(m, g.x + Math.sin(a) * M.WAVE, g.y + Math.cos(a) * M.WAVE * 0.6);
      }
      Level.lastRing = s;
      Level.nextRing = base + Level.ramp(D.ringGap, base);
    }

    // ---- spires: rows scattered across the floor, never within `clear` of the safe line
    while (Level.nextSpire < to) {
      const s0 = Level.nextSpire, placed = [];
      const count = Math.max(1, Math.round(Level.ramp(S.ROW, s0) + rand() - 0.5));
      for (let i = 0; i < count; i++) {
        const s = s0 + rand() * S.SPREAD, r = Util.lerp(S.R[0], S.R[1], rand());
        if (Obstacles.archNear(s, S.ARCH_KEEPOUT)) continue;
        const c = Track.center(s), w = Track.halfWidth(s);
        Track.guide(s, g);
        for (let tries = 0; tries < 8; tries++) {
          const x = c + (rand() * 2 - 1) * (w - 1);
          if (Math.abs(x - g.x) < r + D.clear) continue;
          if (placed.some(q => Math.abs(q.x - x) < q.r + r + 7 && Math.abs(q.s - s) < 14)) continue;
          const top = rand() < S.SHORT_CHANCE ? Util.lerp(S.SHORT[0], S.SHORT[1], rand()) : Util.lerp(S.TALL[0], S.TALL[1], rand());
          Obstacles.addSpire(s, x, r, top, rand);
          placed.push({ x, r, s });
          break;
        }
      }
      Level.nextSpire += Level.ramp(D.spireGap, s0) * (0.75 + rand() * 0.5);
    }

    // ---- a repair cross now and then, a little off the line, only while the hull is damaged
    while (Level.nextRepair < to) {
      const s = Level.nextRepair, st = Game.state;
      if (!Level.attract && st.hull < st.hullMax && !Obstacles.archNear(s, 34)) {
        Track.guide(s, g);
        const side = Math.sign(Track.center(s) - g.x) || 1;
        Pickups.addRepair(s, g.x + side * P.SIDE, Util.clamp(g.y + 1.5, F.Y_MIN + 3, F.Y_MAX - 3));
      }
      Level.nextRepair += P.GAP * (0.8 + rand() * 0.5);
    }
  },
};
