// ============================================================================
// crystals.js — the crystals of a cave: where they grow, their shape, and how brightly each one glows.
//
// A crystal has a colour, a voice and a shape. Its rank is the place of its voice among the cave's voices
// (0 is the lowest); the lowest voice is the biggest crystal. Every crystal of a cave gets a different
// shape (Crystals.TYPES): slender clusters, sprays of needles, stout columns, globes, pyramids, cut gems,
// scepters, cubes, crossed bars, roses of plates.
//
// Placement happens on screen, not in the cave: candidates are points of the rock seen through a fixed
// "design" camera (the rest pose at 9:16), kept only if the whole crystal is in view, clear of the walls
// and not pointing at the viewer, and the one farthest on screen from the crystals already placed wins. So
// every cave shows all its crystals, apart from each other, on any screen (stage.js keeps the 9:16 view
// inside any other). A crystal grows out of the rock along the rock's own normal, tilted at random.
//
// Shapes are built from one primitive, Crystals.solid: a column with any number of sides whose outline is
// a list of rings, closed at either end by a point or a flat cut. Their proportions are numbers in this
// file, next to the code that uses them, not in constants.js.
//
// The crystals are also the cave's only lights: update() writes their state into the shared uniforms
// (GLSL.U) that the rock and the dust read.
//
//   Crystals.init()
//   Crystals.build(n, seed)        the crystals of a new cave
//   Crystals.light(i, on)          lit for good (a note repeated correctly) or dark again
//   Crystals.charge(i, v)          v 0..1: light rising from the root while the right note is held
//   Crystals.sound(i, seconds)     shine and tremble for that long (the cave showing its melody)
//   Crystals.darken()              everything goes dark
//   Crystals.shatter(i)            it flies apart and leaves a light, which the finale then moves (c.pos, c.power)
//   Crystals.hides(a, b)           would rock along the segment a-b pass in front of a crystal (cave.js)
//   Crystals.near(x, y, z, d)      is a crystal rooted within d of the point (cave.js)
//   Crystals.update(dt)
// ============================================================================

