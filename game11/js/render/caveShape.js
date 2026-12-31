/* Rogue Dice Caves — cave layout and shape.
 * A cave is a chamber plus up to four tunnels, one per slot:
 *   0 = forward, 1 = right, 2 = back, 3 = left (relative to the camera).
 * The camera stands near the back of the chamber and looks along -Z.
 * Side tunnels open in the far part of the side walls and lead away from the
 * camera before they turn, so all three openings fit a 9:16 view (GDD 10.2).
 *
 * The shape is a signed distance function: negative values are air,
 * positive values are rock. It is sampled on a grid and meshed with surface
 * nets. This file has no three.js dependency. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});

  const SLOT = { F: 0, R: 1, B: 2, L: 3 };
  const SLOT_NAMES = ['forward', 'right', 'back', 'left'];
  const TAPER = 0.3;        // front of the chamber is narrower than the back
  const TUNNEL_Y = 1.5;     // tunnel centre height
  const TUNNEL_RX = 1.25;   // tunnel half-width
  const TUNNEL_RY = 1.6;    // tunnel half-height
  const EYE_Y = 1.6;        // camera height in the chamber
  const FORK_BACK = 2.0;    // the three ways after the treasure are seen from this far behind the usual spot
  const FORK_R = 0.7;       // their size, compared with a usual tunnel
  const FORK_Y = 1.05;      // height of their centre
  const GRID_H = 0.2;       // mesh resolution in metres

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smoothstep(a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
  function smax(a, b, k) { return -smin(-a, -b, k); }
  function v3(x, y, z) { return { x, y, z }; }
  function add(a, b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
  function sub(a, b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
  function mul(a, s) { return v3(a.x * s, a.y * s, a.z * s); }
  function len(a) { return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z); }
  function norm(a) { const l = len(a) || 1; return v3(a.x / l, a.y / l, a.z / l); }
  function dist(a, b) { return len(sub(a, b)); }

  /**
   * @param {number} seed
   * @param {object} biome  entry of RDC.BIOMES
   * @param {object} opts   { slots: ['passage'|'blasted'|'niche'|'wall' x4], doorSlots: [slots with a door, locked or open],
   *                          fork: null, 'closed' or 'open': the treasure cave, where three narrow ways to other caves
   *                          can open in the front wall. Closed looks like any wall, but nothing stands in front of it. }
   */
  function CaveShape(seed, biome, opts) {
    const slotKinds = ((opts && opts.slots) || ['passage', 'wall', 'passage', 'wall']).slice(), forked = opts && opts.fork;
    if (forked === 'open') slotKinds[0] = 'wall';   // the middle way takes its place
    const rng = RDC.Rng.derive(seed, 'shape');

    // --- Proportions -------------------------------------------------------
    const D = rng.range(5.5, 6.5);          // half-depth toward the front
    const W = D * rng.range(0.66, 0.76);     // half-width at the widest point
    const H = rng.range(3.8, 5.0);          // ceiling height
    const DB = D * 0.9;                     // half-depth toward the back
    const yc = 0.3 * H, HY = 0.72 * H;      // vertical centre and radius
    const camZ = 0.28 * D;   // near the middle, so the camera can turn to every passage
    const cam = v3(0, EYE_Y, camZ);

    function chamberDist(x, y, z) {
      const t = z < 0 ? -z / D : 0;
      const qx = x * (1 + TAPER * t) / W;
      const qy = (y - yc) / HY;
      const qz = z / (z < 0 ? D : DB);
      return (Math.sqrt(qx * qx + qy * qy + qz * qz) - 1) * 3.2;
    }
    function halfWidth(z, y) {
      const qy = (y - yc) / HY, qz = z / (z < 0 ? D : DB);
      const t = z < 0 ? -z / D : 0;
      return W * Math.sqrt(Math.max(0.04, 1 - qy * qy - qz * qz)) / (1 + TAPER * t);
    }

    // --- Tunnel paths for all four slots ------------------------------------
    // Paths are always computed, even for walls, so every slot has a mouth
    // point. Decorations avoid all four mouths, which keeps a cave looking the
    // same whichever of its passages are open.
    const y = TUNNEL_Y;
    const paths = [];
    {
      const bf = rng.sign(), bu = rng.range(-0.15, 0.3);
      paths[SLOT.F] = [
        [v3(0, y, -0.62 * D), 1], [v3(0, y, -D), 1], [v3(0, y, -D - 2.4), 1],
        [v3(bf * 1.4, y + bu, -D - 4.8), 0.95], [v3(bf * 3.4, y + bu, -D - 6.6), 0.8],
      ];
    }
    for (const s of [1, -1]) {
      // Side passages leave the side walls straight left and right of the camera.
      const zm = camZ - 0.2;
      const xm = s * halfWidth(zm, y);
      const M = v3(xm, y, zm);
      const u = v3(s, 0, 0);
      const bz = rng.sign();
      const turn = norm(v3(s * 0.8, 0, bz * 0.6));
      const wob = rng.range(-0.12, 0.2);
      const P2 = add(M, mul(u, 1.9));
      const P3 = add(add(P2, mul(turn, 2.0)), v3(0, wob, 0));
      const P4 = add(P3, v3(s * 1.4, wob * 0.5, bz * 2.2));
      paths[s > 0 ? SLOT.R : SLOT.L] = [
        [add(M, mul(u, -1.5)), 1], [M, 1], [P2, 1], [P3, 0.95], [P4, 0.8],
      ];
    }
    {
      const bb = rng.sign();
      paths[SLOT.B] = [
        [v3(0, y, 0.5 * DB), 1], [v3(0, y, DB), 1], [v3(0, y, DB + 2.6), 1],
        [v3(bb * 1.3, y, DB + 4.8), 0.95], [v3(bb * 3.0, y, DB + 6.2), 0.8],
      ];
    }

    // Walk along a path and return the point where it leaves the chamber.
    function findMouth(path) {
      let prev = path[0][0];
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1][0], b = path[i][0];
        for (let s = 0; s <= 20; s++) {
          const p = add(a, mul(sub(b, a), s / 20));
          if (chamberDist(p.x, p.y, p.z) > 0) {
            return { point: p, dir: norm(sub(p, prev)) };
          }
          prev = p;
        }
      }
      const last = path[path.length - 1][0];
      return { point: last, dir: norm(sub(last, path[path.length - 2][0])) };
    }

    const slots = [];
    for (let i = 0; i < 4; i++) {
      const kind = slotKinds[i] || 'wall';
      const m = findMouth(paths[i]);
      const slot = {
        index: i, name: SLOT_NAMES[i], kind,
        open: kind === 'passage' || kind === 'blasted',
        fullPath: paths[i].map(p => p[0]),
        mouth: v3(m.point.x, TUNNEL_Y, m.point.z),
        mouthDir: m.dir,
        segments: null,
      };
      let carve = null;
      if (slot.open) carve = paths[i];
      // A cracked wall (kind 'niche') stays solid rock; the cracks are drawn on it.
      if (carve) {
        slot.segments = [];
        for (let s = 1; s < carve.length; s++) {
          const a = carve[s - 1][0], b = carve[s][0];
          slot.segments.push({
            ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z,
            ra: carve[s - 1][1], rb: carve[s][1],
          });
        }
      }
      slots.push(slot);
    }

    // --- The three ways, left to right, seen from FORK_BACK metres behind the usual spot ---
    const forkCam = v3(0, EYE_Y, camZ + FORK_BACK);
    const fork = !forked ? null : [-1, 0, 1].map((s) => {
      const from = v3(0, FORK_Y, forkCam.z), dir = norm(v3(s * 2.05, 0, -0.7 * D - forkCam.z));
      const start = add(from, mul(dir, (forkCam.z + 0.35 * D) / -dir.z));
      const m = findMouth([[start], [add(start, mul(dir, 5))]]);
      return { side: s, size: s ? FORK_R : FORK_R * 1.1, mouth: v3(m.point.x, FORK_Y, m.point.z), mouthDir: dir, start, end: add(m.point, mul(dir, 3.4)) };
    });

    // --- Alcoves for doors --------------------------------------------------
    const doors = [];
    for (const ds of (opts && opts.doorSlots) || []) {
      if (!slots[ds] || !slots[ds].open) continue;
      const s = slots[ds];
      const dl = Math.hypot(s.mouthDir.x, s.mouthDir.z) || 1;
      const dx = s.mouthDir.x / dl, dz = s.mouthDir.z / dl;
      doors.push({ slot: ds, cx: s.mouth.x - dx * 0.25, cz: s.mouth.z - dz * 0.25, dx, dz, sx: -dz, sz: dx });
    }

    // --- Pool and landmark -------------------------------------------------
    const lrng = RDC.Rng.derive(seed, 'landmark');
    const lmKeys = Object.keys(biome.landmarks);
    let landmark = lmKeys[lrng.weighted(lmKeys.map(k => biome.landmarks[k]))];
    if (fork && landmark === 'waterfall') landmark = 'none';   // it and its pool would be in the way

    const prng = RDC.Rng.derive(seed, 'pool');
    let pool = null;
    if (!fork && (prng.chance(biome.poolChance) || landmark === 'waterfall')) {
      const side = prng.sign();
      let pz = prng.range(-0.52 * D, -0.12 * D);
      let R = prng.range(1.0, 1.6);
      const hw = halfWidth(pz, 0.3);
      const pick = (R - 1) / 0.6;   // 0 to 1
      let px = side * Math.max(hw * prng.range(0.5, 0.62), 1.6 + R * 0.75);
      // Keep the pool inside the chamber.
      if (Math.abs(px) + R > hw - 0.25) R = Math.max(0.7, hw - 0.25 - Math.abs(px));
      pool = { x: px, z: pz, r: R, depth: 0.32, level: 0, rim: 0 };
      if (landmark === 'waterfall') {
        // Its pool is larger and lies against the wall: clear of the side passages, and its stones (rim: their width) clear of the monsters.
        pz = -(0.34 + 0.2 * pick) * D;
        const w = halfWidth(pz, 0.3);
        R = clamp((w - 1.5) / 1.55, 0.9, 1.25);
        pool = { x: side * (w - 0.55 * R), z: pz, r: R, depth: 0.5, level: 0, rim: 0.35 };
      }
    }

    // --- Distance function -------------------------------------------------
    const nWall = new RDC.Noise3(RDC.hashSeed(seed, 'wall'));
    const nDetail = new RDC.Noise3(RDC.hashSeed(seed, 'detail'));
    const nFloor = new RDC.Noise3(RDC.hashSeed(seed, 'floor'));
    const openSegs = [];
    const blastedMouths = [];
    for (const s of slots) {
      if (s.segments) for (const g of s.segments) openSegs.push(g);
      if (s.kind === 'blasted') blastedMouths.push(s.mouth);
    }
    const ratio = TUNNEL_RX / TUNNEL_RY;
    if (forked === 'open') for (const w of fork) openSegs.push({ ax: w.start.x, ay: FORK_Y, az: w.start.z, bx: w.end.x, by: FORK_Y, bz: w.end.z, ra: w.size, rb: w.size });

    function tunnelDist(x, y, z) {
      let best = 1e9;
      for (let i = 0; i < openSegs.length; i++) {
        const g = openSegs[i];
        const bax = g.bx - g.ax, bay = (g.by - g.ay) * ratio, baz = g.bz - g.az;
        const pax = x - g.ax, pay = (y - g.ay) * ratio, paz = z - g.az;
        const t = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
        const dx = pax - bax * t, dy = pay - bay * t, dz = paz - baz * t;
        const r = TUNNEL_RX * (g.ra + (g.rb - g.ra) * t);
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
        if (d < best) best = d;
      }
      return best;
    }

    function floorY(x, z) {
      let f = 0.14 * nFloor.fbm(x * 0.32, 0.5, z * 0.32, 3) + 0.05 * nFloor.noise(x * 1.3, 7.1, z * 1.3);
      if (pool) {
        const dx = x - pool.x, dz = z - pool.z;
        const d2 = (dx * dx + dz * dz) / (pool.r * pool.r);
        if (d2 < 1) { const q = 1 - d2; f -= pool.depth * q * q * (1.4 - 0.4 * q); }
      }
      return f;
    }

    function airDist(x, y, z) {
      const c = chamberDist(x, y, z);
      const t = tunnelDist(x, y, z);
      let a = openSegs.length ? smin(c, t, 0.7) : c;
      // Keep a pocket of air around the camera spot.
      const cdx = x - cam.x, cdy = y - cam.y, cdz = z - cam.z;
      a = smin(a, Math.sqrt(cdx * cdx + cdy * cdy + cdz * cdz) - 1.1, 0.6);

      if (a > -1.9 && a < 1.9) {
        // Wall relief, weaker inside tunnels so the openings stay readable.
        const att = t < 1.4 ? 0.35 + 0.65 * clamp(t / 1.4, 0, 1) : 1;
        let d = nWall.fbm(x * 0.26, y * 0.2, z * 0.26, 3) * 0.95
              + nDetail.noise(x * 0.9, y * 0.38, z * 0.9) * 0.28;
        if (y > 0.55 * H) d += nDetail.noise(x * 1.7, y * 0.16, z * 1.7) * 0.3 * smoothstep(0.55 * H, H, y);
        a += d * att;
        for (let i = 0; i < blastedMouths.length; i++) {
          const m = blastedMouths[i];
          const dm = Math.sqrt((x - m.x) * (x - m.x) + (y - m.y) * (y - m.y) + (z - m.z) * (z - m.z));
          if (dm < 2.1) a += (nDetail.ridged(x * 2.3, y * 2.3, z * 2.3, 2) - 0.45) * 0.6 * (1 - dm / 2.1);
        }
      }
      for (let i = 0; i < doors.length; i++) {
        const door = doors[i];
        const px = x - door.cx, pz = z - door.cz;
        const d = px * door.dx + pz * door.dz;     // positive = behind the door
        const l = px * door.sx + pz * door.sz;     // sideways from the door axis
        const qa = Math.hypot(l / 2.35, (y - 1.4) / 2.75);
        a = smin(a, Math.max((qa - 1) * 2.35, -d - 1.7, d - 0.25), 0.5);
        // Behind the frame: room for the leaves to swing into.
        const qr = Math.hypot(l / 1.9, (y - 1.4) / 2.25);
        a = smin(a, Math.max((qr - 1) * 1.9, -d, d - 1.6), 0.15);
      }
      if (y < 1.2) a = smax(a, floorY(x, z) - y, 0.4);
      return a;
    }

    // --- Sampling grid -----------------------------------------------------
    let minX = -W - 1.8, maxX = W + 1.8, minZ = -D - 1.8, maxZ = DB + 1.8;
    for (const g of openSegs) {
      for (const p of [[g.ax, g.az], [g.bx, g.bz]]) {
        minX = Math.min(minX, p[0] - 2.6); maxX = Math.max(maxX, p[0] + 2.6);
        minZ = Math.min(minZ, p[1] - 2.6); maxZ = Math.max(maxZ, p[1] + 2.6);
      }
    }
    const minY = -0.9, maxY = Math.max(H, TUNNEL_Y + TUNNEL_RY + 0.6) + 1.5;
    const h = GRID_H;
    const nx = Math.ceil((maxX - minX) / h) + 1;
    const ny = Math.ceil((maxY - minY) / h) + 1;
    const nz = Math.ceil((maxZ - minZ) / h) + 1;
    const origin = [minX, minY, minZ];
    let field = null;

    function buildField() {
      field = new Float32Array(nx * ny * nz);
      let p = 0;
      for (let k = 0; k < nz; k++) {
        const z = minZ + k * h;
        for (let j = 0; j < ny; j++) {
          const yy = minY + j * h;
          for (let i = 0; i < nx; i++) {
            // The outer layer of the grid is always rock, so the mesh is closed.
            if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) field[p++] = 1;
            else field[p++] = airDist(minX + i * h, yy, z);
          }
        }
      }
      return field;
    }

    // Trilinear lookup into the sampled grid. Outside the grid is rock.
    function sample(x, y, z) {
      const fx = (x - minX) / h, fy = (y - minY) / h, fz = (z - minZ) / h;
      if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return 1;
      const i = fx | 0, j = fy | 0, k = fz | 0;
      const tx = fx - i, ty = fy - j, tz = fz - k;
      const b = i + nx * (j + ny * k), sy = nx, sz = nx * ny;
      const c00 = field[b] + (field[b + 1] - field[b]) * tx;
      const c10 = field[b + sy] + (field[b + sy + 1] - field[b + sy]) * tx;
      const c01 = field[b + sz] + (field[b + sz + 1] - field[b + sz]) * tx;
      const c11 = field[b + sy + sz] + (field[b + sy + sz + 1] - field[b + sy + sz]) * tx;
      const c0 = c00 + (c10 - c00) * ty, c1 = c01 + (c11 - c01) * ty;
      return c0 + (c1 - c0) * tz;
    }

    // Outward-facing surface normal (points from rock into air).
    function normalAt(x, y, z) {
      const e = h * 0.75;
      return norm(v3(
        sample(x - e, y, z) - sample(x + e, y, z),
        sample(x, y - e, z) - sample(x, y + e, z),
        sample(x, y, z - e) - sample(x, y, z + e)));
    }

    // March a ray through air until it meets rock.
    function raycast(o, dir, maxDist) {
      const d = norm(dir);
      let t = 0, prevT = 0;
      let v = sample(o.x, o.y, o.z);
      if (v >= 0) return null;
      const limit = maxDist || 30;
      while (t < limit) {
        prevT = t;
        t += Math.max(0.03, -v * 0.6);
        v = sample(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
        if (v >= 0) {
          let lo = prevT, hi = t;
          for (let i = 0; i < 12; i++) {
            const mid = (lo + hi) * 0.5;
            if (sample(o.x + d.x * mid, o.y + d.y * mid, o.z + d.z * mid) >= 0) hi = mid; else lo = mid;
          }
          const p = v3(o.x + d.x * hi, o.y + d.y * hi, o.z + d.z * hi);
          return { t: hi, point: p, normal: normalAt(p.x - d.x * 0.05, p.y - d.y * 0.05, p.z - d.z * 0.05) };
        }
      }
      return null;
    }

    function floorAt(x, z) {
      const hit = raycast(v3(x, 1.4, z), v3(0, -1, 0), 4);
      return hit ? hit.point.y : null;
    }

    if (pool) {
      // Water level: just below the lowest point of the rim, so it never spills.
      let lowest = 1e9;
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * Math.PI * 2;
        lowest = Math.min(lowest, floorY(pool.x + Math.cos(a) * pool.r, pool.z + Math.sin(a) * pool.r));
      }
      pool.level = lowest - 0.05;
    }

    return {
      seed, biome, W, D, DB, H, yc, HY, cam, camZ, slots, pool, landmark, doors, fork, forkCam,
      mouths: fork ? slots.concat(fork) : slots,   // every place that decorations keep clear
      tunnel: { y: TUNNEL_Y, rx: TUNNEL_RX, ry: TUNNEL_RY },
      grid: { nx, ny, nz, origin, h },
      chamberDist, halfWidth, airDist, floorY,
      buildField, sample, normalAt, raycast, floorAt,
      get field() { return field; },
    };
  }

  CaveShape.SLOT = SLOT;
  CaveShape.SLOT_NAMES = SLOT_NAMES;
  CaveShape.EYE_Y = EYE_Y;
  RDC.CaveShape = CaveShape;
  RDC.ShapeMath = { clamp, smoothstep, v3, add, sub, mul, len, norm, dist };
})(typeof window !== 'undefined' ? window : globalThis);
