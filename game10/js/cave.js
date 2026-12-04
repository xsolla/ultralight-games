// ============================================================================
// cave.js — the cave: its shape as functions of position, and the rock built from them.
//
// The cave lies along -z: a narrow entrance the camera stands in, a wide hall, a back wall with a passage in
// it. Around the centre line a wall point is given by an angle theta (0 = right wall, 90 degrees = ceiling,
// -90 degrees = floor) and its z:
//   shape(z)             the cross-section there (an ellipse) and how steeply the cave is closing
//   radius(theta, z)     distance from the centre to the wall: the ellipse with relief
//   floor(x, z)          height of the floor: swells, ledges, roughness
//   point(theta, z)      the wall point itself, or the floor point under it where the wall dips below the floor
//   normal(theta, z)     which way the rock faces there
//   inside(x, y, z)      is a point in the open air of the cave
//   zAt(k) / kAt(z)      k is the share of the way along the cave's surface, front to back. Where the cave
//                        closes (the back wall) a lot of surface shares a little z, so both the mesh and the
//                        crystals are spread by k, not by z.
// The crystals are placed against these functions (crystals.js); the meshes are the same functions sampled
// on jittered grids, so what is placed is what is drawn.
//
// What is built: the walls (a tube of rings), the floor (its own grid: it needs finer detail than the
// walls), stalactites and stalagmites, loose stones and boulders, and the plug: the rock that seals the
// passage, a separate mesh because it is the wall the finale will break.
//
// A cave is fully determined by its seed.
//
//   Cave.init()
//   Cave.reset(seed)     a new shape (nothing is built yet)
//   Cave.build()         the rock for that shape; call after Crystals.build, it keeps loose rock off them
//   Cave.crack(level, rgb) / breakPlug()     the finale: the plug's cracks glow, then it bursts
//   Cave.update(dt)
// ============================================================================

