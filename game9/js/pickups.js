// ============================================================================
// pickups.js — everything worth flying into: rings, light motes and the repair cross.
//
// level.js places them on (or near) the safe line; game.js decides when one is taken; this file owns the
// meshes and their animation. Positions are in canyon coordinates (x, y, s). Rings and repairs are ordinary
// three.js meshes, so the canyon's turn is applied to them here from JS (Bend.x); motes are one Points
// object and take the turn in their vertex shader.
//
//   Pickups.init() / reset()
//   Pickups.addRing(s, x, y, r) / addMote(s, x, y) / addRepair(s, x, y)
//   Pickups.update(dist, dt, t, gx, gy)     animate, attract motes to the glider, drop what is behind
//   Pickups.popRing(ring) / missRing(ring)  called by game.js
// ============================================================================

const Pickups = {
  rings: [], motes: [], repairs: [],
  ringPool: [], repairPool: [],
  torusGeo: null, coreGeo: null, planeGeo: null, ringTex: null, dotTex: null,
  group: null, points: null, mPos: null, mCol: null, mSize: null,
  colors: {},
  nextRing: null,      // the nearest untaken ring ahead: drawn brighter

  init() {
    const R = CONFIG.RINGS, M = CONFIG.MOTES;
    Pickups.group = new THREE.Group();
    Stage.scene.add(Pickups.group);
    Pickups.torusGeo = new THREE.TorusGeometry(1, R.TUBE / 5.4, 8, R.SEGMENTS);
    Pickups.coreGeo = new THREE.TorusGeometry(CONFIG.SCORE.PERFECT_FRAC, 0.012, 6, 40);
    Pickups.planeGeo = new THREE.PlaneGeometry(1, 1);
    Pickups.ringTex = Util.texture('ring', 256);
    Pickups.dotTex = Util.texture('dot', 128);
    Pickups.colors = { base: new THREE.Color(R.COLOR), next: new THREE.Color(R.NEXT), miss: new THREE.Color(R.MISS), mote: Util.rgb(M.COLOR) };

    Pickups.mPos = new Float32Array(M.MAX * 3); Pickups.mCol = new Float32Array(M.MAX * 4); Pickups.mSize = new Float32Array(M.MAX);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(Pickups.mPos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(Pickups.mCol, 4));
    geo.setAttribute('aSize', new THREE.BufferAttribute(Pickups.mSize, 1));
    Pickups.points = new THREE.Points(geo, GLSL.points({ bend: true, fogged: true }));
    Pickups.points.frustumCulled = false;
    Pickups.points.renderOrder = 30;
    Stage.scene.add(Pickups.points);
  },

  makeRing() {
    const basic = extra => new THREE.MeshBasicMaterial(Object.assign({ transparent: true, fog: false, toneMapped: false, depthWrite: false }, extra));
    const g = new THREE.Group();
    const torus = new THREE.Mesh(Pickups.torusGeo, basic({ depthWrite: true }));
    const halo = new THREE.Mesh(Pickups.planeGeo, basic({ map: Pickups.ringTex, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const core = new THREE.Mesh(Pickups.coreGeo, basic({ blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(CONFIG.RINGS.HALO);
    halo.renderOrder = 31; core.renderOrder = 31;
    g.add(torus, halo, core);
    Pickups.group.add(g);
    return { g, torus, halo, core };
  },

  makeRepair() {
    const mat = new THREE.MeshBasicMaterial({ color: CONFIG.REPAIR.COLOR, transparent: true, fog: false, toneMapped: false });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 0.7), mat), new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.2, 0.7), mat));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: Pickups.dotTex, color: CONFIG.REPAIR.COLOR, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
    halo.scale.setScalar(7);
    g.add(halo);
    Pickups.group.add(g);
    return { g, mat, halo };
  },

  reset() {
    for (const r of Pickups.rings) { r.obj.g.visible = false; Pickups.ringPool.push(r.obj); }
    for (const r of Pickups.repairs) { r.obj.g.visible = false; Pickups.repairPool.push(r.obj); }
    Pickups.rings.length = 0; Pickups.motes.length = 0; Pickups.repairs.length = 0;
    Pickups.nextRing = null;
  },

  addRing(s, x, y, r) {
    const obj = Pickups.ringPool.pop() || Pickups.makeRing();
    obj.g.visible = true;
    const ring = { s, x, y, r, state: 'idle', t: 0, phase: s * 0.37, obj };
    Pickups.rings.push(ring);
    return ring;
  },

  addMote(s, x, y) { if (Pickups.motes.length < CONFIG.MOTES.MAX) Pickups.motes.push({ s, x, y, pulled: false }); },

  addRepair(s, x, y) {
    const obj = Pickups.repairPool.pop() || Pickups.makeRepair();
    obj.g.visible = true;
    Pickups.repairs.push({ s, x, y, taken: false, obj });
  },

  popRing(ring) { ring.state = 'pop'; ring.t = 0; },
  missRing(ring) { ring.state = 'miss'; ring.t = 0; },

  // Haze for the built-in materials, which do not know about the custom fog
  clear: sRel => Math.exp(-Math.pow(Math.max(0, sRel) * GLSL.U.uFogDensity.value, 1.5)),

  update(dist, dt, t, gx, gy) {
    const R = CONFIG.RINGS, M = CONFIG.MOTES, C = Pickups.colors;

    // ---- rings
    Pickups.nextRing = null;
    for (const ring of Pickups.rings) if (ring.state === 'idle' && ring.s > dist && (!Pickups.nextRing || ring.s < Pickups.nextRing.s)) Pickups.nextRing = ring;
    for (let i = Pickups.rings.length - 1; i >= 0; i--) {
      const ring = Pickups.rings[i], o = ring.obj, sRel = ring.s - dist;
      if (ring.state !== 'idle') ring.t += dt;
      if (sRel < -50 || (ring.state !== 'idle' && ring.t > R.POP_TIME)) {
        o.g.visible = false; Pickups.ringPool.push(o); Pickups.rings.splice(i, 1); continue;
      }
      const next = ring === Pickups.nextRing;
      let scale = ring.r * (1 + Math.sin(t * R.PULSE_RATE + ring.phase) * R.PULSE * (next ? 1.6 : 1));
      let alpha = Pickups.clear(sRel) * Util.smoothstep(-6, 4, sRel + 6);
      let color = next ? C.next : C.base, halo = next ? 1 : 0.6;
      if (ring.state === 'pop') {
        const k = ring.t / R.POP_TIME;
        scale = ring.r * Util.lerp(1, R.POP_SCALE, Util.easeOut(k)); alpha *= 1 - k; color = C.next; halo = 1.4;
      } else if (ring.state === 'miss') {
        alpha *= 1 - ring.t / R.POP_TIME; color = C.miss; halo = 0.4;
      }
      o.g.position.set(ring.x + Bend.x(sRel), ring.y, -sRel);
      o.g.rotation.y = -Math.atan(Bend.dx(sRel));
      o.g.scale.setScalar(scale);
      o.torus.material.color.copy(color); o.torus.material.opacity = alpha;
      o.halo.material.color.copy(color); o.halo.material.opacity = alpha * halo;
      o.core.material.color.copy(color); o.core.material.opacity = alpha * (next ? 0.55 : 0.25);
      o.core.rotation.z = t * R.SPIN + ring.phase;
    }

    // ---- motes: close ones are pulled toward the glider; all of them go into one Points buffer
    const pos = Pickups.mPos, col = Pickups.mCol, size = Pickups.mSize, mc = C.mote;
    let n = 0;
    for (let i = Pickups.motes.length - 1; i >= 0; i--) {
      const m = Pickups.motes[i], sRel = m.s - dist;
      if (sRel < -8) { Pickups.motes.splice(i, 1); continue; }
      if (gx !== null && sRel < M.MAGNET_FROM && sRel > -2) {
        const dx = gx - m.x, dy = gy - m.y;
        if (m.pulled || dx * dx + dy * dy < M.MAGNET * M.MAGNET) {
          m.pulled = true;
          const k = 1 - Math.exp(-M.PULL * dt * (1 + (M.MAGNET_FROM - sRel) / M.MAGNET_FROM * 3));
          m.x += dx * k; m.y += dy * k;
        }
      }
      const tw = 1 + 0.28 * Math.sin(t * 7 + m.s * 0.9);
      pos[n * 3] = m.x; pos[n * 3 + 1] = m.y + Math.sin(t * 2.2 + m.s * 0.31) * 0.25; pos[n * 3 + 2] = -sRel;
      col[n * 4] = mc[0]; col[n * 4 + 1] = mc[1]; col[n * 4 + 2] = mc[2]; col[n * 4 + 3] = 0.95;
      size[n] = M.SIZE * tw;
      n++;
    }
    const geo = Pickups.points.geometry;
    geo.setDrawRange(0, n);
    geo.attributes.position.needsUpdate = true; geo.attributes.aColor.needsUpdate = true; geo.attributes.aSize.needsUpdate = true;

    // ---- repairs
    for (let i = Pickups.repairs.length - 1; i >= 0; i--) {
      const r = Pickups.repairs[i], o = r.obj, sRel = r.s - dist;
      if (sRel < -20 || r.taken) { o.g.visible = false; Pickups.repairPool.push(o); Pickups.repairs.splice(i, 1); continue; }
      const a = Pickups.clear(sRel);
      o.g.position.set(r.x + Bend.x(sRel), r.y + Math.sin(t * 2.4) * 0.5, -sRel);
      o.g.rotation.set(0, t * 1.8, 0);
      o.mat.opacity = a; o.halo.material.opacity = a * (0.55 + 0.25 * Math.sin(t * 5));
    }
  },
};
