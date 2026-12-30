/* Rogue Dice Caves — visible game states inside a cave (GDD 14.2 step 5):
 * locked doors, cracked walls, bomb glow, blasted openings, glowing eyes in a
 * passage, an item on the floor and the treasure chest. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  function v(o) { return new THREE.Vector3(o.x, o.y, o.z); }
  function keyHex(id) {
    const k = RDC.KEY_COLORS.find(c => c.id === id) || RDC.KEY_COLORS[0];
    return k.hex;
  }

  function glowSprite(ctx, color, size, opacity) {
    const mat = new THREE.SpriteMaterial({ map: RDC.Mat.glowTexture(), color, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: opacity === undefined ? 0.6 : opacity });
    const s = new THREE.Sprite(mat);
    s.scale.set(size, size, 1);
    s.renderOrder = 9;
    ctx.disposables.push(mat);
    return s;
  }

  function own(ctx, ...things) { ctx.disposables.push(...things); return things[0]; }

  const UP = new THREE.Vector3(0, 1, 0);

  // ---------------------------------------------------------------------------
  // Door: two heavy stone leaves in a masonry arch, with a key-colored lock
  // plate and a real keyhole. Returns { total, unlock, swing, stop, open(sec, from) }:
  // open() shows the opening at that second. The key flies in from the point
  // "from" and turns, then the leaves swing away from the player and stay open.

  const KEY_IN = 0.75, KEY_TURN = 1.05, SWING = 1.2, STOP = 2.8, DOOR_TOTAL = 3.2, DOOR_ANGLE = 1.45;

  function door(ctx, slotIndex, colorId, opened) {
    const { shape } = ctx;
    const s = shape.slots[slotIndex];
    if (!s || !s.open) return;
    const T = shape.tunnel;
    const color = new THREE.Color(keyHex(colorId));
    const rng = RDC.Rng.derive(ctx.seed, 'door' + slotIndex);
    const dir = v(s.mouthDir).setY(0).normalize();
    const c = new THREE.Vector3(s.mouth.x - dir.x * 0.25, 0, s.mouth.z - dir.z * 0.25);
    const fy = shape.floorAt(c.x, c.z);
    c.y = (fy === null ? 0 : fy) - 0.1;

    const openW = T.rx * 2 + 0.3, openH = T.y + T.ry + 0.2;
    const r = openW / 2, springY = openH - r;
    const grp = new THREE.Group();
    const stone = new THREE.Color(ctx.biome.ruinStone);

    // Masonry frame: stacked side blocks and wedge stones round the arch.
    const frameMat = own(ctx, RDC.Mat.rock({ color: stone.clone().multiplyScalar(1.15), flatShading: true,
      roughness: 0.92, bumpScale: 0.035, bumpFreq: 3, tint: 0.35 }));
    const box = own(ctx, new THREE.BoxGeometry(1, 1, 1));
    const bw = 0.58, depth = 0.85;
    let yy = 0;
    while (yy < springY - 0.1) {
      const h = Math.min(rng.range(0.5, 0.75), springY - yy);
      for (const sx of [-1, 1]) {
        const m = new THREE.Mesh(box, frameMat);
        const w = bw + rng.range(-0.05, 0.08);
        m.scale.set(w, h - 0.035, depth + rng.range(-0.06, 0.06));
        m.position.set(sx * (r + w / 2), yy + h / 2, rng.range(-0.03, 0.03));
        m.rotation.set(rng.range(-0.02, 0.02), rng.range(-0.03, 0.03), rng.range(-0.015, 0.015));
        grp.add(m);
      }
      yy += h;
    }
    const n = 9;
    let keystone = null;
    for (let i = 0; i < n; i++) {
      const a0 = Math.PI * i / n, a1 = Math.PI * (i + 1) / n, am = (a0 + a1) / 2;
      const isKey = i === (n - 1) / 2;
      const depthR = isKey ? bw * 1.3 : bw;
      const rc = r + depthR / 2;
      const m = new THREE.Mesh(box, frameMat);
      m.scale.set(rc * (a1 - a0) - 0.035, depthR, depth + (isKey ? 0.12 : rng.range(-0.05, 0.05)));
      m.position.set(Math.cos(am) * rc, springY + Math.sin(am) * rc, isKey ? 0.06 : 0);
      m.rotation.z = am + Math.PI / 2;
      grp.add(m);
      if (isKey) keystone = m;
    }

    // Two heavy stone leaves. Both are built as the right one, hinge at x = 0
    // and free edge at x = -r; the left one is its mirror image. Everything of
    // the lock is cut in half, so it parts with them.
    const lockY = Math.min(1.45, springY - 0.15), mid = -r;
    const leafShape = new THREE.Shape();
    leafShape.moveTo(mid + 0.06, 0);
    leafShape.lineTo(0.06, 0);
    leafShape.lineTo(0.06, springY);
    leafShape.absarc(mid, springY, r + 0.06, 0, Math.acos(0.06 / (r + 0.06)), false);
    leafShape.lineTo(mid + 0.06, 0);
    const leafGeom = own(ctx, new THREE.ExtrudeGeometry(leafShape,
      { depth: 0.45, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1, curveSegments: 14 }));
    leafGeom.translate(0, 0, -0.42);
    const bossGeom = own(ctx, new THREE.CylinderGeometry(0.46, 0.5, 0.16, 18, 1, false, 0, Math.PI));
    const ringGeom = own(ctx, new THREE.TorusGeometry(0.39, 0.022, 8, 24, Math.PI));
    // Right half of the round plate, with the right half of the keyhole cut out of its straight edge.
    const K = 1.55, kr = 0.065 * K, kc = 0.04 * K, tw = 0.028 * K, bottom = kc - 0.19 * K, al = Math.acos(tw / kr);
    const plateShape = new THREE.Shape();
    plateShape.moveTo(0.002, -0.27);
    plateShape.absarc(0, 0, 0.27, -Math.PI / 2, Math.PI / 2, false);
    plateShape.lineTo(0.002, kc + kr);
    plateShape.absarc(0, kc, kr, Math.PI / 2, -al, true);
    plateShape.lineTo(0.055 * K, bottom);
    plateShape.lineTo(0.002, bottom);
    const plateGeom = own(ctx, new THREE.ExtrudeGeometry(plateShape,
      { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.006, bevelSegments: 1, curveSegments: 18 }));
    const holeGeom = own(ctx, new THREE.PlaneGeometry(0.105, 0.415));
    const grooveMat = own(ctx, new THREE.MeshBasicMaterial({ color: 0x050409 }));
    const blackMat = own(ctx, new THREE.MeshBasicMaterial({ color: 0x000000 }));
    const glowMat = own(ctx, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.2) }));   // the marks above, always lit
    const ringMat = own(ctx, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(2.2) }));   // goes out when the door opens
    const plateMat = own(ctx, new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.9,
      emissive: color, emissiveIntensity: 0.25 }));
    const leaves = [-1, 1].map((sx) => {
      const leaf = new THREE.Group(), space = { value: new THREE.Matrix4() };
      leaf.position.x = sx * r;
      leaf.scale.x = sx;
      const slabMat = own(ctx, RDC.Mat.rock({ color: stone.clone().multiplyScalar(0.6), flatShading: false,
        roughness: 0.95, bumpScale: 0.05, bumpFreq: 2.4, tint: 0.4, space }));
      const panelMat = own(ctx, RDC.Mat.rock({ color: stone.clone().multiplyScalar(1.0), flatShading: true,
        roughness: 0.9, bumpScale: 0.03, bumpFreq: 3, tint: 0.3, space }));
      const put = (geom, mat, x, y, z) => { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); leaf.add(m); return m; };
      for (const m of [slabMat, panelMat]) m.emissive.copy(stone).lerp(color, 0.35);   // light of the lock on the stone, see open()
      put(leafGeom, slabMat, 0, 0, 0);
      put(box, grooveMat, mid + 0.025, openH / 2, -0.17).scale.set(0.05, openH - 0.05, 0.34);
      // Carved panels, raised from the slab.
      for (const [py, ph] of [[0.75, 1.0], [springY + 0.15, 0.9]]) put(box, panelMat, mid / 2, py, 0.1).scale.set(r - 0.42, ph, 0.08);
      // Lock: a stone boss with a glowing ring and a metal plate with a keyhole, black behind it.
      put(bossGeom, panelMat, mid, lockY, 0.14).rotation.x = Math.PI / 2;
      put(ringGeom, ringMat, mid, lockY, 0.225).rotation.z = -Math.PI / 2;
      put(plateGeom, plateMat, mid, lockY, 0.225);
      put(holeGeom, blackMat, mid + 0.0525, lockY - 0.0375, 0.223);
      grp.add(leaf);
      return { sx, leaf, space, mats: [slabMat, panelMat], closed: new THREE.Matrix4() };
    });
    // Rune marks on the keystone.
    const runeGeom = own(ctx, new THREE.PlaneGeometry(0.06, 0.24));
    for (const rx of [-0.12, 0, 0.12]) {
      const m = new THREE.Mesh(runeGeom, glowMat);
      m.position.set(rx, springY + r + bw * 0.65, 0.52);
      m.rotation.z = rx * 2;
      grp.add(m);
    }
    const glow = glowSprite(ctx, color, 1.1, 0.25);
    glow.position.set(0, lockY, 0.12);
    grp.add(glow);

    grp.position.copy(c);
    grp.lookAt(c.clone().sub(dir));
    ctx.group.add(grp);
    for (const l of leaves) { l.leaf.updateWorldMatrix(true, false); l.closed.copy(l.leaf.matrixWorld); }

    // The key, dust from the arch and dust that the leaves push along the floor.
    const rotor = new THREE.Group(), key = buildItem(ctx, 'key', colorId);
    key.scale.setScalar(1.6);
    // Paler than the lock, or it is lost in front of it.
    const metal = key.children[0].material, white = new THREE.Color(0xffffff);   // one material for the whole key
    metal.color.lerp(white, 0.4); metal.emissive.copy(color).lerp(white, 0.25); metal.emissiveIntensity = 0.7;
    rotor.add(key); rotor.visible = false;
    grp.add(rotor);
    const dustColor = stone.clone().lerp(new THREE.Color(0xffffff), 0.25), puffs = [];
    if (!opened) for (let i = 0; i < 18; i++) {
      const s2 = glowSprite(ctx, dustColor, 1, 0), high = i < 10, a = high ? Math.PI * (0.12 + 0.76 * (i + rng.range(0, 0.8)) / 10) : 0;
      s2.material.blending = THREE.NormalBlending;
      s2.visible = false;
      grp.add(s2);
      puffs.push(high ? { s: s2, x: Math.cos(a) * r * 0.96, y: springY + Math.sin(a) * r * 0.96, z: 0.35, vx: 0, vy: -rng.range(0.7, 1.3), at: SWING + rng.range(0, 0.9), life: rng.range(0.7, 1.2), size: rng.range(0.25, 0.5) }
        : { s: s2, x: rng.range(-1, 1) * r * 0.8, y: 0.2, z: 0.2, vx: rng.range(-0.5, 0.5), vy: rng.range(0.05, 0.2), at: SWING + rng.range(0.1, 0.9), life: rng.range(0.9, 1.3), size: rng.range(0.6, 1.1) });
    }

    let lit = 1, start = null;
    const smooth = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
    function open(sec, from) {
      if (from && !start) start = grp.worldToLocal(from.clone());
      // The key: a flight with half a turn, in, a quarter turn, gone in a flash.
      rotor.visible = !!start && sec < SWING - 0.05;
      if (rotor.visible) {
        const k = smooth(0, 0.6, sec), hold = new THREE.Vector3(0, lockY + kc, 0.75);
        rotor.position.copy(start).lerp(hold, k);
        rotor.position.y += Math.sin(k * Math.PI) * 0.25;
        rotor.position.z -= 0.72 * smooth(0.6, KEY_IN, sec);
        // Seen from the side on the way, then it tips over and points into the door.
        key.rotation.x = smooth(0.3, 0.6, sec) * Math.PI / 2;
        rotor.rotation.z = -Math.PI / 2 + (1 - k) * 2.2 - smooth(KEY_IN + 0.05, KEY_TURN, sec) * Math.PI / 2;
      }
      // The ring flares when the lock gives way, then goes out.
      lit = sec < KEY_TURN - 0.1 ? 1 : sec < SWING ? 1 + 2.2 * smooth(KEY_TURN - 0.1, KEY_TURN, sec) : 0.12 + 3.08 * (1 - smooth(SWING, STOP, sec));
      plateMat.emissiveIntensity = Math.min(1, 0.05 + 0.2 * lit);
      // Heavy leaves: slow to start, a small bounce at the end.
      const k = Math.max(0, Math.min(1, (sec - SWING) / (STOP - SWING))), e = Math.pow(k, 2.2) * (1 + 1.2 * (1 - k));
      const after = Math.max(0, sec - STOP), ang = DOOR_ANGLE * e - (after > 0 ? 0.035 * Math.sin(after * 14) * Math.exp(-after * 9) : 0);
      for (const l of leaves) {
        l.mats[0].emissiveIntensity = 0.02 + 0.05 * lit; l.mats[1].emissiveIntensity = 0.03 + 0.09 * lit;
        l.leaf.rotation.y = -l.sx * ang;
        l.leaf.updateWorldMatrix(true, false);
        l.space.value.copy(l.leaf.matrixWorld).invert().premultiply(l.closed);
      }
      for (const p of puffs) {
        const a = (sec - p.at) / p.life, on = a > 0 && a < 1;
        p.s.visible = on;
        if (!on) continue;
        p.s.position.set(p.x + p.vx * a, p.y + p.vy * a * (p.vy < 0 ? 0.4 + a : 1), p.z + a * 0.3);
        p.s.scale.setScalar(p.size * (0.6 + a));
        p.s.material.opacity = 0.3 * Math.sin(Math.PI * Math.sqrt(a));
      }
    }
    open(opened ? DOOR_TOTAL : 0);
    ctx.glowSources.push({ p: c.clone().add(new THREE.Vector3(0, lockY, 0)).addScaledVector(dir, -0.6), color, intensity: 0.4, radius: 1.5 });
    ctx.updaters.push((t) => {
      const k = 0.8 + 0.2 * Math.sin(t * 2.1);
      glowMat.color.copy(color).multiplyScalar(1.5 + 1.0 * k);
      ringMat.color.copy(color).multiplyScalar((1.5 + 1.0 * k) * lit);
      glow.material.opacity = Math.max(0, lit - 0.12) * (0.18 + 0.12 * k);
    });
    (ctx.doors = ctx.doors || {})[slotIndex] = { total: DOOR_TOTAL, unlock: 0.6, swing: SWING, stop: STOP, open };
  }

  // ---------------------------------------------------------------------------
  // Cracked wall: thin dark fractures drawn onto the rock itself, with a faint
  // warm light inside them. The lines follow the real wall surface.

  function crackedWall(ctx, slotIndex) {
    const { shape } = ctx;
    const s = shape.slots[slotIndex];
    if (!s || s.kind !== 'niche') return null;
    const cam = v(shape.cam);
    const target = new THREE.Vector3(s.mouth.x, shape.tunnel.y, s.mouth.z);
    const hit = shape.raycast(shape.cam, target.clone().sub(cam), 40);
    if (!hit) return null;
    const P = v(hit.point);
    const N = v(hit.normal); N.y *= 0.3; N.normalize();
    const Tn = new THREE.Vector3().crossVectors(UP, N).normalize();
    const Bn = new THREE.Vector3().crossVectors(N, Tn).normalize();
    const rng = RDC.Rng.derive(ctx.seed, 'crack' + slotIndex);
    const floorV = -(P.y - 0.05);

    // Branching fracture lines in wall coordinates (metres).
    const lines = [];
    function branch(u, w, ang, width, depth) {
      const pts = [[u, w]];
      const steps = rng.int(6, 11);
      for (let i = 0; i < steps; i++) {
        ang += rng.range(-0.5, 0.5);
        const l = rng.range(0.07, 0.15);
        u += Math.cos(ang) * l; w += Math.sin(ang) * l;
        if (Math.abs(u) > 1.15 || w > 1.35 || w < floorV) break;
        pts.push([u, w]);
        if (depth < 3 && rng.chance(0.14)) branch(u, w, ang + rng.sign() * rng.range(0.5, 1.0), width * 0.5, depth + 1);
      }
      if (pts.length > 1) lines.push({ pts, width });
    }
    const cu = rng.range(-0.15, 0.15), cw = rng.range(-0.1, 0.25);
    const arms = rng.int(4, 5);
    for (let i = 0; i < arms; i++) branch(cu, cw, (i / arms) * Math.PI * 2 + rng.range(-0.35, 0.35), rng.range(0.08, 0.11), 1);

    const dark = { pos: [], uv: [], idx: [] }, glow = { pos: [], uv: [], idx: [] }, rim = { pos: [], uv: [], idx: [] };
    function project(u, w) {
      const o = P.clone().addScaledVector(N, 1.2).addScaledVector(Tn, u).addScaledVector(Bn, w);
      const h = shape.raycast(o, N.clone().negate(), 3);
      return h ? { p: v(h.point), n: v(h.normal) } : null;
    }
    function ribbon(buf, pts, widths, lift) {
      const base = buf.pos.length / 3;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(pts.length - 1, i + 1)].p;
        const d = b.clone().sub(a);
        const side = new THREE.Vector3().crossVectors(d, pts[i].n).normalize().multiplyScalar(widths[i] / 2);
        const c0 = pts[i].p.clone().addScaledVector(pts[i].n, lift);
        buf.pos.push(c0.x - side.x, c0.y - side.y, c0.z - side.z, c0.x + side.x, c0.y + side.y, c0.z + side.z);
        buf.uv.push(0, 0, 1, 0);
        if (i < pts.length - 1) { const q = base + i * 2; buf.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
    }
    for (const l of lines) {
      // Resample every 4 cm and drop onto the rock.
      const pts = [], widths = [];
      let total = 0;
      const segs = [];
      for (let i = 1; i < l.pts.length; i++) {
        const len = Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1]);
        segs.push(len); total += len;
      }
      let run = 0;
      for (let i = 1; i < l.pts.length; i++) {
        const [u0, w0] = l.pts[i - 1], [u1, w1] = l.pts[i];
        const k = Math.max(1, Math.round(segs[i - 1] / 0.04));
        for (let j = (i === 1 ? 0 : 1); j <= k; j++) {
          const t = j / k;
          const pr = project(u0 + (u1 - u0) * t, w0 + (w1 - w0) * t);
          if (!pr) continue;
          const along = (run + segs[i - 1] * t) / total;
          pts.push(pr);
          widths.push(l.width * (1 - 0.8 * along) * rng.range(0.6, 1.25));
        }
        run += segs[i - 1];
      }
      if (pts.length < 2) continue;
      ribbon(dark, pts, widths, 0.014);
      ribbon(glow, pts, widths.map(w => w * 0.55), 0.018);
    }
    function mesh(buf, mat, order) {
      const g = own(ctx, new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
      g.setIndex(buf.idx);
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = order;
      ctx.group.add(m);
      return m;
    }
    const darkMat = own(ctx, new THREE.MeshBasicMaterial({ color: 0x030206, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const warm = new THREE.Color('#ff9a4a');
    const glowMat = own(ctx, new THREE.MeshBasicMaterial({ color: warm, map: RDC.Mat.stripTexture(), transparent: true,
      opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const rimMat = own(ctx, new THREE.MeshStandardMaterial({ color: new THREE.Color(ctx.biome.rock.light).multiplyScalar(1.3),
      roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    mesh(dark, darkMat, 1);
    mesh(glow, glowMat, 8);

    // Chips of rock fallen at the foot of the cracked wall.
    const fy = shape.floorAt(P.x + N.x * 0.6, P.z + N.z * 0.6);
    if (fy !== null) {
      const geom = RDC.Props.geometry.stoneGeometry(RDC.hashSeed(ctx.seed, 'chips'), 1);
      const mat = own(ctx, RDC.Mat.rock({ flatShading: true, roughness: 0.85, bumpScale: 0.02, bumpFreq: 5, tint: 0.3 }));
      const count = 9;
      const im = new THREE.InstancedMesh(geom, mat, count);
      const m4 = new THREE.Matrix4(), col = new THREE.Color(ctx.biome.rock.light);
      for (let i = 0; i < count; i++) {
        const sz = rng.range(0.04, 0.14);
        const p = P.clone().addScaledVector(Tn, rng.range(-0.9, 0.9)).addScaledVector(N, rng.range(0.25, 0.8));
        const f = shape.floorAt(p.x, p.z);
        p.y = (f === null ? fy : f) + sz * 0.3;
        m4.compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-1, 1), rng.range(0, 6.3), rng.range(-1, 1))),
          new THREE.Vector3(sz, sz * 0.7, sz));
        im.setMatrixAt(i, m4);
        im.setColorAt(i, col);
      }
      im.frustumCulled = false;
      ctx.group.add(im);
      ctx.disposables.push(geom);
    }

    ctx.updaters.push((t) => {
      glowMat.opacity = ctx.states && ctx.states.bombGlow ? 0.7 + 0.3 * Math.sin(t * 3.2) : 0.0;
    });
    return { point: P, normal: N };
  }

  // Faint glow on every wall that a bomb could break (GDD 4.5).
  // slots (optional): only these walls, cracked ones included.
  function bombGlow(ctx, plugInfo, slots) {
    const { shape } = ctx;
    const color = new THREE.Color('#ffd68a');
    for (const s of shape.slots) {
      if (s.open || (slots ? !slots.includes(s.index) : s.index === 2)) continue;
      let point, normal;
      if (s.kind === 'niche' && !slots) continue;
      else {
        const d = new THREE.Vector3(s.mouth.x - shape.cam.x, s.mouth.y - shape.cam.y, s.mouth.z - shape.cam.z);
        const hit = shape.raycast(shape.cam, d, 30);
        if (!hit) continue;
        point = v(hit.point); normal = v(hit.normal);
      }
      const mat = own(ctx, new THREE.MeshBasicMaterial({ map: RDC.Mat.ringTexture(), color, transparent: true,
        depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0.5, side: THREE.DoubleSide }));   // over the bumps of the wall
      const ring = new THREE.Mesh(own(ctx, new THREE.PlaneGeometry(2.4, 2.8)), mat);
      ring.position.copy(point).addScaledVector(normal, 0.25);
      ring.lookAt(ring.position.clone().add(normal));
      ring.renderOrder = 9;
      ctx.group.add(ring);
      const g = glowSprite(ctx, color, 2.2, 0.25);
      g.position.copy(point).addScaledVector(normal, 0.4);
      ctx.group.add(g);
      const phase = s.index * 1.7;
      ctx.updaters.push((t) => {
        const k = 0.5 + 0.5 * Math.sin(t * 2.6 + phase);
        mat.opacity = 0.25 + 0.35 * k;
        g.material.opacity = 0.12 + 0.18 * k;
      });
    }
  }

  // Rubble scattered around an opening made by a bomb.
  function blastRubble(ctx, slotIndex) {
    const { shape } = ctx;
    const s = shape.slots[slotIndex];
    if (!s || s.kind !== 'blasted') return;
    const rng = RDC.Rng.derive(ctx.seed, 'rubble' + slotIndex);
    const geom = RDC.Props.geometry.stoneGeometry(RDC.hashSeed(ctx.seed, 'rubblegeo'), 1);
    const mat = own(ctx, RDC.Mat.rock({ flatShading: true, roughness: 0.85, bumpScale: 0.02, bumpFreq: 5, tint: 0.3 }));
    const items = [];
    const col = new THREE.Color(ctx.biome.rock.light);
    const soot = new THREE.Color(ctx.biome.rock.wet);
    const dir = v(s.mouthDir).setY(0).normalize();
    for (let i = 0; i < 40 && items.length < 22; i++) {
      const a = rng.range(-1.3, 1.3), r = rng.range(0.4, 2.0), sz = rng.range(0.06, 0.28), sh = rng.next();
      // Spread toward the chamber, in front of the opening.
      const back = dir.clone().negate();
      const side = new THREE.Vector3(-back.z, 0, back.x);
      const x = s.mouth.x + back.x * r * Math.cos(a) + side.x * r * Math.sin(a);
      const z = s.mouth.z + back.z * r * Math.cos(a) + side.z * r * Math.sin(a);
      if (ctx.rules.nearCamera(x, z, 1.2)) continue;
      const fy = shape.floorAt(x, z);
      if (fy === null) continue;
      items.push({ p: new THREE.Vector3(x, fy + sz * 0.3, z),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-1, 1), rng.range(0, 6.3), rng.range(-1, 1))),
        s: new THREE.Vector3(sz, sz * 0.7, sz * 1.1), c: col.clone().lerp(soot, sh * 0.6) });
    }
    const mesh = new THREE.InstancedMesh(geom, mat, Math.max(1, items.length));
    const m = new THREE.Matrix4();
    items.forEach((it, i) => { m.compose(it.p, it.q, it.s); mesh.setMatrixAt(i, m); mesh.setColorAt(i, it.c); });
    mesh.count = items.length;
    mesh.frustumCulled = false;
    ctx.group.add(mesh);
    ctx.disposables.push(geom);
    blastEmbers(ctx, s, items, rng);
  }

  // Small embers still glowing on the broken rock round the opening and among the rubble.
  function blastEmbers(ctx, s, rubble, rng) {
    const { shape } = ctx;
    const dir = v(s.mouthDir).setY(0).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const center = new THREE.Vector3(s.mouth.x, shape.tunnel.y, s.mouth.z);
    const pos = [], seeds = [];
    for (let i = 0; i < 120 && pos.length / 3 < 160; i++) {
      const ang = rng.range(0, Math.PI * 2), along = rng.range(-0.4, 1.0);
      const out = side.clone().multiplyScalar(Math.cos(ang)).add(new THREE.Vector3(0, Math.sin(ang), 0));
      const o = center.clone().addScaledVector(dir, along);
      const hit = shape.raycast(o, out, 3);
      if (!hit) continue;
      // Small clusters of 1-3 embers in the same crack read better than single dots.
      const k = 1 + Math.floor(rng.next() * 3);
      for (let j = 0; j < k; j++) {
        const p = v(hit.point).addScaledVector(v(hit.normal), 0.03)
          .add(new THREE.Vector3(rng.range(-0.06, 0.06), rng.range(-0.06, 0.06), rng.range(-0.06, 0.06)));
        pos.push(p.x, p.y, p.z); seeds.push(rng.next());
      }
    }
    for (const it of rubble) {
      if (!rng.chance(0.6)) continue;
      pos.push(it.p.x + rng.range(-0.08, 0.08), it.p.y + it.s.y * 0.5, it.p.z + rng.range(-0.08, 0.08));
      seeds.push(rng.next());
    }
    if (!pos.length) return;
    const geom = own(ctx, new THREE.BufferGeometry());
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geom.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    const mat = own(ctx, new THREE.ShaderMaterial({
      uniforms: { uTime: RDC.Mat.shared.uTime, uScale: { value: (window.devicePixelRatio || 1) * window.innerHeight / 900 } },
      vertexShader: `
        attribute float aSeed; uniform float uTime; uniform float uScale;
        varying float vHeat;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          vHeat = 0.55 + 0.45 * sin(uTime * (1.5 + aSeed * 4.0) + aSeed * 40.0) * sin(uTime * 0.9 + aSeed * 13.0);
          gl_PointSize = uScale * (4.0 + aSeed * 7.0) * (0.6 + 0.4 * vHeat) * (6.0 / -mv.z);
        }`,
      fragmentShader: `
        varying float vHeat;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          vec3 c = mix(vec3(1.0, 0.25, 0.05), vec3(1.0, 0.8, 0.35), a * vHeat);
          gl_FragColor = vec4(c * (1.5 + 2.0 * vHeat), a * a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const pts = new THREE.Points(geom, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 9;
    ctx.group.add(pts);
    const warm = new THREE.Color('#ff6a2a');
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const p = center.clone().addScaledVector(side, Math.cos(a) * 1.0).add(new THREE.Vector3(0, Math.sin(a) * 1.2, 0));
      ctx.glowSources.push({ p, color: warm, intensity: 0.35, radius: 1.1 });
    }
  }

  // ---------------------------------------------------------------------------
  // Glowing eyes in a passage (GDD 4.3)

  // `style` (optional, from a monster): { color, r, gap, low, high, round }.
  function eyes(ctx, slotIndex, count, elite, style) {
    const { shape } = ctx;
    const s = shape.slots[slotIndex];
    if (!s || !s.open) return;
    const rng = RDC.Rng.derive(ctx.seed, 'eyes' + slotIndex);
    const path = s.fullPath;
    const a = path[1], b = path[2];
    const base = new THREE.Vector3(a.x + (b.x - a.x) * 0.85, 0, a.z + (b.z - a.z) * 0.85);
    const dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const st = style || {};
    const color = new THREE.Color(st.color || (elite ? '#ff2e2e' : '#ffe066'));
    const eyeR = st.r || (elite ? 0.075 : 0.045), gap = st.gap || (elite ? 0.3 : 0.17);
    const eyeGeom = own(ctx, new THREE.SphereGeometry(1, 12, 8));
    const n = elite ? 1 : Math.max(1, Math.min(3, count));
    for (let i = 0; i < n; i++) {
      const pair = new THREE.Group();
      const mat = own(ctx, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(elite ? 4 : 3), fog: false }));
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(eyeGeom, mat);
        e.scale.set(eyeR * (st.round ? 1 : 1.25), eyeR * (st.round ? 1.1 : 0.8), eyeR * 0.6);
        e.position.set(sx * gap / 2, 0, 0);
        e.rotation.z = st.round ? 0 : -sx * 0.25;
        pair.add(e);
      }
      const g = glowSprite(ctx, color, elite ? 1.1 : 0.55, 0.45);
      g.material.fog = false;
      pair.add(g);
      const lateral = n === 1 ? 0 : (i - (n - 1) / 2) * 0.75;
      const height = st.low !== undefined ? rng.range(st.low, st.high) : elite ? shape.tunnel.y + 0.35 : 0.7 + rng.range(0, 1.3);
      const depth = rng.range(-0.3, 0.5);
      pair.position.copy(base).addScaledVector(side, lateral).addScaledVector(dir, depth);
      pair.position.y = height;
      pair.lookAt(shape.cam.x, shape.cam.y, shape.cam.z);
      ctx.group.add(pair);
      const blinkSeed = rng.range(0, 100), blinkRate = rng.range(2.5, 5.5), y0 = height;
      ctx.updaters.push((t) => {
        const ph = (t + blinkSeed) % blinkRate;
        const open = ph < 0.12 ? Math.abs(ph - 0.06) / 0.06 : 1;
        for (const e of pair.children) if (e.isMesh) e.scale.y = eyeR * (st.round ? 1.1 : 0.8) * Math.max(0.08, open);
        pair.position.y = y0 + Math.sin(t * 1.2 + blinkSeed) * 0.03;
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Items on the floor

  function buildItem(ctx, type, colorId) {
    const g = new THREE.Group();
    if (type === 'bomb') {
      const body = own(ctx, new THREE.MeshStandardMaterial({ color: 0x24243a, roughness: 0.35, metalness: 0.6 }));
      const ball = new THREE.Mesh(own(ctx, new THREE.SphereGeometry(0.16, 24, 16)), body);
      ball.position.y = 0.16;
      const capMat = own(ctx, new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.4, metalness: 0.8 }));
      const cap = new THREE.Mesh(own(ctx, new THREE.CylinderGeometry(0.05, 0.06, 0.06, 12)), capMat);
      cap.position.y = 0.33;
      const fuseMat = own(ctx, new THREE.MeshStandardMaterial({ color: 0xc8b48a, roughness: 0.9 }));
      const fuse = new THREE.Mesh(own(ctx, new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6)), fuseMat);
      fuse.position.set(0.03, 0.4, 0); fuse.rotation.z = -0.5;
      const spark = glowSprite(ctx, new THREE.Color('#ffb04a'), 0.22, 0.9);
      spark.position.set(0.06, 0.46, 0);
      g.add(ball, cap, fuse, spark);
      ctx.updaters.push((t) => { const k = 0.7 + 0.3 * Math.sin(t * 23) * Math.sin(t * 7); spark.scale.set(0.2 * k + 0.08, 0.2 * k + 0.08, 1); });
    } else if (type === 'key') {
      const c = new THREE.Color(keyHex(colorId));
      const mat = own(ctx, new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.85, emissive: c, emissiveIntensity: 0.45 }));
      const ring = new THREE.Mesh(own(ctx, new THREE.TorusGeometry(0.08, 0.022, 10, 28)), mat);
      ring.position.y = 0.3;
      const shaft = new THREE.Mesh(own(ctx, new THREE.CylinderGeometry(0.018, 0.018, 0.26, 10)), mat);
      shaft.position.y = 0.09;
      const t1 = new THREE.Mesh(own(ctx, new THREE.BoxGeometry(0.07, 0.03, 0.025)), mat);
      t1.position.set(0.04, 0.0, 0);
      const t2 = new THREE.Mesh(own(ctx, new THREE.BoxGeometry(0.05, 0.03, 0.025)), mat);
      t2.position.set(0.03, 0.05, 0);
      const glow = glowSprite(ctx, c, 0.6, 0.5);
      glow.position.y = 0.2;
      g.add(ring, shaft, t1, t2, glow);
      g.children.forEach(ch => { if (ch.isMesh) ch.position.y += 0.08; });
    } else if (type === 'potion') {
      const prof = [[0.0, 0], [0.09, 0.005], [0.13, 0.06], [0.135, 0.12], [0.11, 0.19], [0.045, 0.24], [0.04, 0.32], [0.05, 0.34]];
      const glass = own(ctx, new THREE.MeshPhysicalMaterial({ color: 0xdfe8ff, roughness: 0.05, metalness: 0, transparent: true,
        opacity: 0.35, clearcoat: 1, depthWrite: false }));
      const bottle = new THREE.Mesh(own(ctx, new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), 24)), glass);
      const liquidMat = own(ctx, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3b5c').multiplyScalar(1.6) }));
      const liquid = new THREE.Mesh(own(ctx, new THREE.SphereGeometry(0.115, 20, 14)), liquidMat);
      liquid.position.y = 0.1; liquid.scale.y = 0.85;
      const corkMat = own(ctx, new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.9 }));
      const cork = new THREE.Mesh(own(ctx, new THREE.CylinderGeometry(0.038, 0.034, 0.06, 10)), corkMat);
      cork.position.y = 0.355;
      const glow = glowSprite(ctx, new THREE.Color('#ff4a6a'), 0.7, 0.45);
      glow.position.y = 0.12;
      bottle.renderOrder = 10;
      g.add(liquid, bottle, cork, glow);
    } else if (type === 'smoke') {
      const mat = own(ctx, new THREE.MeshStandardMaterial({ color: 0x9aa6c8, roughness: 0.95 }));
      const bag = new THREE.Mesh(own(ctx, new THREE.SphereGeometry(0.14, 20, 14)), mat);
      bag.position.y = 0.13; bag.scale.y = 0.9;
      const neck = new THREE.Mesh(own(ctx, new THREE.ConeGeometry(0.07, 0.12, 12)), mat);
      neck.position.y = 0.3; neck.rotation.x = Math.PI;
      const cordMat = own(ctx, new THREE.MeshStandardMaterial({ color: 0x5a4a7a, roughness: 0.7 }));
      const cord = new THREE.Mesh(own(ctx, new THREE.TorusGeometry(0.045, 0.012, 8, 20)), cordMat);
      cord.position.y = 0.25; cord.rotation.x = Math.PI / 2;
      g.add(bag, neck, cord);
      const wisps = [];
      for (let i = 0; i < 3; i++) {
        const w = glowSprite(ctx, new THREE.Color('#c8d4ff'), 0.25, 0.25);
        w.material.blending = THREE.NormalBlending;
        g.add(w); wisps.push(w);
      }
      ctx.updaters.push((t) => wisps.forEach((w, i) => {
        const ph = (t * 0.4 + i / 3) % 1;
        w.position.set(Math.sin(t + i * 2) * 0.05, 0.35 + ph * 0.4, Math.cos(t * 0.8 + i) * 0.05);
        w.material.opacity = 0.3 * Math.sin(ph * Math.PI);
        w.scale.setScalar(0.15 + ph * 0.3);
      }));
    }
    return g;
  }

  function floorHighlight(ctx, x, z, color, radius) {
    const fy = ctx.shape.floorAt(x, z);
    const mat = own(ctx, new THREE.MeshBasicMaterial({ map: RDC.Mat.glowTexture(), color, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.35 }));
    const m = new THREE.Mesh(own(ctx, new THREE.PlaneGeometry(radius * 2, radius * 2)), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, (fy === null ? 0 : fy) + 0.03, z);
    m.renderOrder = 9;
    ctx.group.add(m);
    return { mesh: m, mat, y: fy === null ? 0 : fy };
  }

  function item(ctx, type, colorId) {
    if (!type || type === 'none') return;
    const x = -0.95, z = -1.3;
    const colors = { bomb: '#ffb36b', key: keyHex(colorId), potion: '#ff4a6a', smoke: '#b8c6ff' };
    const hl = floorHighlight(ctx, x, z, new THREE.Color(colors[type]), 0.55);
    const g = buildItem(ctx, type, colorId);
    g.position.set(x, hl.y, z);
    ctx.group.add(g);
    ctx.updaters.push((t) => {
      g.position.y = hl.y + 0.06 + Math.sin(t * 2) * 0.03;
      g.rotation.y = t * 0.8;
      hl.mat.opacity = 0.28 + 0.1 * Math.sin(t * 2);
    });
  }

  // ---------------------------------------------------------------------------
  // Treasure chest

  // The model is in chest.js.

  function chest(ctx, look) {
    const x = 0, z = -2.7, gold = new THREE.Color('#ffc35a');
    const hl = floorHighlight(ctx, x, z, gold, 1.2), box = RDC.Chest.build(ctx, look);
    box.group.position.set(x, hl.y, z);
    box.group.rotation.y = 0.16;   // a little of its side shows
    ctx.group.add(box.group);
    ctx.glowSources.push({ p: new THREE.Vector3(x, hl.y + 0.6, z + 0.2), color: gold, intensity: 0.6, radius: 1.6 });
    ctx.updaters.push((t) => { box.update(t); hl.mat.opacity = 0.25 + 0.1 * (0.8 + 0.2 * Math.sin(t * 1.8)); });
    return box;
  }

  // Where monsters will stand in battle (up to 3).
  function stageMarker(ctx) {
    const spots = [[-1.05, -2.3], [0, -2.75], [1.05, -2.3]];
    for (const [x, z] of spots) {
      const fy = ctx.shape.floorAt(x, z);
      const mat = own(ctx, new THREE.MeshBasicMaterial({ map: RDC.Mat.ringTexture(), color: 0xff7a7a, transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.4 }));
      const m = new THREE.Mesh(own(ctx, new THREE.PlaneGeometry(1.0, 1.0)), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, (fy === null ? 0 : fy) + 0.03, z);
      m.renderOrder = 9;
      ctx.group.add(m);
    }
  }

  function apply(ctx, states) {
    ctx.states = states || {};
    const st = ctx.states;
    let plug = null;
    for (const s of ctx.shape.slots) {
      if (s.kind === 'niche') plug = crackedWall(ctx, s.index) || plug;
      if (s.kind === 'blasted') blastRubble(ctx, s.index);
    }
    for (const d of st.doors || []) door(ctx, d.slot, d.color, d.open);
    if (st.bombGlow) bombGlow(ctx, plug);
    if (st.eyes && st.eyes.slot !== null && st.eyes.slot !== undefined && st.eyes.slot >= 0) eyes(ctx, st.eyes.slot, st.eyes.count, st.eyes.elite, st.eyes.style);
    if (st.item) item(ctx, st.item, st.itemColor);
    if (st.chest) chest(ctx);
    if (st.stage) stageMarker(ctx);
  }

  // parts: the pieces js/render/caveThings.js puts into a cave that is already built.
  RDC.GameStates = { apply, parts: { own, glowSprite, keyHex, bombGlow, eyes, buildItem, floorHighlight, chest } };
})(typeof window !== 'undefined' ? window : globalThis);
