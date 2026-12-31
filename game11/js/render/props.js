/* Rogue Dice Caves — cave decoration: crystals, stones, stalactites and
 * stalagmites, the pool, and the landmarks (giant crystal, waterfall, ruins).
 * Every function takes the build context `ctx` (see caveBuilder.js) and adds
 * meshes to ctx.group. All placement randomness comes from the cave seed. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;
  const SM = () => RDC.ShapeMath;

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  function vec(o) { return new THREE.Vector3(o.x, o.y, o.z); }

  // ---------------------------------------------------------------------------
  // Placement rules shared by all decorations

  function segDist2D(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
    const ex = ax + dx * t - px, ez = az + dz * t - pz;
    return Math.sqrt(ex * ex + ez * ez);
  }

  function makeRules(shape) {
    const cam = shape.cam;
    return {
      // Monsters stand here and items lie here, so it stays clear.
      inStage(x, z) { return Math.abs(x) < 1.9 && z > -3.8 && z < 0.7; },
      nearCamera(x, z, r) { return Math.hypot(x - cam.x, z - cam.z) < (r || 1.8) || (!!shape.fork && Math.hypot(x, z - shape.forkCam.z) < (r || 1.8) * 0.8); },
      nearMouth(x, z, r) {
        for (const s of shape.mouths) if (Math.hypot(x - s.mouth.x, z - s.mouth.z) < r) return true;
        return false;
      },
      // The lines of sight from the camera to the forward, left and right mouths.
      inCorridor(x, z, r) {
        for (const i of [0, 1, 3]) {
          const m = shape.slots[i].mouth;
          if (segDist2D(x, z, cam.x, cam.z, m.x, m.z) < r) return true;
        }
        if (shape.fork) for (const w of shape.fork) if (segDist2D(x, z, 0, shape.forkCam.z, w.mouth.x, w.mouth.z) < r) return true;
        return false;
      },
      inPool(x, z, margin) {
        const p = shape.pool;
        return !!p && Math.hypot(x - p.x, z - p.z) < p.r + p.rim + (margin || 0);
      },
      // Would something thin between two points hide one of the three ways of a treasure cave from the player?
      hidesWay(a, b, r) {
        if (!shape.fork) return false;
        const c = shape.forkCam;
        for (let i = 0; i <= 8; i++) {
          const k = i / 8, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k;
          for (const w of shape.fork) {
            const t = (z - c.z) / (w.mouth.z - c.z);
            if (t > 0 && t < 1.05 && Math.hypot(x - w.mouth.x * t, y - c.y - (w.mouth.y - c.y) * t) < w.size * 1.2 * t + r) return true;
          }
        }
        return false;
      },
      // Random point inside the chamber footprint; u = 0 centre, 1 wall.
      chamberPoint(rng) {
        const a = rng.range(0, Math.PI * 2), u = Math.sqrt(rng.next());
        const z = Math.sin(a) * u * (Math.sin(a) < 0 ? shape.D : shape.DB) * 0.92;
        const x = Math.cos(a) * u * shape.halfWidth(z, 0.4) * 0.92;
        return { x, z, u };
      },
    };
  }

  // Directions from the chamber centre toward each mouth, for angular tests.
  function mouthDirections(shape, o) {
    return shape.mouths.map(s => new THREE.Vector3(s.mouth.x - o.x, s.mouth.y - o.y, s.mouth.z - o.z).normalize());
  }

  function instanced(ctx, geom, mat, items, opts) {
    if (!items.length) return null;
    const mesh = new THREE.InstancedMesh(geom, mat, items.length);
    const col = new THREE.Color();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      _m.compose(it.p, it.q, it.s);
      mesh.setMatrixAt(i, _m);
      if (it.c) mesh.setColorAt(i, col.copy(it.c));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    if (opts && opts.renderOrder !== undefined) mesh.renderOrder = opts.renderOrder;
    ctx.group.add(mesh);
    ctx.disposables.push(geom);
    return mesh;
  }

  // ---------------------------------------------------------------------------
  // Geometry builders

  // Hexagonal prism with a pointed tip. Base radius 1, body height 1.
  function crystalGeometry(rng) {
    const pos = [];
    const N = 6, top = rng ? rng.range(0.78, 0.9) : 0.84, tipH = rng ? rng.range(1.32, 1.55) : 1.42;
    const tipOff = rng ? rng.range(-0.12, 0.12) : 0;
    const ring = (r, yv, i) => {
      const a = (i / N) * Math.PI * 2;
      return [Math.cos(a) * r, yv, Math.sin(a) * r];
    };
    const tip = [tipOff, tipH, tipOff * 0.5];
    function tri(a, b, c, cx, cz) {
      // Wind so the face points away from the axis.
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
      const mx = (a[0] + b[0] + c[0]) / 3 - cx, mz = (a[2] + b[2] + c[2]) / 3 - cz;
      if (nx * mx + nz * mz < 0) pos.push(...a, ...c, ...b); else pos.push(...a, ...b, ...c);
    }
    for (let i = 0; i < N; i++) {
      const b0 = ring(1, -0.15, i), b1 = ring(1, -0.15, i + 1);
      const t0 = ring(top, 1, i), t1 = ring(top, 1, i + 1);
      tri(b0, b1, t1, 0, 0);
      tri(b0, t1, t0, 0, 0);
      tri(t0, t1, tip, tipOff * 0.3, tipOff * 0.15);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }

  // Lumpy rock: a displaced icosahedron with a flat underside.
  function stoneGeometry(seed, detail) {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const n = new RDC.Noise3(seed);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const d = 1 + 0.32 * n.fbm(x * 1.3, y * 1.3, z * 1.3, 3) + 0.08 * n.noise(x * 4, y * 4, z * 4);
      x *= d; y *= d; z *= d;
      if (y < -0.35) y = -0.35 + (y + 0.35) * 0.25;
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  }

  // A stone rounded by water: a smooth, slightly uneven ball.
  function roundStoneGeometry(seed, fine) {
    const N = fine ? 16 : 10, g = new THREE.SphereGeometry(1, N, fine ? 11 : 7), n = new RDC.Noise3(seed), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = 1 + 0.2 * n.noise(x * 0.9, y * 0.9, z * 0.9) + 0.05 * n.noise(x * 2.3, y * 2.3, z * 2.3);
      p.setXYZ(i, x * d, y * d, z * d);
    }
    g.computeVertexNormals();
    // The first and last columns meet, and each end is one point: give them the same light, so no seam shows.
    const m = g.attributes.normal, v = new THREE.Vector3(), rows = p.count / (N + 1);
    for (let r = 0; r < rows; r++) {
      const a = r * (N + 1), b = a + N, end = r === 0 || r === rows - 1;
      if (end) v.set(0, r ? -1 : 1, 0); else v.set(m.getX(a) + m.getX(b), m.getY(a) + m.getY(b), m.getZ(a) + m.getZ(b)).normalize();
      for (let i = a; i <= b; i++) if (end || i === a || i === b) m.setXYZ(i, v.x, v.y, v.z);
    }
    return g;
  }

  // Cone-like spike for stalagmites and stalactites. Base radius 1, height 1.
  function spikeGeometry(seed) {
    const n = new RDC.Noise3(seed);
    const prof = [[1.0, -0.2], [1.0, 0], [0.82, 0.14], [0.6, 0.32], [0.42, 0.52], [0.26, 0.72], [0.12, 0.9], [0.02, 1.0]];
    const pts = prof.map(([r, yv]) => new THREE.Vector2(r * (1 + 0.12 * n.noise(yv * 5, 0.3, 0.7)), yv));
    const g = new THREE.LatheGeometry(pts, 9);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.18 * n.noise(x * 3, y * 4, z * 3);
      p.setXYZ(i, x * k, y, z * k);
    }
    g.computeVertexNormals();
    return g;
  }

  // ---------------------------------------------------------------------------
  // Crystals

  function jitterColor(rng, hex) {
    const c = new THREE.Color(hex);
    const hsl = {};
    c.getHSL(hsl);
    c.setHSL(hsl.h + rng.range(-0.025, 0.025), Math.min(1, hsl.s * rng.range(0.85, 1.05)), hsl.l * rng.range(0.85, 1.1));
    return c;
  }

  // Adds one cluster to the crystal instance lists and registers its glow.
  function addCluster(ctx, lists, rng, at, normal, size, count, colorHex, opts) {
    const n = vec(normal).normalize();
    // Crystals on walls lean upward; on the ceiling they hang down.
    const main = n.clone();
    if (n.y > -0.4) main.lerp(UP, opts && opts.lean !== undefined ? opts.lean : 0.35).normalize();
    const tA = new THREE.Vector3().crossVectors(main, Math.abs(main.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0)).normalize();
    const tB = new THREE.Vector3().crossVectors(main, tA).normalize();
    const color = new THREE.Color(colorHex);
    let biggest = 0;
    for (let i = 0; i < count; i++) {
      const L = i === 0 ? size : size * rng.range(0.3, 0.85);
      const r = L * rng.range(0.13, 0.21) * (opts && opts.thick ? opts.thick : 1);
      const spread = i === 0 ? 0.12 : rng.range(0.25, 0.65);
      const ang = rng.range(0, Math.PI * 2);
      const dir = main.clone()
        .addScaledVector(tA, Math.cos(ang) * spread)
        .addScaledVector(tB, Math.sin(ang) * spread).normalize();
      const off = i === 0 ? 0 : rng.range(0.1, 0.45) * size;
      const base = vec(at)
        .addScaledVector(tA, Math.cos(ang) * off)
        .addScaledVector(tB, Math.sin(ang) * off)
        .addScaledVector(dir, -0.12 * L);
      _q.setFromUnitVectors(UP, dir);
      const q = _q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, rng.range(0, Math.PI)));
      const c = jitterColor(rng, rng.chance(0.8) ? colorHex : rng.pick(ctx.theme.crystal));
      if (ctx.rules.hidesWay(base, base.clone().addScaledVector(dir, L * 1.5), r)) continue;
      lists.shell.push({ p: base.clone(), q, s: new THREE.Vector3(r, L, r), c });
      lists.core.push({ p: base.clone().addScaledVector(dir, 0.02 * L), q, s: new THREE.Vector3(r * 0.5, L * 0.88, r * 0.5), c: c.clone().lerp(new THREE.Color(0xffffff), 0.35) });
      biggest = Math.max(biggest, L);
    }
    if (n.y > 0.4) ctx.solids.push({ x: at.x, z: at.z, r: size * 0.5 });
    const center = vec(at).addScaledVector(main, size * 0.45);
    if (!biggest) return 0;   // every crystal of it would hide a way
    const strength = Math.min(2.2, 0.25 + count * size * 0.12) * (opts && opts.glowMul ? opts.glowMul : 1);
    ctx.glowSources.push({ p: center, color, intensity: strength, radius: 1.3 + size * 1.2 });
    ctx.lights.push({ p: center.clone().addScaledVector(n, 0.35), color, intensity: (4 + 12 * strength) * (ctx.biome.crystalLight || 1),
      distance: 7 + size * 3, priority: strength + (opts && opts.lightBonus ? opts.lightBonus : 0) });
    return biggest;
  }

  function crystals(ctx) {
    const { shape, biome, theme } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'crystals');
    const rules = ctx.rules;
    const O = new THREE.Vector3(0, 1.5, -0.2 * shape.D);
    const mouthDirs = mouthDirections(shape, O);
    const density = rng.range(0.7, 1.3);
    const [cmin, cmax] = biome.crystalClusters;
    const target = Math.round((cmin + (cmax - cmin) * rng.next()) * density);
    const lists = { shell: [], core: [] };
    let placed = 0;
    for (let attempt = 0; attempt < 60 && placed < target; attempt++) {
      // Same random numbers are drawn on every attempt, accepted or not,
      // so the result does not depend on which passages are open.
      const yaw = rng.range(0, Math.PI * 2);
      const pitch = rng.range(-0.75, 0.9);
      const size = rng.range(0.35, 1.05);
      const count = rng.int(3, 12);
      const colorPick = rng.next();
      const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      let bad = false;
      for (const md of mouthDirs) if (dir.angleTo(md) < 0.42) bad = true;
      if (bad) continue;
      const hit = shape.raycast(O, dir, 20);
      if (!hit) continue;
      const p = hit.point, nrm = hit.normal;
      if (shape.chamberDist(p.x, p.y, p.z) > 0.9) continue;           // inside a tunnel
      if (nrm.y > 0.55 && (rules.inStage(p.x, p.z) || rules.inCorridor(p.x, p.z, 1.1))) continue;
      if (rules.nearCamera(p.x, p.z, 2.0) || rules.inPool(p.x, p.z, 0.4)) continue;
      if (rules.nearMouth(p.x, p.z, 1.3)) continue;
      const hex = colorPick < 0.7 ? theme.crystal[0] : colorPick < 0.9 ? theme.crystal[1] : theme.accent;
      addCluster(ctx, lists, rng, p, nrm, size * (nrm.y < -0.5 ? 0.7 : 1), count, hex);
      placed++;
    }
    return lists;
  }

  function giantCrystal(ctx, lists) {
    const { shape, theme } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'giant');
    const O = new THREE.Vector3(0, 0.8, -0.15 * shape.D);
    const mouthDirs = mouthDirections(shape, O);
    for (let attempt = 0; attempt < 30; attempt++) {
      const side = rng.sign();
      const yaw = side * rng.range(0.55, 1.6);
      const dir = new THREE.Vector3(Math.sin(yaw), -0.18, -Math.cos(yaw)).normalize();
      const size = rng.range(2.2, 3.6), count = rng.int(3, 5);
      let bad = false;
      for (const md of mouthDirs) if (dir.angleTo(md) < 0.5) bad = true;
      if (bad) continue;
      const hit = shape.raycast(O, dir, 20);
      if (!hit) continue;
      const p = hit.point;
      if (shape.chamberDist(p.x, p.y, p.z) > 0.9 || ctx.rules.inPool(p.x, p.z, 0.8) || ctx.rules.nearMouth(p.x, p.z, 1.8)) continue;
      const fl = shape.floorAt(p.x * 0.85, p.z * 0.85);
      const at = { x: p.x * 0.97, y: (fl === null ? p.y : fl) + 0.05, z: p.z * 0.97 };
      const nrm = { x: -p.x * 0.3, y: 1, z: -p.z * 0.1 };
      addCluster(ctx, lists, rng, at, nrm, size, count, theme.crystal[2], { lean: 0.6, thick: 1.25, glowMul: 1.4, lightBonus: 3 });
      ctx.landmarkPlaced = 'giantCrystal';
      return;
    }
  }

  function buildCrystalMeshes(ctx, lists) {
    const rng = RDC.Rng.derive(ctx.seed, 'crystalgeo');
    const geom = crystalGeometry(rng);
    const shellMat = RDC.Mat.crystalShell(), coreMat = RDC.Mat.crystalCore();
    ctx.disposables.push(shellMat, coreMat);
    ctx.envMaterials.push(shellMat);
    instanced(ctx, geom.clone(), coreMat, lists.core, { renderOrder: 2 });
    instanced(ctx, geom, shellMat, lists.shell, { renderOrder: 3 });
  }

  // ---------------------------------------------------------------------------
  // Floor and ceiling decoration

  function rockColors(ctx) {
    const r = ctx.biome.rock;
    return { dark: new THREE.Color(r.dark), base: new THREE.Color(r.base), light: new THREE.Color(r.light), sand: new THREE.Color(r.sand) };
  }

  function stones(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'stones');
    const cols = rockColors(ctx);
    const variants = [0, 1, 2, 3].map(i => stoneGeometry(RDC.hashSeed(ctx.seed, 'stone', i), i < 2 ? 1 : 2));
    const groups = [[], [], [], []];
    const count = rng.int(biome.stones[0], biome.stones[1]);
    for (let i = 0; i < count * 2 && groups.reduce((a, g) => a + g.length, 0) < count; i++) {
      const pt = rules.chamberPoint(rng);
      const big = rng.next(), yaw = rng.range(0, Math.PI * 2), shade = rng.next(), v = rng.int(0, 3);
      // Larger stones gather near the walls.
      let s = 0.05 + 0.12 * big;
      if (pt.u > 0.7) s += 0.28 * big * big;
      if (rules.inStage(pt.x, pt.z) && s > 0.12) continue;
      if (rules.inPool(pt.x, pt.z, 0.1) || rules.nearCamera(pt.x, pt.z, 1.0) || rules.nearMouth(pt.x, pt.z, 1.0)) continue;
      const fy = shape.floorAt(pt.x, pt.z);
      if (fy === null) continue;
      const c = cols.dark.clone().lerp(cols.light, 0.25 + 0.5 * shade).lerp(cols.sand, 0.2);
      if (s > 0.09) ctx.solids.push({ x: pt.x, z: pt.z, r: s * 1.2 });
      groups[v].push({
        p: new THREE.Vector3(pt.x, fy + s * 0.25, pt.z),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.25, 0.25), yaw, rng.range(-0.25, 0.25))),
        s: new THREE.Vector3(s * rng.range(0.9, 1.4), s * rng.range(0.55, 0.85), s * rng.range(0.9, 1.3)),
        c,
      });
    }
    const mat = RDC.Mat.rock({ flatShading: true, roughness: 0.85, bumpScale: 0.025, bumpFreq: 5, tint: 0.3, heat: biome.propHeat });
    ctx.disposables.push(mat);
    for (let v = 0; v < 4; v++) instanced(ctx, variants[v], mat, groups[v]);

    // Gravel: many tiny chips.
    const gravel = [];
    const gcount = Math.round(rng.range(220, 360));
    for (let i = 0; i < gcount; i++) {
      const pt = rules.chamberPoint(rng);
      const s = rng.range(0.018, 0.05), shade = rng.next(), yaw = rng.range(0, 6.28);
      if (rules.inPool(pt.x, pt.z, 0.05)) continue;
      const fy = shape.floorAt(pt.x, pt.z);
      if (fy === null) continue;
      gravel.push({
        p: new THREE.Vector3(pt.x, fy + s * 0.2, pt.z),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
        s: new THREE.Vector3(s, s * 0.6, s * 1.2),
        c: cols.base.clone().lerp(cols.light, shade * 0.6),
      });
    }
    instanced(ctx, new THREE.IcosahedronGeometry(1, 0), mat, gravel);
  }

  function spikes(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'spikes');
    const cols = rockColors(ctx);
    const geom = spikeGeometry(RDC.hashSeed(ctx.seed, 'spikegeo'));
    const up = [], down = [];

    const nUp = rng.int(biome.stalagmites[0], biome.stalagmites[1]);
    for (let i = 0; i < 80 && up.length < nUp; i++) {
      const pt = rules.chamberPoint(rng);
      const hgt = rng.range(0.35, 1.7), w = rng.range(0.14, 0.26), shade = rng.next();
      if (pt.u < 0.68) continue;
      if (rules.inStage(pt.x, pt.z) || rules.inCorridor(pt.x, pt.z, 1.1) || rules.nearMouth(pt.x, pt.z, 1.6)) continue;
      if (rules.inPool(pt.x, pt.z, 0.3) || rules.nearCamera(pt.x, pt.z, 1.6)) continue;
      const fy = shape.floorAt(pt.x, pt.z);
      if (fy === null) continue;
      ctx.solids.push({ x: pt.x, z: pt.z, r: w * hgt * 0.9 + 0.08 });
      up.push({
        p: new THREE.Vector3(pt.x, fy - 0.05, pt.z),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.08, 0.08), rng.range(0, 6.28), rng.range(-0.08, 0.08))),
        s: new THREE.Vector3(w * hgt * 0.9 + 0.08, hgt, w * hgt * 0.9 + 0.08),
        c: cols.base.clone().lerp(cols.light, 0.2 + 0.4 * shade),
      });
    }

    const nDown = rng.int(biome.stalactites[0], biome.stalactites[1]);
    for (let i = 0; i < 120 && down.length < nDown; i++) {
      const pt = rules.chamberPoint(rng);
      const hgt = rng.range(0.25, 1.4) * (rng.chance(0.3) ? 1.5 : 1), w = rng.range(0.08, 0.2), shade = rng.next();
      if (rules.nearMouth(pt.x, pt.z, 1.4) || rules.nearCamera(pt.x, pt.z, 0.8)) continue;
      const hit = shape.raycast({ x: pt.x, y: 1.6, z: pt.z }, { x: 0, y: 1, z: 0 }, 8);
      if (!hit || hit.normal.y > -0.45) continue;
      if (hit.point.y - hgt < 2.45) continue; // keep the flight height clear
      _q.setFromUnitVectors(UP, new THREE.Vector3(0, -1, 0));
      down.push({
        p: new THREE.Vector3(pt.x, hit.point.y + 0.08, pt.z),
        q: _q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, rng.range(0, 6.28))),
        s: new THREE.Vector3(w * hgt * 0.6 + 0.05, hgt, w * hgt * 0.6 + 0.05),
        c: cols.base.clone().lerp(cols.light, 0.15 + 0.35 * shade),
      });
    }

    const mat = RDC.Mat.rock({ roughness: 0.7, bumpScale: 0.03, bumpFreq: 4, tint: 0.35, heat: biome.propHeat });
    ctx.disposables.push(mat);
    instanced(ctx, geom.clone(), mat, up);
    instanced(ctx, geom, mat, down);
  }

  // ---------------------------------------------------------------------------
  // Pool

  function pool(ctx) {
    const p = ctx.shape.pool;
    if (!p) return;
    const geom = new THREE.CircleGeometry(p.r * 1.02, 48);
    geom.rotateX(-Math.PI / 2);
    const fall = ctx.shape.landmark === 'waterfall' ? fallPath(ctx) : null;
    const mat = RDC.Mat.water(ctx.biome.waterTint, fall && { x: fall.B.x, z: fall.B.z, color: ctx.biome.mist, glow: ctx.theme.glow });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(p.x, p.level, p.z);
    mesh.renderOrder = 1;
    ctx.group.add(mesh);
    ctx.disposables.push(geom, mat);
    ctx.envMaterials.push(mat);
    ctx.water = mesh;
  }

  // Round stones along the shore of a waterfall's pool: a row of large ones shoulder to shoulder, small ones behind and some in the water.
  function poolStones(ctx) {
    const { shape, biome, rules } = ctx, p = shape.pool;
    if (!p) return;
    const rng = RDC.Rng.derive(ctx.seed, 'poolstones'), cols = rockColors(ctx), groups = [[], [], []];
    const floor = (a, d) => { const y = shape.floorAt(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d); return y === null ? 9 : y; };
    // How far from the middle the water meets the floor; 0 where it meets the wall.
    const shore = (a) => {
      for (let d = p.r * 0.55; d < p.r * 1.25; d += 0.04) { const y = floor(a, d); if (y > p.level) return y > p.level + 0.3 || floor(a, d + 0.2) > p.level + 0.45 ? 0 : d; }
      return p.r;
    };
    const put = (a, d, s, sink, wet) => {
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, y = floor(a, d);
      const shade = rng.next(), v = rng.int(0, 2), sx = s * rng.range(0.95, 1.3), sy = s * rng.range(0.68, 0.92), sz = s * rng.range(0.9, 1.1);
      const turn = new THREE.Euler(rng.range(-0.2, 0.2), rng.range(-0.35, 0.35) - a + Math.PI / 2, rng.range(-0.2, 0.2));
      if (y > p.level + 0.24 || rules.nearMouth(x, z, 1.2)) return;
      groups[v].push({ p: new THREE.Vector3(x, y + sy * sink, z), q: new THREE.Quaternion().setFromEuler(turn), s: new THREE.Vector3(sx, sy, sz),
        c: cols.base.clone().lerp(cols.light, 0.25 + 0.65 * shade).lerp(cols.sand, 0.15).multiplyScalar(wet ? 0.6 : 1) });
    };
    const start = rng.range(0, Math.PI * 2);
    for (let a = 0, last = 0; a < Math.PI * 2 - 0.12;) {
      const s = rng.chance(0.3) ? rng.range(0.19, 0.25) : rng.range(0.11, 0.18), at = start + a, d = shore(at);
      const back = rng.chance(0.75), bs = rng.range(0.05, 0.11), bd = rng.range(1.25, 1.7), ba = rng.range(-0.1, 0.1);
      const wet = rng.chance(0.4), ws = rng.range(0.05, 0.1), wd = rng.range(0.08, 0.24);
      if (d) {
        put(at, d + s * 0.4, s, 0.3);
        if (back) put(at + ba, d + s * bd + bs, bs, 0.3);
        if (wet) put(at - ba, d - s * 0.5 - wd, ws, 0.5, true);
      }
      a += (s + (last || s)) * 0.98 / Math.max(d || p.r, 0.5);
      last = s;
    }
    const mat = RDC.Mat.rock({ roughness: 0.5, bumpScale: 0.012, bumpFreq: 6, tint: 0.35, heat: biome.propHeat });
    ctx.disposables.push(mat);
    groups.forEach((g, i) => instanced(ctx, roundStoneGeometry(RDC.hashSeed(ctx.seed, 'roundstone', i), ctx.quality !== 'low'), mat, g));
  }

  // ---------------------------------------------------------------------------
  // Landmarks

  // Where the water leaves the wall (S), bends (C) and lands in the pool (B); null when there is no wall beside it.
  function fallPath(ctx) {
    const { shape } = ctx, p = shape.pool;
    if (!p) return null;
    const side = Math.sign(p.x) || 1;
    // As high up the wall as it still stands behind the pool.
    let hit = null;
    for (let y = Math.min(2.9, shape.H * 0.62); y > 1.4 && !hit; y -= 0.15) {
      hit = shape.raycast({ x: p.x * 0.6, y, z: p.z }, { x: side, y: 0.05, z: 0 }, 6);
      if (hit && Math.abs(hit.point.x) < Math.abs(p.x) + 0.3) hit = null;
    }
    if (!hit) return null;
    const S = vec(hit.point).addScaledVector(vec(hit.normal), 0.06);
    // Land inside the pool, between its centre and the wall.
    const landX = p.x + side * Math.min(p.r * 0.55, Math.abs(S.x - p.x) - 0.2);
    const B = new THREE.Vector3(landX, p.level, p.z);
    const C = new THREE.Vector3(S.x - side * 0.25, (S.y + B.y) * 0.55, S.z);
    return { S, C, B };
  }

  function waterfall(ctx) {
    const { biome } = ctx, path = fallPath(ctx);
    if (!path) return;
    const { S, C, B } = path;
    const curve = new THREE.QuadraticBezierCurve3(S, C, B);
    const segs = 24, pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const c = curve.getPoint(t);
      const w = 0.16 + 0.14 * t;
      pos.push(c.x, c.y, c.z - w, c.x, c.y, c.z + w);
      uv.push(0, t * 3, 1, t * 3);
      if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geom.setIndex(idx);
    const color = biome.fallColor ? new THREE.Color(biome.fallColor).multiplyScalar(2.2)
      : new THREE.Color(biome.mist).lerp(new THREE.Color(0xffffff), 0.55);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: RDC.Mat.shared.uTime, uMap: { value: RDC.Mat.streakTexture() }, uColor: { value: color } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform float uTime; uniform sampler2D uMap; uniform vec3 uColor; varying vec2 vUv;
        void main(){
          float s = texture2D(uMap, vec2(vUv.x * 0.8 + 0.1, vUv.y - uTime * 1.6)).r;
          float s2 = texture2D(uMap, vec2(vUv.x * 0.6 + 0.3, vUv.y * 0.7 - uTime * 1.1)).r;
          float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
          float top = smoothstep(0.0, 0.25, vUv.y);
          float a = (0.25 + 0.75 * max(s, s2)) * edge * top;
          gl_FragColor = vec4(uColor * (0.6 + 0.8 * s), a * 0.85);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.renderOrder = 4;
    ctx.group.add(mesh);
    ctx.disposables.push(geom, mat);

    // Foam where the water lands.
    const foamMat = new THREE.MeshBasicMaterial({ map: RDC.Mat.glowTexture(), color: color, transparent: true,
      opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), foamMat);
    foam.rotation.x = -Math.PI / 2;
    foam.position.copy(B).add(new THREE.Vector3(0, 0.02, 0));
    foam.renderOrder = 4;
    ctx.group.add(foam);
    ctx.disposables.push(foam.geometry, foamMat);
    ctx.updaters.push((t) => { const k = 1 + 0.12 * Math.sin(t * 7.3) + 0.06 * Math.sin(t * 13.1); foam.scale.set(k, k, k); });
    ctx.glowSources.push({ p: B.clone().add(new THREE.Vector3(0, 0.6, 0)), color: color.clone(), intensity: 0.35, radius: 1.6 });
    splash(ctx, B, color);
    ctx.landmarkPlaced = 'waterfall';
  }

  // Drops that jump up where the water lands and fall back.
  function splash(ctx, B, color) {
    const rng = RDC.Rng.derive(ctx.seed, 'splash'), n = ctx.quality === 'low' ? 24 : 48, pos = [], jump = [];
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, Math.PI * 2), d = rng.range(0, 0.14), out = rng.range(0.12, 0.5);
      pos.push(B.x + Math.cos(a) * d, B.y + 0.02, B.z + Math.sin(a) * d * 1.6);
      jump.push(Math.cos(a) * out, rng.range(0.9, 1.9), Math.sin(a) * out, rng.next());
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geom.setAttribute('aJump', new THREE.Float32BufferAttribute(jump, 4));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: RDC.Mat.shared.uTime, uMap: { value: RDC.Mat.glowTexture() }, uColor: { value: color }, uScale: { value: 1 } },
      vertexShader: `
        attribute vec4 aJump; uniform float uTime; uniform float uScale; varying float vA;
        void main(){
          float life = aJump.y / 2.6;                                   // up and back down again
          float t = fract(uTime / (life + 0.15) + aJump.w) * (life + 0.15);
          vec4 mv = modelViewMatrix * vec4(position + vec3(aJump.x, aJump.y - 2.6 * t, aJump.z) * t, 1.0);
          vA = (1.0 - step(life, t)) * (0.35 + 0.5 * fract(aJump.w * 7.0));
          gl_PointSize = (0.022 + 0.022 * fract(aJump.w * 5.0)) * projectionMatrix[1][1] * 450.0 * uScale / max(0.4, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap; uniform vec3 uColor; varying float vA;
        void main(){
          gl_FragColor = vec4(uColor, texture2D(uMap, gl_PointCoord).a * vA);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const drops = new THREE.Points(geom, mat);
    drops.frustumCulled = false; drops.renderOrder = 5;
    ctx.group.add(drops);
    ctx.disposables.push(geom, mat);
    ctx.updaters.push(() => { if (ctx.dustMaterial) mat.uniforms.uScale.value = ctx.dustMaterial.uniforms.uScale.value; });   // the screen's size
  }

  function ruins(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'ruins');
    const stoneMat = RDC.Mat.rock({ color: biome.ruinStone, flatShading: true, roughness: 0.8, bumpScale: 0.02, bumpFreq: 3, tint: 0.25 });
    const runeColor = new THREE.Color(biome.ruinRune).multiplyScalar(1.6);
    const runeMat = new THREE.MeshBasicMaterial({ color: runeColor });
    ctx.disposables.push(stoneMat, runeMat);
    const side = rng.sign();
    const zBase = rng.range(-0.45 * shape.D, 0.2 * shape.D);
    const pillars = rng.int(2, 3);
    let placed = 0;
    for (let i = 0; i < 12 && placed < pillars; i++) {
      const z = zBase + (placed - 1) * rng.range(1.2, 1.8) + rng.range(-0.3, 0.3);
      const x = side * shape.halfWidth(z, 0.5) * rng.range(0.58, 0.74);
      const fallen = placed === pillars - 1 && rng.chance(0.5);
      const hgt = rng.range(1.1, 2.8);
      if (rules.inStage(x, z) || rules.inCorridor(x, z, 1.0) || rules.nearMouth(x, z, 1.7) || rules.inPool(x, z, 0.6) || rules.nearCamera(x, z, 1.6)) continue;
      const fy = shape.floorAt(x, z);
      if (fy === null) continue;
      const grp = new THREE.Group();
      const col = new THREE.CylinderGeometry(0.26, 0.3, hgt, 12, 1);
      const base = new THREE.BoxGeometry(0.78, 0.26, 0.78);
      const band = new THREE.CylinderGeometry(0.31, 0.31, 0.045, 12, 1, true);
      ctx.disposables.push(col, base, band);
      const colMesh = new THREE.Mesh(col, stoneMat);
      colMesh.position.y = hgt / 2 + 0.2;
      const baseMesh = new THREE.Mesh(base, stoneMat);
      baseMesh.position.y = 0.1;
      const bandMesh = new THREE.Mesh(band, runeMat);
      bandMesh.position.y = Math.min(hgt * 0.55, 1.1) + 0.2;
      grp.add(colMesh, baseMesh, bandMesh);
      if (!fallen && rng.chance(0.6)) {
        const cap = new THREE.BoxGeometry(0.72, 0.22, 0.72);
        ctx.disposables.push(cap);
        const capMesh = new THREE.Mesh(cap, stoneMat);
        capMesh.position.y = hgt + 0.31;
        capMesh.rotation.y = rng.range(-0.2, 0.2);
        grp.add(capMesh);
      }
      if (fallen) {
        grp.rotation.z = side * (Math.PI / 2 - 0.08);
        grp.rotation.y = rng.range(-0.6, 0.6);
        grp.position.set(x, fy + 0.3, z);
        baseMesh.visible = false;
      } else {
        grp.position.set(x, fy - 0.04, z);
        grp.rotation.set(rng.range(-0.05, 0.05), rng.range(0, 6.28), rng.range(-0.06, 0.06));
      }
      ctx.group.add(grp);
      ctx.glowSources.push({ p: new THREE.Vector3(x, fy + 1.0, z), color: new THREE.Color(biome.ruinRune), intensity: 0.12, radius: 1.2 });
      placed++;
    }
    // Scattered broken blocks.
    const blocks = [];
    for (let i = 0; i < 6; i++) {
      const z = zBase + rng.range(-1.6, 1.6), x = side * shape.halfWidth(z, 0.4) * rng.range(0.4, 0.75);
      const s = rng.range(0.15, 0.32), yaw = rng.range(0, 6.28);
      if (rules.inStage(x, z) || rules.inPool(x, z, 0.2) || rules.nearMouth(x, z, 1.2)) continue;
      const fy = shape.floorAt(x, z);
      if (fy === null) continue;
      blocks.push({ p: new THREE.Vector3(x, fy + s * 0.4, z),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.3, 0.3), yaw, rng.range(-0.3, 0.3))),
        s: new THREE.Vector3(s * 1.4, s, s) });
    }
    instanced(ctx, new THREE.BoxGeometry(1, 1, 1), stoneMat, blocks);
    if (placed) ctx.landmarkPlaced = 'ruins';
  }

  RDC.Props = {
    addCluster, makeRules, crystals, giantCrystal, buildCrystalMeshes, stones, spikes, pool, poolStones, fallPath, waterfall, ruins,
    geometry: { crystalGeometry, stoneGeometry, spikeGeometry },
  };
})(typeof window !== 'undefined' ? window : globalThis);