const Cave = {
  seed: 1,
  mat: null, mesh: null, plug: null, plugMat: null,
  prof: null,        // zs[i], len[i]: z and the surface length up to it, in even steps of z (reset)
  gate: null,        // the middle of the sealed passage
  burst: -1,         // seconds since the plug burst, -1 while it stands
  cracked: 0,        // how far its cracks glow, 0..1
  _v: null,
  _s: { hw: 1, hh: 1, cx: 0, cy: 0, steep: 0 }, _p: { x: 0, y: 0, z: 0, floor: false },
  _a: { x: 0, y: 0, z: 0, floor: false }, _b: { x: 0, y: 0, z: 0, floor: false },

  // A unit icosahedron: the seed of every loose stone
  ICO_V: (() => {
    const t = (1 + Math.sqrt(5)) / 2, k = 1 / Math.hypot(1, t);
    return [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
      .map(v => [v[0] * k, v[1] * k, v[2] * k]);
  })(),
  ICO_F: [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]],

  init() {
    Cave.mat = GLSL.rock(false);
    Cave.plugMat = GLSL.rock(true);
    Cave.mesh = new THREE.Mesh(new THREE.BufferGeometry(), Cave.mat);
    Cave.plug = new THREE.Mesh(new THREE.BufferGeometry(), Cave.plugMat);
    // the cave surrounds the camera: there is nothing to cull
    Cave.mesh.frustumCulled = false; Cave.plug.frustumCulled = false;
    Cave.gate = new THREE.Vector3(); Cave._v = new THREE.Vector3();
    Stage.scene.add(Cave.mesh, Cave.plug);
  },

  reset(seed) {
    const C = CONFIG.CAVE, N = 260, zs = new Float32Array(N + 1), len = new Float32Array(N + 1), sh = Cave._s;
    Cave.seed = seed | 0;
    let prev = 0;
    for (let i = 0; i <= N; i++) {
      zs[i] = Util.lerp(C.Z[0], C.Z[1], i / N);
      Cave.shape(zs[i], sh);
      len[i] = i ? len[i - 1] + Math.hypot(zs[i] - zs[i - 1], sh.hw - prev) : 0;
      prev = sh.hw;
    }
    Cave.prof = { zs, len, total: len[N] };
    Cave.shape(C.PLUG.Z, sh);
    Cave.gate.set(sh.cx, sh.cy, C.PLUG.Z);
  },

  zAt(k) {
    const P = Cave.prof, want = Util.clamp(k, 0, 1) * P.total;
    let lo = 0, hi = P.len.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (P.len[mid] <= want) lo = mid; else hi = mid; }
    const span = P.len[hi] - P.len[lo];
    return Util.lerp(P.zs[lo], P.zs[hi], span > 0 ? (want - P.len[lo]) / span : 0);
  },

  kAt(z) {
    const P = Cave.prof;
    let lo = 0, hi = P.zs.length - 1;                 // zs falls from front to back
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (P.zs[mid] >= z) lo = mid; else hi = mid; }
    const t = Util.clamp((z - P.zs[lo]) / (P.zs[hi] - P.zs[lo]), 0, 1);
    return Util.lerp(P.len[lo], P.len[hi], t) / P.total;
  },

  shape(z, out) {
    const C = CONFIG.CAVE, H = C.HALL, E = C.ENTRY, N = C.NECK;
    const e = Util.smoothstep(E.Z[0], E.Z[1], z), n = Util.smoothstep(N.Z[0], N.Z[1], z);
    const taper = 1 + (H.TAPER - 1) * Util.smoothstep(H.TAPER_Z[0], H.TAPER_Z[1], z);
    out.hw = Util.lerp(Util.lerp(H.HALF_W * taper, E.HALF_W, e), N.HALF_W, n);
    out.hh = Util.lerp(Util.lerp(H.HALF_H, E.HALF_H, e), N.HALF_H, n);
    out.cy = Util.lerp(Util.lerp(H.CY, E.CY, e), N.CY, n);
    // the centre line wanders, but not where the camera stands
    out.cx = C.MEANDER * (Util.noise1(z / C.MEANDER_LEN, Cave.seed + 31) * 2 - 1) * (1 - e);
    out.steep = 4 * n * (1 - n);                      // 1 in the middle of the back wall, 0 away from it
    return out;
  },

  // sh: the result of shape(z), when the caller already has it
  radius(theta, z, sh) {
    const C = CONFIG.CAVE, c = Math.cos(theta), s = Math.sin(theta);
    sh = sh || Cave.shape(z, Cave._s);
    const base = 1 / Math.sqrt((c / sh.hw) ** 2 + (s / sh.hh) ** 2);
    // noise is sampled on the unit circle so it closes around the cave
    const rough = Util.fbm3(c * C.ROUGH_FREQ[0], s * C.ROUGH_FREQ[0], z * C.ROUGH_FREQ[1], Cave.seed);
    const bulge = Util.noise3(c * C.BULGE_FREQ[0] + 9.1, s * C.BULGE_FREQ[0] + 3.7, z * C.BULGE_FREQ[1], Cave.seed + 101) * 2 - 1;
    return base * (1 + C.ROUGH * rough + C.BULGE * bulge);
  },

  floor(x, z) {
    const F = CONFIG.CAVE.FLOOR, seed = Cave.seed;
    const mound = (Util.noise2(x / F.MOUND_LEN, z / F.MOUND_LEN, seed + 5) * 2 - 1) * F.MOUND;
    // ledges: a slow noise cut into steps, so parts of the floor stand out as flat-topped shelves
    const t = Util.noise2(x / F.LEDGE_LEN + 40, z / F.LEDGE_LEN, seed + 9) * F.LEDGES, step = Math.floor(t);
    const ledge = ((step + Util.smoothstep(0.5 - F.LEDGE_EDGE, 0.5 + F.LEDGE_EDGE, t - step)) / F.LEDGES - 0.5) * F.LEDGE_H;
    const rough = (Util.noise2(x / F.ROUGH_LEN, z / F.ROUGH_LEN, seed + 13) * 2 - 1) * F.ROUGH;
    return mound + ledge + rough;
  },

  // out.floor tells whether the point lies on the floor
  point(theta, z, out) {
    const C = CONFIG.CAVE, sh = Cave.shape(z, Cave._s), r = Cave.radius(theta, z, sh);
    out.x = sh.cx + r * Math.cos(theta);
    out.y = sh.cy + r * Math.sin(theta);
    // where the cave closes, the wall faces along the cave, so its relief has to push along the cave too
    out.z = z + C.WALL_ROUGH * sh.steep * Util.fbm3(out.x * C.WALL_FREQ, out.y * C.WALL_FREQ, 3.3, Cave.seed + 211);
    const f = Cave.floor(out.x, out.z);
    out.floor = out.y < f;
    if (out.floor) out.y = f;
    return out;
  },

  // Unit vector pointing out of the rock into the cave, measured from the surface itself
  normal(theta, z, out) {
    const H = CONFIG.CAVE.HALL, p = Cave.point(theta, z, Cave._p), a = Cave.point(theta + 0.02, z, Cave._a), b = Cave.point(theta, z - 0.12, Cave._b);
    const ux = a.x - p.x, uy = a.y - p.y, uz = a.z - p.z, vx = b.x - p.x, vy = b.y - p.y, vz = b.z - p.z;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    // of the two directions, the one toward the middle of the hall
    const s = (-p.x * nx + (H.CY - p.y) * ny + (H.MID_Z - p.z) * nz < 0 ? -1 : 1) / l;
    out.x = nx * s; out.y = ny * s; out.z = nz * s;
    return out;
  },

  inside(x, y, z, margin = 0) {
    if (y < Cave.floor(x, z) + margin) return false;
    const sh = Cave.shape(z, Cave._s), dx = x - sh.cx, dy = y - sh.cy;
    return Math.hypot(dx, dy) < Cave.radius(Math.atan2(dy, dx), z, sh) - margin;
  },

  // ---- building -------------------------------------------------------------------------------------

  build() {
    const pos = [], rnd = Util.rng(Cave.seed ^ 0x51ed27);
    Cave.walls(pos);
    Cave.ground(pos);
    Cave.stalactites(pos, rnd);
    Cave.stalagmites(pos, rnd);
    Cave.stones(pos, rnd, CONFIG.CAVE.STONES);
    Cave.stones(pos, rnd, CONFIG.CAVE.BOULDERS);
    Cave.setGeometry(Cave.mesh, pos);
    Cave.buildPlug(rnd);
  },

  // A grid of points as triangles: every quad is cut along either diagonal, so the facets do not line up.
  // skip(i, j): leave that quad out.
  quads(pos, grid, rows, cols, wrap, seed, skip) {
    const at = (i, j) => (i * (wrap ? cols : cols + 1) + (wrap ? j % cols : j)) * 3;
    const tri = (a, b, c) => pos.push(grid[a], grid[a + 1], grid[a + 2], grid[b], grid[b + 1], grid[b + 2], grid[c], grid[c + 1], grid[c + 2]);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      if (skip && skip(i, j)) continue;
      const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j);
      if (Util.hash2(i, j, seed) < 0.5) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); }
    }
  },

  // The walls: rings spread evenly along the surface, every vertex nudged off the grid by a hash of its place
  walls(pos) {
    const C = CONFIG.CAVE, seed = Cave.seed, p = Cave._p, NZ = C.RINGS, NT = C.SEGMENTS, grid = new Float32Array((NZ + 1) * NT * 3);
    for (let i = 0; i <= NZ; i++) for (let j = 0; j < NT; j++) {
      const jk = i === 0 || i === NZ ? 0 : (Util.hash2(i, j, seed) - 0.5) * C.JITTER;
      const jt = (Util.hash2(j, i, seed + 77) - 0.5) * C.JITTER;
      Cave.point((j + jt) / NT * Util.TAU, Cave.zAt((i + jk) / NZ), p);
      const o = (i * NT + j) * 3;
      // under the floor the walls go on down, out of sight: the floor is drawn by its own mesh
      grid[o] = p.x; grid[o + 1] = p.floor ? p.y - C.FLOOR.SINK : p.y; grid[o + 2] = p.z;
    }
    Cave.quads(pos, grid, NZ, NT, true, seed + 3);
  },

  // The floor: a grid in x and z, left out where it would lie wholly behind the walls
  ground(pos) {
    const C = CONFIG.CAVE, F = C.FLOOR, seed = Cave.seed, sh = Cave._s;
    const nx = Math.round(2 * F.HALF_W / F.CELL), nz = Math.round((C.Z[0] - F.Z_BACK) / F.CELL), grid = new Float32Array((nx + 1) * (nz + 1) * 3);
    for (let i = 0; i <= nz; i++) for (let j = 0; j <= nx; j++) {
      const x = -F.HALF_W + (j + (Util.hash2(j, i, seed + 61) - 0.5) * C.JITTER) * F.CELL;
      const z = C.Z[0] - (i + (Util.hash2(i, j, seed + 67) - 0.5) * C.JITTER) * F.CELL;
      const o = (i * (nx + 1) + j) * 3;
      grid[o] = x; grid[o + 1] = Cave.floor(x, z); grid[o + 2] = z;
    }
    Cave.quads(pos, grid, nz, nx, false, seed + 71, (i, j) => {
      const o = (i * (nx + 1) + j) * 3;
      Cave.shape(grid[o + 2], sh);
      return Math.abs(grid[o] - sh.cx) > sh.hw * F.MARGIN + F.CELL;
    });
  },

  // A cone from a ring around (a) to the point b, the ring lying flat: it hangs or stands upright
  cone(pos, rnd, a, b, r, sides) {
    const rot = rnd() * Util.TAU, rad = [];
    for (let k = 0; k < sides; k++) rad[k] = r * (0.75 + 0.5 * rnd());
    for (let k = 0; k < sides; k++) {
      const a0 = rot + k / sides * Util.TAU, a1 = rot + (k + 1) / sides * Util.TAU, r0 = rad[k], r1 = rad[(k + 1) % sides];
      pos.push(a.x + Math.cos(a0) * r0, a.y, a.z + Math.sin(a0) * r0, a.x + Math.cos(a1) * r1, a.y, a.z + Math.sin(a1) * r1, b.x, b.y, b.z);
    }
  },

  stalactites(pos, rnd) {
    const K = CONFIG.CAVE.STALACTITES, p = Cave._p, a = Cave._a, b = Cave._b, k0 = Cave.kAt(K.Z[0]), k1 = Cave.kAt(K.Z[1]);
    for (let n = 0; n < K.COUNT; n++) {
      const theta = (90 + (rnd() * 2 - 1) * K.SPREAD) * Util.RAD, z = Cave.zAt(Util.lerp(k0, k1, rnd()));
      const len = Util.lerp(K.LEN[0], K.LEN[1], rnd() * rnd()), r = len * Util.lerp(K.RAD[0], K.RAD[1], rnd());
      Cave.point(theta, z, p);
      a.x = p.x; a.y = p.y + K.EMBED; a.z = p.z;                 // the open base is sunk into the rock
      b.x = p.x + (rnd() * 2 - 1) * K.LEAN * len; b.y = p.y - len; b.z = p.z + (rnd() * 2 - 1) * K.LEAN * len;
      if (p.floor || Crystals.hides(a, b)) continue;
      Cave.cone(pos, rnd, a, b, r, K.SIDES);
    }
  },

  // A random place on the floor of the hall, in out; false if it fell outside the walls
  spot(rnd, zRange, out) {
    const sh = Cave._s, z = Util.lerp(zRange[0], zRange[1], rnd());
    Cave.shape(z, sh);
    out.x = sh.cx + (rnd() * 2 - 1) * sh.hw; out.z = z; out.y = Cave.floor(out.x, z);
    return Cave.inside(out.x, out.y + 0.6, z, 0.5);
  },

  stalagmites(pos, rnd) {
    const K = CONFIG.CAVE.STALAGMITES, a = Cave._a, b = Cave._b;
    for (let n = 0; n < K.COUNT; n++) {
      const len = Util.lerp(K.LEN[0], K.LEN[1], rnd() * rnd()), r = len * Util.lerp(K.RAD[0], K.RAD[1], rnd());
      const ok = Cave.spot(rnd, K.Z, a);
      b.x = a.x + (rnd() * 2 - 1) * K.LEAN * len; b.y = a.y + len; b.z = a.z + (rnd() * 2 - 1) * K.LEAN * len;
      a.y -= K.EMBED;
      if (!ok || Crystals.near(a.x, a.y, a.z, r + 1.5) || Crystals.hides(a, b)) continue;
      Cave.cone(pos, rnd, a, b, r, K.SIDES);
    }
  },

  // Loose rock, K.COUNT of it scattered over the floor; with K.PILE each one has smaller ones lying against it
  stones(pos, rnd, K) {
    const a = Cave._a;
    for (let n = 0; n < K.COUNT; n++) {
      const r = Util.lerp(K.SIZE[0], K.SIZE[1], rnd() ** 3), ok = Cave.spot(rnd, K.Z, a), x = a.x, z = a.z;
      const pile = K.PILE ? K.PILE[0] + Math.floor(rnd() * (K.PILE[1] - K.PILE[0] + 1)) : 0;
      Cave.stone(pos, rnd, K, x, z, r, ok);
      for (let k = 0, az = rnd() * Util.TAU; k < pile; k++, az += 1.2 + rnd() * 2) {
        const d = r * (0.9 + 0.6 * rnd());
        Cave.stone(pos, rnd, K, x + Math.cos(az) * d, z + Math.sin(az) * d, r * (0.3 + 0.35 * rnd()), ok);
      }
    }
  },

  // One stone at (x, z): an icosahedron with every corner pushed in or out, stretched unevenly, flattened or
  // stood on end, leaned over and partly sunk into the floor. ok false: the numbers are drawn, nothing is built.
  stone(pos, rnd, K, x, z, r, ok) {
    const V = Cave.ICO_V, L = CONFIG.CAVE.LUMPY, a = Cave._a, b = Cave._b, pts = [];
    const squash = Util.lerp(K.SQUASH[0], K.SQUASH[1], rnd()), sx = 0.7 + 0.6 * rnd(), sz = 0.7 + 0.6 * rnd();
    const yaw = rnd() * Util.TAU, c = Math.cos(yaw), s = Math.sin(yaw), lean = (rnd() - 0.5) * 0.9, cl = Math.cos(lean), sl = Math.sin(lean);
    const y = Cave.floor(x, z);
    for (let i = 0; i < 12; i++) {
      const k = r * (1 - L / 2 + L * rnd()), px = V[i][0] * k * sx, py = V[i][1] * k * squash, pz = V[i][2] * k * sz;
      const qy = py * cl - pz * sl, qz = py * sl + pz * cl;
      pts.push([x + px * c + qz * s, y + r * squash * (1 - 2 * K.SINK) + qy, z - px * s + qz * c]);
    }
    a.x = x; a.y = y; a.z = z; b.x = x; b.y = y + 2 * r * squash; b.z = z;
    if (!ok || !Cave.inside(x, y + 0.6, z, 0.5) || Crystals.near(x, y, z, r + 1.2) || Crystals.hides(a, b)) return;
    for (const f of Cave.ICO_F) pos.push(...pts[f[0]], ...pts[f[1]], ...pts[f[2]]);
  },

  // The rock sealing the passage: a rough disc bulging toward the hall, wider than the passage so it closes it
  buildPlug(rnd) {
    const P = CONFIG.CAVE.PLUG, sh = Cave.shape(P.Z, Cave._s), pos = [];
    const rx = sh.hw * P.OVER, ry = sh.hh * P.OVER, cx = sh.cx, cy = sh.cy;
    const NR = P.RINGS, NS = P.SEGMENTS, pts = [[cx, cy, P.Z + P.BULGE]];
    for (let i = 1; i <= NR; i++) for (let j = 0; j < NS; j++) {
      const rr = i / NR, phi = (j + (rnd() - 0.5) * 0.5) / NS * Util.TAU;
      const x = cx + rx * rr * Math.cos(phi), y = cy + ry * rr * Math.sin(phi);
      pts.push([x, Math.max(y, Cave.floor(x, P.Z) - 1), P.Z + P.BULGE * (1 - rr * rr) + P.ROUGH * (rnd() * 2 - 1)]);
    }
    const at = (i, j) => i === 0 ? 0 : 1 + (i - 1) * NS + j % NS;
    const tri = (a, b, c) => pos.push(...pts[a], ...pts[b], ...pts[c]);
    for (let j = 0; j < NS; j++) tri(0, at(1, j), at(1, j + 1));
    for (let i = 1; i < NR; i++) for (let j = 0; j < NS; j++) {
      const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j);
      if (rnd() < 0.5) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); }
    }
    Cave.setGeometry(Cave.plug, pos, rnd);
    // whole again, and its pieces will fly toward the hall: away from a point behind it
    const u = Cave.plugMat.uniforms;
    u.uBurst.value = 0; u.uCrack.value = 0;
    u.uFrom.value.set(cx, cy, P.Z - CONFIG.FINALE.RUBBLE.FROM);
    u.uCrackCol.value.copy(GLSL.v3(CONFIG.FINALE.CRACK_COLOR).value);
    Cave.plug.visible = true;
    Cave.burst = -1; Cave.cracked = 0;
  },

  // pos: a flat list of triangles. Every triangle shows all three edges (aBary).
  // rnd: given, the triangles also get what they need to fly apart (GLSL.shards).
  setGeometry(mesh, pos, rnd) {
    const n = pos.length / 3, bary = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) bary[i * 3 + i % 3] = 1;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('aBary', new THREE.BufferAttribute(bary, 3));
    if (rnd) GLSL.shards(geo, rnd);
    mesh.geometry.dispose();
    mesh.geometry = geo;
  },

  // ---- the plug in the finale -------------------------------------------------------------------------

  // A light has struck it: its cracks glow up to `level` (0..1), tinted a little by that light
  crack(level, rgb) {
    Cave.cracked = level;
    Cave.plugMat.uniforms.uCrackCol.value.lerp(Cave._v.set(rgb[0], rgb[1], rgb[2]), 0.35);
  },

  // It bursts: its triangles fly into the hall, and the passage is open
  breakPlug() { Cave.burst = 0; },

  update(dt) {
    const u = Cave.plugMat.uniforms;
    u.uCrack.value = Util.damp(u.uCrack.value, Cave.burst >= 0 ? 0 : Cave.cracked, 10, dt);
    if (Cave.burst < 0) return;
    Cave.burst += dt;
    u.uBurst.value = Cave.burst;
    if (Cave.burst > CONFIG.FINALE.RUBBLE.LIFE) Cave.plug.visible = false;
  },
};
