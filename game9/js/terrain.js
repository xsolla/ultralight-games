// ============================================================================
// terrain.js — the canyon you see: a pool of chunks, each a strip CHUNK_LEN metres long holding the rock
// mesh, the river sheet and a handful of instanced trees. As the glider advances, chunks that fall behind
// are rebuilt further ahead (one per frame), so the canyon is endless and nothing is allocated mid-run.
//
// A chunk's vertices are stored relative to its own start; only group.position.z changes each frame
// (world z = -(s - dist): the glider stays at the origin and the world slides past it). The turns are added
// later by the vertex shader (bend.js), which is why frustum culling is off for everything here.
//
// The grid: even 4 m columns across the canyon, widening steps out to the far peaks; every vertex is
// jittered by a hash of its global column and row, so the grid does not show and neighbouring chunks
// share their seam vertices exactly.
//
//   Terrain.init()         geometry, materials and the pool
//   Terrain.reset()        a new canyon (new seed in Track): rebuild everything on the next update
//   Terrain.update(dist)   recycle and place chunks
// ============================================================================

const Terrain = {
  xs: [], spacing: [], waterCols: [],
  chunks: [], map: new Map(),
  rockMat: null, waterMat: null, treeMat: null, treeGeo: null,
  rockIndex: null, waterIndex: null,
  rebuildAll: true,
  _row: { c: 0, w: 0, rw0: 0, rw1: 0, rim0: 0, rim1: 0 },
  _m: null, _q: null, _p: null, _s: null, _e: null,

  init() {
    const W = CONFIG.WORLD;

    const xs = [];
    for (let x = -W.X_FINE; x <= W.X_FINE + 1e-6; x += W.X_STEP) xs.push(x);
    let edge = W.X_FINE;
    for (const step of W.X_FAR) { edge += step; xs.push(edge); xs.unshift(-edge); }
    Terrain.xs = xs;
    Terrain.spacing = xs.map((v, i) => Math.min(i > 0 ? v - xs[i - 1] : Infinity, i < xs.length - 1 ? xs[i + 1] - v : Infinity));
    Terrain.waterCols = xs.map((v, i) => i).filter(i => Math.abs(xs[i]) <= W.WATER_HALF);

    const nz = W.ROWS + 1;
    Terrain.rockIndex = Terrain.gridIndex(xs.length, nz);
    Terrain.waterIndex = Terrain.gridIndex(Terrain.waterCols.length, nz);

    Terrain.rockMat = GLSL.rock(false);
    Terrain.waterMat = GLSL.water();
    Terrain.treeMat = GLSL.tree();
    Terrain.treeGeo = Terrain.makeTree();

    Terrain._m = new THREE.Matrix4(); Terrain._q = new THREE.Quaternion(); Terrain._p = new THREE.Vector3();
    Terrain._s = new THREE.Vector3(); Terrain._e = new THREE.Euler();

    const count = Math.ceil((W.AHEAD + W.BEHIND) / W.CHUNK_LEN) + 2;
    for (let i = 0; i < count; i++) Terrain.chunks.push(Terrain.makeChunk());
  },

  // Triangles of an nx by nz grid, diagonals alternating so the facets do not line up. Wound to face up.
  gridIndex(nx, nz) {
    const idx = [];
    for (let r = 0; r < nz - 1; r++) for (let c = 0; c < nx - 1; c++) {
      const a = r * nx + c, b = a + 1, d = a + nx, e = d + 1;
      if ((r + c) & 1) idx.push(a, b, d, b, e, d); else idx.push(a, b, e, a, e, d);
    }
    return new THREE.BufferAttribute(new Uint16Array(idx), 1);
  },

  // A low-poly conifer: a trunk and three stacked cones. aPart marks trunk (0) and foliage (1).
  makeTree() {
    const parts = [
      [new THREE.CylinderGeometry(0.14, 0.22, 1.3, 5), 0.65, 0],
      [new THREE.ConeGeometry(1.5, 2.5, 6), 2.1, 1],
      [new THREE.ConeGeometry(1.15, 2.2, 6), 3.4, 1],
      [new THREE.ConeGeometry(0.72, 1.9, 6), 4.7, 1],
    ];
    const pos = [], part = [];
    for (const [g, y, kind] of parts) {
      g.translate(0, y, 0);
      const flat = g.toNonIndexed(), p = flat.attributes.position.array;
      for (let i = 0; i < p.length; i++) pos.push(p[i]);
      for (let i = 0; i < p.length / 3; i++) part.push(kind);
      g.dispose(); flat.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(part), 1));
    return geo;
  },

  makeChunk() {
    const W = CONFIG.WORLD, nz = W.ROWS + 1, n = Terrain.xs.length * nz, wn = Terrain.waterCols.length * nz;

    const pos = new Float32Array(n * 3), noise = new Float32Array(n);
    const rockGeo = new THREE.BufferGeometry();
    rockGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rockGeo.setAttribute('aNoise', new THREE.BufferAttribute(noise, 1));
    rockGeo.setIndex(Terrain.rockIndex);
    const rock = new THREE.Mesh(rockGeo, Terrain.rockMat);
    rock.frustumCulled = false;

    const wpos = new Float32Array(wn * 3), wdepth = new Float32Array(wn), ws = new Float32Array(wn);
    const waterGeo = new THREE.BufferGeometry();
    waterGeo.setAttribute('position', new THREE.BufferAttribute(wpos, 3));
    waterGeo.setAttribute('aDepth', new THREE.BufferAttribute(wdepth, 1));
    waterGeo.setAttribute('aS', new THREE.BufferAttribute(ws, 1));
    waterGeo.setIndex(Terrain.waterIndex);
    const water = new THREE.Mesh(waterGeo, Terrain.waterMat);
    water.frustumCulled = false;
    water.renderOrder = 20;

    const trees = new THREE.InstancedMesh(Terrain.treeGeo, Terrain.treeMat, W.TREE_MAX);
    trees.frustumCulled = false;
    trees.count = 0;

    const group = new THREE.Group();
    group.add(rock, water, trees);
    group.visible = false;
    Stage.scene.add(group);
    return { index: null, group, rock, water, trees, pos, noise, wpos, wdepth, ws };
  },

  reset() {
    for (const ch of Terrain.chunks) { ch.index = null; ch.group.visible = false; }
    Terrain.map.clear();
    Terrain.rebuildAll = true;
  },

  update(dist) {
    const W = CONFIG.WORLD, L = W.CHUNK_LEN;
    const i0 = Math.floor((dist - W.BEHIND) / L), i1 = Math.floor((dist + W.AHEAD) / L);

    for (const ch of Terrain.chunks) {
      if (ch.index !== null && (ch.index < i0 || ch.index > i1)) { Terrain.map.delete(ch.index); ch.index = null; }
    }
    let budget = Terrain.rebuildAll ? Infinity : 1;          // nearest first; one per frame once flying
    for (let i = i0; i <= i1 && budget > 0; i++) {
      if (Terrain.map.has(i)) continue;
      const ch = Terrain.chunks.find(c => c.index === null);
      if (!ch) break;
      Terrain.build(ch, i);
      ch.index = i; Terrain.map.set(i, ch);
      budget--;
    }
    Terrain.rebuildAll = false;

    for (const ch of Terrain.chunks) {
      ch.group.visible = ch.index !== null;
      if (ch.index !== null) ch.group.position.z = -(ch.index * L - dist);
    }
  },

  build(ch, i) {
    const W = CONFIG.WORLD, C = CONFIG.CANYON, xs = Terrain.xs, nx = xs.length, nz = W.ROWS + 1;
    const dz = W.CHUNK_LEN / W.ROWS, s00 = i * W.CHUNK_LEN, seed = Track.seed, row = Terrain._row;
    const pos = ch.pos, noise = ch.noise;
    const wc = Terrain.waterCols, wFirst = wc[0], wLast = wc[wc.length - 1];
    let k = 0, wk = 0;

    for (let r = 0; r < nz; r++) {
      const gr = i * W.ROWS + r, s0 = gr * dz;
      Track.row(s0, row);
      for (let c = 0; c < nx; c++) {
        const cell = Terrain.spacing[c] * W.JITTER;
        const x = xs[c] + (Util.hash2(c, gr, 101) - 0.5) * cell;
        const s = s0 + (Util.hash2(c, gr, 202) - 0.5) * Math.min(cell, dz * W.JITTER);
        const h = Track.heightAt(x, s, row), z = -(s - s00);
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        noise[k] = Util.noise2(x / W.NOISE_LEN, s / W.NOISE_LEN, seed + 31) * 2 - 1;
        k++;
        if (c >= wFirst && c <= wLast) {
          ch.wpos[wk * 3] = x; ch.wpos[wk * 3 + 1] = 0; ch.wpos[wk * 3 + 2] = z;
          ch.wdepth[wk] = -h; ch.ws[wk] = s;
          wk++;
        }
      }
    }
    const rg = ch.rock.geometry, wg = ch.water.geometry;
    rg.attributes.position.needsUpdate = true; rg.attributes.aNoise.needsUpdate = true;
    wg.attributes.position.needsUpdate = true; wg.attributes.aDepth.needsUpdate = true; wg.attributes.aS.needsUpdate = true;

    // trees: random spots on the walls and the rim, kept only where the ground is nearly level (ledges)
    const rand = Util.rng(seed ^ Math.imul(i + 1013, 7919));
    const m = Terrain._m, q = Terrain._q, p = Terrain._p, sc = Terrain._s, e = Terrain._e;
    let n = 0;
    for (let t = 0; t < W.TREE_TRIES && n < W.TREE_MAX; t++) {
      const s = s00 + rand() * W.CHUNK_LEN, side = rand() < 0.5 ? -1 : 1, u = 0.03 + rand() * 1.2;
      const size = Util.lerp(W.TREE_SCALE[0], W.TREE_SCALE[1], rand()), tall = 0.85 + rand() * 0.4, yaw = rand() * Util.TAU;
      Track.row(s, row);
      const x = row.c + side * (row.w + u * C.WALL_RUN);
      const h = Track.heightAt(x, s, row);
      if (Math.abs(Track.heightAt(x + side * 2.5, s, row) - h) > W.TREE_SLOPE) continue;
      p.set(x, h - 0.35, -(s - s00));
      q.setFromEuler(e.set(0, yaw, 0));
      sc.set(size, size * tall, size);
      ch.trees.setMatrixAt(n++, m.compose(p, q, sc));
    }
    ch.trees.count = n;
    ch.trees.instanceMatrix.needsUpdate = true;
  },
};