const Crystals = {
  // { i, rank, type, color, base, axis, len, mid, tip, screen, dist, mesh, mat, halo, core, lit, litTo, fill, flash, ring,
  //   burst (seconds since it shattered, -1: whole), orb (it is a light now), pos, power, glow }
  list: [],
  group: null,
  cam: null,         // the design camera the crystals are placed for
  gate: null,        // the sealed passage as that camera sees it: { screen, dist }
  glowTex: null,
  _v: null,

  init() {
    const C = CONFIG.CAMERA;
    Crystals.group = new THREE.Group();
    Stage.scene.add(Crystals.group);
    Crystals.glowTex = Util.texture();
    Crystals._v = new THREE.Vector3();
    const cam = Crystals.cam = new THREE.PerspectiveCamera(C.FOV, C.BASE_ASPECT, C.NEAR, C.FAR);
    cam.position.set(C.POS[0], C.POS[1], C.POS[2]);
    cam.lookAt(C.LOOK[0], C.LOOK[1], C.LOOK[2]);
    cam.updateMatrixWorld();
  },

  clear() {
    for (const c of Crystals.list) {
      Crystals.group.remove(c.mesh, c.halo, c.core);
      c.mesh.geometry.dispose(); c.mat.dispose(); c.halo.material.dispose(); c.core.material.dispose();
    }
    Crystals.list.length = 0;
  },

  build(n, seed) {
    const K = CONFIG.CRYSTALS, U = GLSL.U, rnd = Util.rng(seed ^ 0x3c6ef3);
    Crystals.clear();
    Crystals.gate = { screen: Crystals.project(Cave.gate), dist: Cave.gate.distanceTo(Crystals.cam.position) };
    // which crystal gets which voice is random, and so is its shape: no two alike while the shapes last
    const ranks = Util.shuffle(Array.from({ length: n }, (_, i) => i), rnd);
    const types = Util.shuffle(Object.keys(Crystals.TYPES), rnd);
    const hue0 = rnd();
    for (let i = 0; i < n; i++) {
      const type = types[i % types.length];
      const sizeK = (n > 1 ? Util.lerp(K.PLACE.SIZE_RANK[0], K.PLACE.SIZE_RANK[1], ranks[i] / (n - 1)) : 1) * (Crystals.REACH[type] || 1);
      const spot = Crystals.place(rnd, sizeK, Crystals.UPRIGHT[type] || 1);
      const color = Util.hsl((hue0 + i / n + (rnd() * 2 - 1) * K.HUE_JITTER + 1) % 1, K.SAT, K.LIGHTNESS);
      Crystals.list.push(Crystals.make(i, ranks[i], type, color, spot, rnd));
    }
    U.uCount.value = n;
    for (const c of Crystals.list) {
      U.uCrysPos.value[c.i].copy(c.mid);
      U.uCrysBase.value[c.i].copy(c.base);
      U.uCrysCol.value[c.i].set(c.color[0], c.color[1], c.color[2]);
    }
    Crystals.update(0);
  },

  // ---- placement ------------------------------------------------------------------------------------

  // A point as the design camera sees it: x, y in -1..1 across the view, z < 1 in front of the camera
  project(v) { return v.clone().project(Crystals.cam); },

  framed(s) {
    const P = CONFIG.CRYSTALS.PLACE;
    if (s.x > P.CORNER[0] && s.y > P.CORNER[1]) return false;
    return Math.abs(s.x) <= P.FRAME_X && s.y >= P.FRAME_Y[0] && s.y <= P.FRAME_Y[1] && s.z < 1;
  },

  // Is the straight line from the camera to the point clear of the walls
  sees(pt) {
    const e = Crystals.cam.position, margin = CONFIG.CRYSTALS.PLACE.SIGHT;
    for (let k = 0.1; k < 0.95; k += 0.07) {
      if (!Cave.inside(Util.lerp(pt.x, e.x, k), Util.lerp(pt.y, e.y, k), Util.lerp(pt.z, e.z, k), margin)) return false;
    }
    return true;
  },

  // Best of many random points of the rock. If none passes the strict tests, the view tests alone decide;
  // if even that fails (it should not), the first candidate is used, so a cave always has all its crystals.
  // tiltK: share of the usual tilt this shape may take.
  place(rnd, sizeK, tiltK) {
    const P = CONFIG.CRYSTALS.PLACE, cam = Crystals.cam, asp = CONFIG.CAMERA.BASE_ASPECT;
    const k0 = Cave.kAt(P.Z[0]), k1 = Cave.kAt(P.Z[1]), p = { x: 0, y: 0, z: 0, floor: false }, n = { x: 0, y: 0, z: 0 };
    const gate = Crystals.gate.screen;
    let best = null, bestScore = -1, any = null;
    for (const strict of [true, false]) {
      for (let m = 0; m < P.TRIES; m++) {
        const theta = rnd() * Util.TAU, z = Cave.zAt(Util.lerp(k0, k1, rnd()));
        Cave.point(theta, z, p); Cave.normal(theta, z, n);
        const base = new THREE.Vector3(p.x, p.y, p.z);
        // it grows out of the rock: along the normal, tilted by a random angle in a random direction
        const axis = new THREE.Vector3(n.x, n.y, n.z), side = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
        side.addScaledVector(axis, -side.dot(axis)).normalize();
        const tilt = rnd() * P.TILT * tiltK * Util.RAD;
        axis.multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt)).normalize();
        const len = Math.min(base.distanceTo(cam.position) * P.SIZE * sizeK, P.MAX_LEN);
        const mid = base.clone().addScaledVector(axis, len * 0.5), tip = base.clone().addScaledVector(axis, len);
        const screen = [];
        for (let k = 0; k <= 4; k++) screen.push(Crystals.project(base.clone().addScaledVector(axis, len * k / 4)));
        const spot = { base, axis, len, mid, tip, screen, dist: mid.distanceTo(cam.position) };
        any = any || spot;

        const root = screen[0];
        if (Math.abs(root.x) > P.BASE_X || root.y < P.FRAME_Y[0] || root.y > P.FRAME_Y[1] || root.z >= 1) continue;
        if (!Crystals.framed(screen[2]) || !Crystals.framed(screen[4])) continue;
        // the passage stays free, in the cave and in the picture
        if (base.distanceTo(Cave.gate) < P.GATE_CLEAR || screen.some(s => Math.hypot((s.x - gate.x) * asp, s.y - gate.y) < P.GATE_VIEW)) continue;
        if (strict) {
          if (Math.abs(mid.clone().sub(cam.position).normalize().dot(axis)) > P.FACING) continue;
          if (!Crystals.sees(mid) || !Crystals.sees(tip)) continue;
        }
        let score = Crystals.list.length ? Infinity : rnd();
        for (const c of Crystals.list) for (const a of c.screen) for (const b of screen) score = Math.min(score, Math.hypot((a.x - b.x) * asp, a.y - b.y));
        if (score > bestScore) { bestScore = score; best = spot; }
      }
      if (best) break;
    }
    return best || any;
  },

  // The sealed passage counts too: nothing may stand in front of it either
  hides(a, b) {
    const keep = CONFIG.CAVE.KEEP_CLEAR, asp = CONFIG.CAMERA.BASE_ASPECT, cam = Crystals.cam, v = Crystals._v, gate = Crystals.gate;
    const close = s => Math.hypot((s.x - v.x) * asp, s.y - v.y) < keep;
    for (let k = 0; k <= 1; k += 0.25) {
      v.set(Util.lerp(a.x, b.x, k), Util.lerp(a.y, b.y, k), Util.lerp(a.z, b.z, k));
      const d = v.distanceTo(cam.position);
      v.project(cam);
      if (d < gate.dist && close(gate.screen)) return true;
      for (const c of Crystals.list) if (d < c.dist && c.screen.some(close)) return true;      // behind a crystal it hides nothing
    }
    return false;
  },

  near(x, y, z, d) {
    for (const c of Crystals.list) if (Math.hypot(c.base.x - x, c.base.y - y, c.base.z - z) < d) return true;
    return false;
  },

  make(i, rank, type, color, spot, rnd) {
    const E = spot.len * CONFIG.CRYSTALS.PLACE.EMBED, len = spot.len + E;
    const mat = GLSL.crystal(color, rnd() * 10, len);
    const mesh = new THREE.Mesh(Crystals.grow(type, rnd, len), mat);
    mesh.position.copy(spot.base).addScaledVector(spot.axis, -E);       // the root is sunk into the rock
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), spot.axis);
    // the soft glow around it. No depth test: like bloom, it spills over whatever is in front.
    const glow = tint => new THREE.Sprite(new THREE.SpriteMaterial({
      map: Crystals.glowTex, color: Util.color(tint), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false,
    }));
    const halo = glow(color), core = glow('#ffffff');      // the core shows only once the crystal is a light
    halo.position.copy(spot.mid); halo.renderOrder = 10;
    core.visible = false; core.renderOrder = 11;
    mat.uniforms.uFrom.value.copy(spot.mid);               // its pieces fly away from its middle
    Crystals.group.add(mesh, halo, core);
    return Object.assign(spot, { i, rank, type, color, mesh, mat, halo, core, lit: 0, litTo: 0, fill: 0, flash: 0, ring: 0,
      burst: -1, orb: false, pos: spot.mid.clone(), power: 0, glow: 0 });
  },

  // ---- shape ----------------------------------------------------------------------------------------
  // Everything here is in the crystal's own space: +y is its axis, y = 0 its root, len its height.

  // The geometry of a crystal of the given type, exactly len tall
  grow(type, rnd, len) {
    const o = { pos: [], bary: [], h: [], seed: [] };
    Crystals.TYPES[type](o, rnd, len);
    let top = 0;
    for (let i = 1; i < o.pos.length; i += 3) top = Math.max(top, o.pos[i]);
    for (let i = 0, k = len / top; i < o.pos.length; i++) o.pos[i] *= k;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
    geo.setAttribute('aBary', new THREE.Float32BufferAttribute(o.bary, 3));
    geo.setAttribute('aH', new THREE.Float32BufferAttribute(o.h, 1));
    geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(o.seed, 1));
    geo.computeVertexNormals();                            // not indexed, so every face gets its own flat normal
    GLSL.shards(geo, rnd);                                 // so it can shatter
    return geo;
  },

  // The one primitive. A column of s.sides sides, s.len tall, whose outline is s.rings: [height, radius]
  // pairs as shares of s.len and s.radius, root first. Each end is 'open' (hidden in the rock), an 'apex'
  // (a point, at the very end of the length) or a 'cap' (cut flat at its last ring).
  //   vary    corner-to-corner variation of the radius, so no two sides are alike
  //   squash  depth as a share of width (a plate is a column squashed thin)
  //   skew    how far a point may sit off the axis, in radii
  //   twist   radians the column turns from root to tip;  spin: where its first corner points (random if absent)
  // m: where the solid stands in the crystal (a Matrix4), or null. Appends triangles to o.
  // Vertex attributes: aH = share of the way up this solid; aSeed = one per corner, so every edge carries
  // its impulse at its own moment; aBary with the diagonals of the side faces and the spokes of the caps
  // hidden, so only true edges glow.
  solid(o, rnd, s, m) {
    const K = s.sides, v = Crystals._v, rot = s.spin == null ? rnd() * Util.TAU : s.spin, twist = s.twist || 0, squash = s.squash || 1;
    const corner = [], seeds = [];
    for (let k = 0; k < K; k++) { corner.push(1 + (rnd() - 0.5) * (s.vary || 0)); seeds.push(rnd()); }
    const tipSeed = rnd(), skew = () => (rnd() - 0.5) * (s.skew || 0) * s.radius;
    const rings = s.rings.map(([h, r]) => {
      const pts = [];
      for (let k = 0; k < K; k++) {
        const a = rot + k / K * Util.TAU + twist * h, rr = r * s.radius * corner[k];
        pts.push([Math.cos(a) * rr, h * s.len, Math.sin(a) * rr * squash, h]);
      }
      return pts;
    });

    // A vertex is [x, y, z, h]. at: its place in the triangle (0..2). hide: bits 0..2, set for each corner
    // whose opposite edge is not drawn.
    const put = (p, seed, at, hide) => {
      v.set(p[0], p[1], p[2]);
      if (m) v.applyMatrix4(m);
      o.pos.push(v.x, v.y, v.z); o.h.push(p[3]); o.seed.push(seed);
      for (let c = 0; c < 3; c++) o.bary.push(c === at || (hide >> c & 1) ? 1 : 0);
    };
    const tri = (a, sa, b, sb, c, sc, hide) => { put(a, sa, 0, hide); put(b, sb, 1, hide); put(c, sc, 2, hide); };

    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < K; k++) {
      const j = (k + 1) % K, A = rings[i], B = rings[i + 1];
      tri(A[k], seeds[k], A[j], seeds[j], B[j], seeds[j], 2);
      tri(A[k], seeds[k], B[j], seeds[j], B[k], seeds[k], 4);
    }
    for (const [end, ring, h] of [[s.bottom, rings[0], 0], [s.top, rings[rings.length - 1], 1]]) {
      if (end === 'open') continue;
      const p = end === 'apex' ? [skew(), h * s.len, skew(), h] : [0, ring[0][1], 0, ring[0][3]];
      for (let k = 0; k < K; k++) tri(ring[k], seeds[k], ring[(k + 1) % K], seeds[(k + 1) % K], p, tipSeed, end === 'apex' ? 0 : 3);
    }
  },

  // Where a solid stands: leaning by tiltDeg toward the direction az (an angle around the axis), its root
  // moved `out` that way and `up` along the axis, turned by `spin` about itself first
  pose(az, tiltDeg, out = 0, spin = 0, up = 0) {
    const m = new THREE.Matrix4().makeRotationAxis(Crystals._v.set(Math.cos(az), 0, Math.sin(az)), tiltDeg * Util.RAD);
    if (spin) m.multiply(new THREE.Matrix4().makeRotationY(spin));
    return m.setPosition(-Math.sin(az) * out, up, Math.cos(az) * out);
  },

  // The same lean, but placed by its middle: a solid 2 x half long with its centre at (x, y, z)
  centred(az, tiltDeg, x, y, z, half, spin = 0) {
    const m = Crystals.pose(az, tiltDeg, 0, spin), c = new THREE.Vector3(0, half, 0).applyMatrix4(m);
    return m.setPosition(x - c.x, y - c.y, z - c.z);
  },

  span: rnd => (a, b) => a + (b - a) * rnd(),
  pick: (rnd, list) => list[rnd() * list.length | 0],

  // A slender pointed column: the classic crystal
  spike(rnd, len, radius) {
    return { sides: 6, len, radius, vary: 0.36, squash: 0.72 + 0.28 * rnd(), skew: 0.5,
      rings: [[0, 1], [0.84 - 0.14 * rnd(), 0.6 + 0.26 * rnd()]], bottom: 'open', top: 'apex' };
  },

  // A faceted ball of radius r centred at (x, y, z)
  globe(o, rnd, r, x, y, z) {
    const sides = 6 + (rnd() * 4 | 0), lats = 3 + (rnd() * 3 | 0), rings = [];
    for (let i = 1; i <= lats; i++) { const phi = Math.PI * i / (lats + 1); rings.push([(1 - Math.cos(phi)) / 2, Math.sin(phi)]); }
    Crystals.solid(o, rnd, { sides, len: 2 * r, radius: r, vary: 0.12, skew: 0.15, rings, bottom: 'apex', top: 'apex' },
      Crystals.centred(rnd() * Util.TAU, rnd() * 40, x, y, z, r));
  },

  // A cube of side a centred at (x, y, z)
  cube(o, rnd, a, x, y, z, tiltDeg) {
    Crystals.solid(o, rnd, { sides: 4, len: a, radius: a * Math.SQRT1_2, vary: 0.05, rings: [[0, 1], [1, 1]], bottom: 'cap', top: 'cap' },
      Crystals.centred(rnd() * Util.TAU, tiltDeg, x, y, z, a / 2, rnd() * Util.TAU));
  },

  // A few small spikes around the root, for shapes that would otherwise stand on nothing
  bed(o, rnd, L, count, reach) {
    const R = Crystals.span(rnd);
    for (let k = 0, az = rnd() * Util.TAU; k < count; k++, az += Util.TAU / count * R(0.7, 1.3)) {
      Crystals.solid(o, rnd, Crystals.spike(rnd, L * R(0.14, 0.28), L * R(0.025, 0.045)), Crystals.pose(az, R(15, 55), reach));
    }
  },

  // Broad shapes look toppled when they lean far: the share of PLACE.TILT each may take (1 if not listed)
  UPRIGHT: { pyramid: 0.4, globes: 0.5, pillar: 0.6, cubes: 0.7, diamond: 0.7 },
  // A thin shape of the same length looks smaller than a bulky one: how much longer or shorter each is made
  REACH: { spray: 1.15, cluster: 1.1, twin: 1.15, scepter: 1.25, rose: 1.05, globes: 0.92, cubes: 0.92 },

  // Each type: (o, rnd, L) appends the solids of one crystal about L tall (grow() makes it exact).
  // Angles in degrees. All numbers are shares of L unless they are counts or angles.
  TYPES: {
    // slender pointed columns: a tall one and shorter ones leaning out of its root
    cluster(o, rnd, L) {
      const R = Crystals.span(rnd), rad = L * R(0.1, 0.15), n = 2 + (rnd() * 3 | 0);
      Crystals.solid(o, rnd, Crystals.spike(rnd, L, rad), null);
      for (let k = 0, az = rnd() * Util.TAU; k < n; k++, az += Util.TAU / n * R(0.7, 1.3)) {
        Crystals.solid(o, rnd, Crystals.spike(rnd, L * R(0.34, 0.66), rad * R(0.5, 0.8)), Crystals.pose(az, R(18, 50), rad * 0.55));
      }
    },

    // a burst of thin needles
    spray(o, rnd, L) {
      const R = Crystals.span(rnd), n = 6 + (rnd() * 5 | 0);
      Crystals.solid(o, rnd, Crystals.spike(rnd, L, L * R(0.05, 0.07)), Crystals.pose(rnd() * Util.TAU, R(0, 10)));
      for (let k = 0, az = rnd() * Util.TAU; k < n; k++, az += Util.TAU / n * R(0.7, 1.3)) {
        Crystals.solid(o, rnd, Crystals.spike(rnd, L * R(0.45, 0.95), L * R(0.04, 0.065)), Crystals.pose(az, R(18, 62), L * 0.03));
      }
    },

    // a stout column with a blunt point or a flat cut top, sometimes with shorter ones beside it
    pillar(o, rnd, L) {
      const R = Crystals.span(rnd), sides = Crystals.pick(rnd, [4, 5, 6, 6, 8]), rad = L * R(0.2, 0.28), flat = rnd() < 0.45;
      const column = (len, radius) => ({ sides, len, radius, vary: 0.2, squash: R(0.8, 1), skew: 0.6, twist: R(-0.5, 0.5),
        rings: flat ? [[0, 1.06], [R(0.7, 0.86), 1], [1, R(0.5, 0.75)]] : [[0, 1.06], [R(0.68, 0.84), 1]], bottom: 'open', top: flat ? 'cap' : 'apex' });
      Crystals.solid(o, rnd, column(L, rad), null);
      for (let k = rnd() * 3 | 0, az = rnd() * Util.TAU; k > 0; k--, az += R(1.6, 3)) {
        Crystals.solid(o, rnd, column(L * R(0.35, 0.6), rad * R(0.55, 0.8)), Crystals.pose(az, R(10, 30), rad * 0.9));
      }
    },

    // grape-like: one big faceted globe on a foot, smaller ones crowding around it
    globes(o, rnd, L) {
      const R = Crystals.span(rnd), big = L * R(0.33, 0.41);
      Crystals.solid(o, rnd, { sides: 6, len: L - big * 1.4, radius: big * 0.62, vary: 0.3, rings: [[0, 1.25], [1, 0.7]], bottom: 'open', top: 'cap' }, null);
      Crystals.globe(o, rnd, big, 0, L - big, 0);
      for (let k = 2 + (rnd() * 3 | 0), az = rnd() * Util.TAU; k > 0; k--, az += R(1.3, 2.4)) {
        const r = big * R(0.4, 0.68), d = big * R(0.75, 1.05);
        Crystals.globe(o, rnd, r, Math.cos(az) * d, r * R(0.5, 1.4), Math.sin(az) * d);
      }
    },

    // a broad pyramid, plain or stepped, with little ones at its foot
    pyramid(o, rnd, L) {
      const R = Crystals.span(rnd), sides = Crystals.pick(rnd, [3, 4, 4, 5, 6]), rad = L * R(0.32, 0.44), step = R(0.3, 0.45), in1 = R(0.62, 0.74);
      Crystals.solid(o, rnd, { sides, len: L, radius: rad, vary: 0.12, squash: R(0.85, 1), skew: 0.5,
        rings: rnd() < 0.4 ? [[0, 1], [step, in1], [step, in1 * 0.72]] : [[0, 1]], bottom: 'open', top: 'apex' }, null);
      for (let k = 1 + (rnd() * 3 | 0), az = rnd() * Util.TAU; k > 0; k--, az += R(1.4, 2.6)) {
        Crystals.solid(o, rnd, { sides, len: L * R(0.25, 0.45), radius: rad * R(0.3, 0.5), vary: 0.12, skew: 0.5, rings: [[0, 1]], bottom: 'open', top: 'apex' },
          Crystals.pose(az, R(0, 22), rad * R(0.85, 1.15)));
      }
    },

    // a cut gem standing on its point: two pyramids base to base, or with the top cut flat
    diamond(o, rnd, L) {
      const R = Crystals.span(rnd), sides = Crystals.pick(rnd, [4, 6, 8, 8]), rad = L * R(0.26, 0.36), cut = rnd() < 0.55, girdle = cut ? R(0.52, 0.66) : R(0.3, 0.52);
      Crystals.solid(o, rnd, { sides, len: L, radius: rad, vary: 0.06, squash: R(0.88, 1), skew: 0.25,
        rings: cut ? [[girdle, 1], [girdle + 0.05, 1], [1, R(0.48, 0.62)]] : [[girdle, 1]], bottom: 'apex', top: cut ? 'cap' : 'apex' },
        Crystals.pose(rnd() * Util.TAU, R(0, 18)));
      Crystals.bed(o, rnd, L, 3 + (rnd() * 3 | 0), L * 0.03);
    },

    // a thin stem carrying a thick pointed head
    scepter(o, rnd, L) {
      const R = Crystals.span(rnd), neck = R(0.42, 0.56);
      Crystals.solid(o, rnd, { sides: 6, len: L, radius: L * R(0.17, 0.23), vary: 0.25, squash: R(0.8, 1), skew: 0.5,
        rings: [[0, 0.5], [neck, 0.4], [neck + R(0.05, 0.1), 1], [R(0.8, 0.88), 0.9]], bottom: 'open', top: 'apex' }, Crystals.pose(rnd() * Util.TAU, R(0, 14)));
      Crystals.bed(o, rnd, L, 1 + (rnd() * 3 | 0), L * 0.04);
    },

    // cubes grown into one another, biggest at the root
    cubes(o, rnd, L) {
      const R = Crystals.span(rnd), side = L * R(0.34, 0.46);
      Crystals.cube(o, rnd, side, 0, side * 0.42, 0, R(0, 25));
      for (let k = 2 + (rnd() * 3 | 0), y = side * 0.75; k > 0; k--) {
        const a = side * R(0.45, 0.9), d = side * R(0.15, 0.45), az = rnd() * Util.TAU;
        Crystals.cube(o, rnd, a, Math.cos(az) * d, y + a * 0.3, Math.sin(az) * d, R(0, 42));
        y += a * R(0.45, 0.8);
      }
    },

    // two or three bars grown through one another
    twin(o, rnd, L) {
      const R = Crystals.span(rnd), n = 2 + (rnd() * 2 | 0), rad = L * R(0.075, 0.105);
      for (let k = 0, az = rnd() * Util.TAU; k < n; k++, az += Util.TAU / n * R(0.7, 1.3)) {
        const len = L * R(0.9, 1.15);
        Crystals.solid(o, rnd, { sides: 6, len, radius: rad * R(0.8, 1.1), vary: 0.25, squash: R(0.75, 1), skew: 0.4, rings: [[R(0.12, 0.2), 1], [R(0.8, 0.88), R(0.85, 1)]], bottom: 'apex', top: 'apex' },
          Crystals.centred(az, k === 0 ? R(0, 14) : R(34, 68), 0, L * 0.5, 0, len / 2));
      }
    },

    // thin plates fanned out like the petals of a rose, their flat sides facing outward
    rose(o, rnd, L) {
      const R = Crystals.span(rnd), n = 5 + (rnd() * 4 | 0), wide = L * R(0.2, 0.3);
      for (let k = 0, az = rnd() * Util.TAU; k < n; k++, az += Util.TAU / n * R(0.75, 1.25)) {
        Crystals.solid(o, rnd, { sides: 4, len: L * (k === 0 ? 1 : R(0.5, 0.9)), radius: wide * R(0.7, 1), vary: 0.15, squash: R(0.16, 0.28), skew: 0.3, spin: 0,
          rings: [[0, 0.7], [R(0.5, 0.72), 1]], bottom: 'open', top: 'apex' }, Crystals.pose(az, k === 0 ? R(0, 10) : R(18, 55), wide * 0.2, -az));
      }
    },
  },

  // ---- glow -----------------------------------------------------------------------------------------

  light(i, on) { Crystals.list[i].litTo = on ? 1 : 0; },
  charge(i, v) { Crystals.list[i].fill = v; },
  sound(i, seconds) { Crystals.list[i].ring = seconds; },
  darken() { for (const c of Crystals.list) { c.litTo = 0; c.fill = 0; c.ring = 0; } },

  // The crystal flies apart and leaves a light in its place. From now on the light is c.pos (move it to
  // make it fly) and c.power (1 shining, 0 gone); the crystal's slot among the cave's lights follows it.
  shatter(i) {
    const c = Crystals.list[i];
    c.burst = 0; c.orb = true; c.power = 1;
    c.pos.copy(c.mid);
    c.core.visible = true;
  },

  update(dt) {
    const K = CONFIG.CRYSTALS, G = K.GLOW, H = K.HALO, O = CONFIG.ORB, U = GLSL.U;
    Crystals.t = (Crystals.t || 0) + dt;
    for (const c of Crystals.list) {
      c.ring = Math.max(0, c.ring - dt);
      const flashTo = c.ring > 0 ? 1 : 0;
      // like a struck glass: it flares at once and fades slowly
      c.flash = Util.damp(c.flash, flashTo, flashTo > c.flash ? G.ATTACK : G.RELEASE, dt);
      c.lit = Util.damp(c.lit, c.litTo, c.litTo > c.lit ? G.LIT_RATE : G.DARK_RATE, dt);

      const u = c.mat.uniforms;
      u.uLit.value = c.lit; u.uFill.value = c.fill; u.uFlash.value = c.flash;

      if (c.orb) {
        // its pieces are in the air for a while, then the mesh is put away
        c.burst += dt;
        u.uBurst.value = Math.max(c.burst, 0.0001);
        if (c.burst > CONFIG.FINALE.SHARDS.LIFE) c.mesh.visible = false;
        // the light: where it is and how bright
        c.glow = Util.damp(c.glow, c.power, O.RATE, dt);
        const beat = 1 + O.PULSE * Math.sin(Crystals.t * O.PULSE_RATE + c.i * 1.7);
        U.uCrysPos.value[c.i].copy(c.pos); U.uCrysBase.value[c.i].copy(c.pos);
        U.uCrysLit.value[c.i] = c.glow * O.LIGHT; U.uCrysWeb.value[c.i] = c.glow * O.WEB;
        c.halo.position.copy(c.pos); c.core.position.copy(c.pos);
        c.halo.scale.setScalar(O.SIZE * beat * (0.4 + 0.6 * c.glow)); c.core.scale.setScalar(O.CORE * beat * c.glow);
        c.halo.material.opacity = O.ALPHA * c.glow; c.core.material.opacity = c.glow;
        continue;
      }

      const glow = Math.min(1.5, Math.max(c.lit, c.fill * 0.6) + c.flash), k = Math.min(1, glow);
      U.uCrysLit.value[c.i] = K.LIGHT.IDLE + glow * K.LIGHT.LIT;
      U.uCrysWeb.value[c.i] = K.WEB.IDLE + glow * K.WEB.LIT;
      const size = c.len * Util.lerp(H.SIZE[0], H.SIZE[1], k);
      c.halo.scale.set(size, size, 1);
      c.halo.material.opacity = Util.lerp(H.ALPHA[0], H.ALPHA[1], k);
    }
  },
};
