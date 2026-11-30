// ============================================================================
// obstacles.js — the rock in your way: spires (columns standing in the canyon) and arches (stone bridges
// from wall to wall). Both are drawn with the terrain's rock shader, so their layers line up with the
// walls and they repaint with the theme.
//
// level.js decides where they go; this file owns their meshes and the collision maths.
//   spire: a cylinder of radius hitR up to height top. Go round it (or over a short one).
//   arch:  a beam across the whole canyon between yb(x) and yt(x). A high arch is flown under,
//          a low one over.
//
//   Obstacles.init() / reset()
//   Obstacles.addSpire(s, x, r, top, rand)
//   Obstacles.addArch(s, c, half, yb0, yt0, depth, rand)
//   Obstacles.update(dist)                      place the meshes, drop what is behind
//   Obstacles.test(x, y, s0, s1)                'spire' | 'arch' | null for the glider moving s0 -> s1
//   Obstacles.nearMiss(x, y, s0, s1)            true once per spire passed closely
//   Obstacles.archNear(s, range)                is there an arch within range of s (level.js)
// ============================================================================

const Obstacles = {
  spires: [], arches: [],
  spireGeos: [], spirePool: [],
  mat: null, group: null,

  init() {
    Obstacles.mat = GLSL.rock(true);
    Obstacles.group = new THREE.Group();
    Stage.scene.add(Obstacles.group);
    const rand = Util.rng(4242);
    for (let i = 0; i < CONFIG.SPIRES.VARIANTS; i++) Obstacles.spireGeos.push(Obstacles.makeSpire(rand));
  },

  // A hoodoo of unit height and roughly unit radius: flared base, narrow waist, a heavier cap
  makeSpire(rand) {
    const SEG = 7, LV = 9, pos = [], noise = [], idx = [];
    for (let l = 0; l <= LV; l++) {
      const t = l / LV;
      let rad = 1.3 - 0.55 * Util.smoothstep(0, 0.3, t) + 0.28 * Util.smoothstep(0.55, 0.82, t) - 0.5 * Util.smoothstep(0.88, 1, t);
      rad *= 0.88 + rand() * 0.24;
      const twist = rand() * 0.7, ox = (rand() - 0.5) * 0.25 * t, oz = (rand() - 0.5) * 0.25 * t;
      for (let k = 0; k < SEG; k++) {
        const a = k / SEG * Util.TAU + twist, rr = rad * (0.84 + rand() * 0.32);
        pos.push(Math.cos(a) * rr + ox, t, Math.sin(a) * rr + oz);
        noise.push(rand() * 2 - 1);
      }
    }
    const top = pos.length / 3;
    pos.push(0, 1.03, 0); noise.push(0);
    for (let l = 0; l < LV; l++) for (let k = 0; k < SEG; k++) {
      const a = l * SEG + k, b = l * SEG + (k + 1) % SEG, c = a + SEG, d = b + SEG;
      idx.push(a, c, b, b, c, d);
    }
    for (let k = 0; k < SEG; k++) idx.push(LV * SEG + k, top, LV * SEG + (k + 1) % SEG);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('aNoise', new THREE.BufferAttribute(new Float32Array(noise), 1));
    geo.setIndex(idx);
    return geo;
  },

  reset() {
    for (const sp of Obstacles.spires) { sp.mesh.visible = false; Obstacles.spirePool.push(sp.mesh); }
    for (const ar of Obstacles.arches) { Obstacles.group.remove(ar.mesh); ar.mesh.geometry.dispose(); }
    Obstacles.spires.length = 0; Obstacles.arches.length = 0;
  },

  addSpire(s, x, r, top, rand) {
    const S = CONFIG.SPIRES;
    let mesh = Obstacles.spirePool.pop();
    if (!mesh) { mesh = new THREE.Mesh(Obstacles.spireGeos[0], Obstacles.mat); mesh.frustumCulled = false; Obstacles.group.add(mesh); }
    mesh.geometry = Obstacles.spireGeos[rand() * Obstacles.spireGeos.length | 0];
    mesh.scale.set(r, top + S.SINK, r);
    mesh.position.set(x, -S.SINK, 0);
    mesh.rotation.y = rand() * Util.TAU;
    mesh.visible = true;
    Obstacles.spires.push({ s, x, r, top, hitR: r * 0.92, mesh, passed: false });
  },

  // Arch profile across the canyon. t = (x - c) / half: 0 in the middle, 1 at the foot of the walls.
  archBottom: (ar, x) => ar.yb0 - CONFIG.ARCHES.SAG * Math.pow(Math.min(Math.abs((x - ar.c) / ar.half), 1.6), 2.2),
  archTop(ar, x) { const t = Math.min(Math.abs((x - ar.c) / ar.half), 1.6); return ar.yt0 + ar.bulge * t * t; },

  addArch(s, c, half, yb0, yt0, depth, rand) {
    const A = CONFIG.ARCHES, ar = { s, c, half, yb0, yt0, depth, bulge: A.BULGE, mesh: null };
    const L = half + A.EMBED, n = A.SEGMENTS, pos = [], noise = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const x = c - L + 2 * L * i / n, t = Math.abs((x - c) / half);
      const d = depth * (0.85 + 0.45 * Math.min(t, 1.6) * Math.min(t, 1.6)) / 2;
      const yb = Obstacles.archBottom(ar, x), yt = Obstacles.archTop(ar, x);
      const j = () => (rand() - 0.5) * 1.1;
      pos.push(x + j(), yb + j() * 0.5, d + j(), x + j(), yt + j() * 0.6, d * 0.8 + j(), x + j(), yt + j() * 0.6, -d * 0.8 + j(), x + j(), yb + j() * 0.5, -d + j());
      for (let q = 0; q < 4; q++) noise.push(rand() * 2 - 1);
    }
    for (let i = 0; i < n; i++) for (let q = 0; q < 4; q++) {
      const a = i * 4 + q, b = i * 4 + (q + 1) % 4, e = a + 4, f = b + 4;
      idx.push(a, e, b, b, e, f);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('aNoise', new THREE.BufferAttribute(new Float32Array(noise), 1));
    geo.setIndex(idx);
    ar.mesh = new THREE.Mesh(geo, Obstacles.mat);
    ar.mesh.frustumCulled = false;
    Obstacles.group.add(ar.mesh);
    Obstacles.arches.push(ar);
    return ar;
  },

  archNear(s, range) { return Obstacles.arches.some(ar => Math.abs(ar.s - s) < range); },

  update(dist) {
    const spires = Obstacles.spires, arches = Obstacles.arches;
    for (let i = spires.length - 1; i >= 0; i--) {
      const sp = spires[i];
      if (sp.s < dist - 60) { sp.mesh.visible = false; Obstacles.spirePool.push(sp.mesh); spires.splice(i, 1); continue; }
      sp.mesh.position.z = -(sp.s - dist);
    }
    for (let i = arches.length - 1; i >= 0; i--) {
      const ar = arches[i];
      if (ar.s < dist - 60) { Obstacles.group.remove(ar.mesh); ar.mesh.geometry.dispose(); arches.splice(i, 1); continue; }
      ar.mesh.position.z = -(ar.s - dist);
    }
  },

  test(x, y, s0, s1) {
    const R = CONFIG.FLIGHT.RADIUS;
    for (const sp of Obstacles.spires) {
      if (sp.s < s0 - 12 || sp.s > s1 + 12 || y - R > sp.top) continue;
      const ds = sp.s < s0 ? s0 - sp.s : sp.s > s1 ? sp.s - s1 : 0, dx = x - sp.x, rr = sp.hitR + R * 1.6;
      if (dx * dx + ds * ds < rr * rr) return 'spire';
    }
    for (const ar of Obstacles.arches) {
      const half = ar.depth * 0.5;
      if (ar.s + half < s0 || ar.s - half > s1) continue;
      if (y + R > Obstacles.archBottom(ar, x) && y - R < Obstacles.archTop(ar, x)) return 'arch';
    }
    return null;
  },

  nearMiss(x, y, s0, s1) {
    let near = false;
    for (const sp of Obstacles.spires) {
      if (sp.passed || sp.s > s1) continue;
      sp.passed = true;
      if (sp.s > s0 - 4 && y < sp.top && Math.abs(x - sp.x) - sp.hitR < CONFIG.SPIRES.NEAR) near = true;
    }
    return near;
  },
};
