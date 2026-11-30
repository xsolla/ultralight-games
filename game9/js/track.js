// ============================================================================
// track.js — the canyon as pure functions of the distance s (and a seed): where the floor is, how wide it
// is, how high the ground is at any point, and where the safe line runs. No state besides the seed, no
// three.js. Terrain meshes (terrain.js), collisions (game.js) and the level generator (level.js) all ask
// the same functions, so what is drawn is what you hit.
//
// Cross-section at a given s, by distance d from the floor centre:
//
//     river bed  |  sand bank  |  wall: terraces rising over WALL_RUN  |  rim, plateau, far peaks
//     d < rw        rw .. w       w .. w + WALL_RUN                       beyond
//
//   Track.reset(seed, diff)
//   Track.progress(s)            0..1: how far the canyon has tightened
//   Track.center(s)              floor centre (it wanders inside the flight range)
//   Track.halfWidth(s)           floor half-width
//   Track.row(s, out)            everything that depends on s only (one call per row of vertices)
//   Track.heightAt(x, s, row)    ground height, given a row
//   Track.height(x, s)           the same in one call
//   Track.guide(s, out)          the safe line { x, y }
//
// The safe line is where the rings and motes go, so its shape is how much steering a run demands. It is
// per difficulty (CONFIG.DIFFICULTY): a slow sideways drift on Easy; on Normal and Hard a slalom is mixed
// in, with one turn at every ring on alternating sides of the canyon (Track.weave).
// ============================================================================

const Track = {
  seed: 1,
  diff: null,
  widthBias: 0,
  _row: { c: 0, w: 0, rw0: 0, rw1: 0, rim0: 0, rim1: 0 },

  reset(seed, diff) {
    Track.seed = seed | 0;
    Track.diff = diff || CONFIG.DIFFICULTY[CONFIG.DIFFICULTY.DEFAULT];
    Track.widthBias = Track.diff.width;
  },

  progress: s => 1 - Math.exp(-Math.max(0, s) / CONFIG.CANYON.PROGRESS),

  center(s) {
    const C = CONFIG.CANYON;
    return (Util.noise1(s / C.MEANDER_LEN, Track.seed + 1) * 2 - 1) * C.MEANDER * Util.smoothstep(C.MEANDER_FROM[0], C.MEANDER_FROM[1], s);
  },

  halfWidth(s) {
    const C = CONFIG.CANYON;
    let w = Util.lerp(C.WIDTH_START, C.WIDTH_END, Track.progress(s)) + Track.widthBias;
    w += (Util.noise1(s / C.WIDTH_LEN, Track.seed + 2) * 2 - 1) * C.WIDTH_NOISE;
    w -= C.PINCH * Util.smoothstep(C.PINCH_AT, 0.92, Util.noise1(s / C.PINCH_LEN, Track.seed + 3)) * Util.smoothstep(300, 700, s);
    return Math.max(C.WIDTH_MIN, w);
  },

  row(s, out) {
    const C = CONFIG.CANYON, seed = Track.seed;
    out.c = Track.center(s);
    out.w = Track.halfWidth(s);
    const rw = out.w * C.RIVER_FRAC;
    out.rw0 = rw + (Util.noise1(s / 90, seed + 5) - 0.5) * C.RIVER_WOBBLE;
    out.rw1 = rw + (Util.noise1(s / 90 + 31.7, seed + 5) - 0.5) * C.RIVER_WOBBLE;
    out.rim0 = C.RIM_H + (Util.noise1(s / C.RIM_LEN, seed + 13) * 2 - 1) * C.RIM_VAR;
    out.rim1 = C.RIM_H + (Util.noise1(s / C.RIM_LEN + 53.1, seed + 13) * 2 - 1) * C.RIM_VAR;
    return out;
  },

  heightAt(x, s, row) {
    const C = CONFIG.CANYON, seed = Track.seed;
    const dx = x - row.c, d = Math.abs(dx), right = dx >= 0;
    const rw = right ? row.rw1 : row.rw0;

    // floor: a shallow bed under the river, sand banks either side
    let h = C.BANK_H * Util.smoothstep(rw - 2, rw + 7, d) - C.RIVER_DEPTH * (1 - Util.smoothstep(0, rw, d));

    // u: 0 at the foot of the wall, 1 at the rim
    const u = (d - row.w) / C.WALL_RUN + (Util.noise2(x / C.WARP_LEN, s / C.WARP_LEN, seed + 7) - 0.5) * C.WALL_WARP;
    if (u <= 0) return h;

    const rim = right ? row.rim1 : row.rim0;
    if (u < 1) {
      // terraces: a steep riser, then a ledge that slopes gently up to the next one
      const v = u * C.TERRACES, i = Math.floor(v), f = v - i;
      h += rim * (i + (1 - C.LEDGE_SLOPE) * Util.smoothstep(0, C.RISER, f) + C.LEDGE_SLOPE * f) / C.TERRACES;
    } else {
      h += rim + (Util.noise2(x / C.PLATEAU_LEN, s / C.PLATEAU_LEN, seed + 8) - 0.5) * C.PLATEAU_VAR * Math.min(1, (u - 1) * 4);
      const far = Util.smoothstep(C.PEAK_FROM[0], C.PEAK_FROM[1], u);
      if (far > 0) {
        const r = 1 - Math.abs(Util.noise2(x / C.PEAK_LEN, s / C.PEAK_LEN, seed + 9) * 2 - 1);      // ridged
        h += far * r * r * C.PEAK_H;
      }
    }
    return h + (Util.noise2(x / C.ROUGH_LEN, s / C.ROUGH_LEN, seed + 11) - 0.5) * C.ROUGH * Math.min(1, u * 8);
  },

  height(x, s) { return Track.heightAt(x, s, Track.row(s, Track._row)); },

  // The slalom, -1..1: turning points on a grid of one per ring (the rings are laid on the same grid,
  // level.js), alternating sides, each WEAVE_MIN..100% of the way out, eased from one to the next.
  weave(s) {
    const G = CONFIG.GUIDE, u = (s - CONFIG.RINGS.FIRST) / Track.diff.ringGap[0];
    const i = Math.floor(u), f = u - i, t = f * f * (3 - 2 * f), first = (Track.seed & 1) ? 1 : -1;
    const at = j => ((j & 1) ? -first : first) * (G.WEAVE_MIN + (1 - G.WEAVE_MIN) * Util.hash2(j, 3, Track.seed + 22));
    const a = at(i);
    return a + (at(i + 1) - a) * t;
  },

  guide(s, out) {
    const G = CONFIG.GUIDE, D = Track.diff;
    const sway = Util.lerp(D.sway[0], D.sway[1], Track.progress(s)) * Util.smoothstep(60, 400, s);
    let k = Util.noise1(s / G.LEN_X, Track.seed + 20) * 2 - 1;                     // slow drift
    if (D.weave > 0) k = k * (1 - D.weave) + Track.weave(s) * D.weave;             // slalom
    out.x = Track.center(s) + k * Math.max(0, Track.halfWidth(s) - G.MARGIN) * sway;
    const n = Util.gain(Util.noise1(s / D.lenY, Track.seed + 21), D.climb);
    out.y = Util.lerp(G.Y[0], G.Y[1], Util.lerp(0.45, n, Util.smoothstep(40, 300, s)));
    return out;
  },
};
