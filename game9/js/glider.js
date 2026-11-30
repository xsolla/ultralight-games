// ============================================================================
// glider.js — the player's craft: the procedural model, the flight model and its dressing (engine glow,
// wing-tip lights, the two ribbons trailing from the wing tips and the blob shadow on the ground).
//
// The glider never moves along the canyon: it sits at z = 0 and the world slides past. It only moves
// across (x) and up and down (y), chasing a target point with a critically damped spring, and it banks,
// pitches and yaws from its own sideways and vertical speed. Who supplies the target (the pointer, the
// title-screen autopilot, the pull back to the safe line after a hit) is game.js's business.
//
//   Glider.init() / reset(x, y)
//   Glider.steer(tx, ty, dt, stiff)     flight model: one step toward the target
//   Glider.update(dt, t, dist, boostK, ghost)   pose, glows, shadow, ribbons
// ============================================================================

const Glider = {
  group: null, body: null, engine: null, tips: [], shadow: null,
  x: 0, y: 14, vx: 0, vy: 0,
  roll: 0, pitch: 0, yaw: 0,
  spin: 0,             // extra roll while crashing (game.js)
  shown: true,
  trails: [], lastSample: 0, trailMat: null,
  colors: {},
  _v: null,

  init() {
    const G = CONFIG.GLIDER, T = CONFIG.TRAIL;
    Glider._v = new THREE.Vector3();
    Glider.colors = { glow: new THREE.Color(G.GLOW), boost: new THREE.Color(G.BOOST_GLOW), mix: new THREE.Color(), glowRgb: Util.rgb(G.GLOW), boostRgb: Util.rgb(G.BOOST_GLOW) };

    const group = Glider.group = new THREE.Group();
    group.rotation.order = 'YXZ';
    const { hull, glow } = Glider.build();
    Glider.body = new THREE.Mesh(hull, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.42, metalness: 0.15, side: THREE.DoubleSide }));
    const strips = new THREE.Mesh(glow, new THREE.MeshBasicMaterial({ color: G.GLOW, side: THREE.DoubleSide, toneMapped: false, fog: false }));
    Glider.strips = strips;
    const canopy = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: G.CANOPY, flatShading: true, roughness: 0.18, metalness: 0.65, emissive: G.GLOW, emissiveIntensity: 0.12 }));
    canopy.scale.set(0.2, 0.17, 0.62); canopy.position.set(0, 0.36, -1.0);
    group.add(Glider.body, strips, canopy);

    const dot = Util.texture('dot', 128);
    const sprite = (size, x, y, z) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: G.GLOW, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, toneMapped: false }));
      s.scale.setScalar(size); s.position.set(x, y, z);
      group.add(s);
      return s;
    };
    Glider.engine = sprite(G.ENGINE[0], 0, 0.12, 2.25);
    Glider.tips = [sprite(G.TIP, -T.TIP[0], T.TIP[1], T.TIP[2]), sprite(G.TIP, T.TIP[0], T.TIP[1], T.TIP[2])];
    Stage.scene.add(group);

    // blob shadow: the best altitude cue there is
    Glider.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: Util.texture('shadow', 64), transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    Glider.shadow.rotation.x = -Math.PI / 2;
    Glider.shadow.renderOrder = 25;
    Stage.scene.add(Glider.shadow);

    // ribbons: POINTS + 1 cross-sections of two vertices each (the first one is the live wing tip)
    const idx = [];
    for (let i = 0; i < T.POINTS; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    Glider.trailMat = GLSL.trail(Glider.colors.glowRgb);
    for (const sign of [-1, 1]) {
      const pos = new Float32Array((T.POINTS + 1) * 6), alpha = new Float32Array((T.POINTS + 1) * 2);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, Glider.trailMat);
      mesh.frustumCulled = false; mesh.renderOrder = 32;
      Stage.scene.add(mesh);
      Glider.trails.push({ sign, pts: [], pos, alpha, geo, mesh });
    }
  },

  // The hull as loose triangles with a colour per vertex, and the glowing strips as a second geometry
  build() {
    const G = CONFIG.GLIDER;
    const cBody = new THREE.Color(G.BODY), cWing = new THREE.Color(G.WING);
    const pos = [], col = [], glow = [];
    let c = cBody;
    const tri = (a, b, d) => { pos.push(...a, ...b, ...d); for (let i = 0; i < 3; i++) col.push(c.r, c.g, c.b); };
    const gquad = (a, b, d, e) => glow.push(...a, ...b, ...d, ...a, ...d, ...e);
    const mix = (a, b, k, lift = 0) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + lift, a[2] + (b[2] - a[2]) * k];

    // fuselage: a nose, a hexagonal waist, a tail point
    const nose = [0, 0.02, -2.7], tail = [0, 0.12, 2.1];
    const waist = [[0, 0.44, -0.3], [0.36, 0.2, -0.3], [0.3, -0.18, -0.3], [0, -0.3, -0.3], [-0.3, -0.18, -0.3], [-0.36, 0.2, -0.3]];
    for (let i = 0; i < 6; i++) { const a = waist[i], b = waist[(i + 1) % 6]; tri(nose, a, b); tri(tail, b, a); }

    for (const s of [-1, 1]) {
      c = cWing;
      const rl = [s * 0.3, 0.04, -1.0], rt = [s * 0.3, 0.04, 1.05], rm = [s * 0.3, 0.24, 0.0];
      const tl = [s * 3.05, 0.4, 0.85], tt = [s * 2.95, 0.36, 1.5], mid = [s * 1.5, 0.3, 0.45];
      tri(rl, rm, mid); tri(rl, mid, tl); tri(rm, rt, mid); tri(mid, rt, tt); tri(mid, tt, tl);     // top, slightly cambered
      tri(rl, tl, tt); tri(rl, tt, rt);                                                             // underside
      c = cBody;
      tri(tl, tt, [s * 3.22, 1.05, 1.62]);                                                          // winglet
      tri([0, 0.14, 1.2], tail, [s * 0.86, 0.8, 2.36]);                                             // V tail
      // light strip along the leading edge
      gquad(mix(rl, rl, 0, 0.035), mix(tl, tl, 0, 0.03), mix(tl, mid, 0.13, 0.03), mix(rl, mid, 0.11, 0.035));
    }
    gquad([-0.05, 0.465, -0.28], [0.05, 0.465, -0.28], [0.03, 0.16, 1.95], [-0.03, 0.16, 1.95]);   // spine

    const hull = new THREE.BufferGeometry();
    hull.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    hull.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    hull.computeVertexNormals();
    const strips = new THREE.BufferGeometry();
    strips.setAttribute('position', new THREE.BufferAttribute(new Float32Array(glow), 3));
    return { hull, glow: strips };
  },

  reset(x, y) {
    Glider.x = x; Glider.y = y; Glider.vx = Glider.vy = 0;
    Glider.roll = Glider.pitch = Glider.yaw = Glider.spin = 0;
    Glider.shown = true;
    for (const tr of Glider.trails) tr.pts.length = 0;
  },

  steer(tx, ty, dt, stiff = 1) {
    const F = CONFIG.FLIGHT, w = F.SPRING * stiff;
    Glider.vx += ((tx - Glider.x) * w * w - 2 * w * Glider.vx) * dt;
    Glider.vy += ((ty - Glider.y) * w * w - 2 * w * Glider.vy) * dt;
    const v = Math.hypot(Glider.vx, Glider.vy);
    if (v > F.MAX_V) { Glider.vx *= F.MAX_V / v; Glider.vy *= F.MAX_V / v; }
    Glider.x += Glider.vx * dt; Glider.y += Glider.vy * dt;
    if (Math.abs(Glider.x) > F.X_RANGE) { Glider.x = Math.sign(Glider.x) * F.X_RANGE; Glider.vx = 0; }
  },

  update(dt, t, dist, boostK, ghost) {
    const F = CONFIG.FLIGHT, G = CONFIG.GLIDER, C = Glider.colors, g = Glider.group;

    const roll = Util.clamp(-Glider.vx * F.BANK, -F.BANK_MAX, F.BANK_MAX) - Bend.curvature * CONFIG.BEND.LEAN;
    Glider.roll = Util.damp(Glider.roll, roll, F.LEAN_RATE, dt);
    Glider.pitch = Util.damp(Glider.pitch, Util.clamp(Glider.vy * F.PITCH, -F.PITCH_MAX, F.PITCH_MAX), F.LEAN_RATE, dt);
    Glider.yaw = Util.damp(Glider.yaw, -Glider.vx * F.YAW, F.LEAN_RATE, dt);

    g.position.set(Glider.x, Glider.y + Math.sin(t * F.BOB_RATE) * F.BOB, 0);
    g.rotation.set(Glider.pitch, Glider.yaw, Glider.roll + Glider.spin);
    g.visible = Glider.shown && !(ghost && Math.sin(t * G.BLINK * Util.TAU) > 0.2);      // flicker while invulnerable

    // glows warm up with the boost
    C.mix.copy(C.glow).lerp(C.boost, boostK);
    const flick = 1 + Math.sin(t * 41) * 0.08 + Math.sin(t * 17.3) * 0.06;
    Glider.engine.material.color.copy(C.mix);
    Glider.engine.scale.setScalar(Util.lerp(G.ENGINE[0], G.ENGINE[1], boostK) * flick);
    for (const tip of Glider.tips) tip.material.color.copy(C.mix);
    Glider.strips.material.color.copy(C.mix);

    // shadow on whatever is below: ground or water
    const ground = Math.max(Track.height(Glider.x, dist), 0), up = Math.max(0, Glider.y - ground), S = G.SHADOW;
    Glider.shadow.visible = Glider.shown;
    Glider.shadow.position.set(Glider.x, ground + 0.3, 0.4);
    Glider.shadow.scale.setScalar(S.SIZE * (1 + up / S.FADE));
    Glider.shadow.material.opacity = S.ALPHA * Math.pow(Math.max(0, 1 - up / S.FADE), 1.4);

    Glider.updateTrails(dist, boostK);
  },

  updateTrails(dist, boostK) {
    const T = CONFIG.TRAIL, C = Glider.colors, v = Glider._v;
    Glider.group.updateMatrixWorld(true);
    if (dist < Glider.lastSample) Glider.lastSample = dist;                       // a new run started
    const sample = dist - Glider.lastSample >= T.STEP;
    if (sample) Glider.lastSample = dist;

    const u = Glider.trailMat.uniforms, len = Util.lerp(T.LENGTH[0], T.LENGTH[1], boostK);
    u.uOpacity.value = Glider.shown ? Util.lerp(T.ALPHA, T.BOOST_ALPHA, boostK) : 0;
    u.uColor.value.set(Util.lerp(C.glowRgb[0], C.boostRgb[0], boostK), Util.lerp(C.glowRgb[1], C.boostRgb[1], boostK), Util.lerp(C.glowRgb[2], C.boostRgb[2], boostK));

    for (const tr of Glider.trails) {
      v.set(tr.sign * T.TIP[0], T.TIP[1], T.TIP[2]).applyMatrix4(Glider.group.matrixWorld);
      const hx = v.x, hy = v.y, hs = dist - v.z;
      if (sample) { tr.pts.unshift({ x: hx, y: hy, s: hs }); if (tr.pts.length > T.POINTS) tr.pts.pop(); }
      // the ribbon is a fixed length in metres whatever the speed: it fades out over `len` behind the tip
      let n = 0, qx = hx, qy = hy, qb = 0;
      for (let i = 0; i <= tr.pts.length; i++) {
        const p = i === 0 ? null : tr.pts[i - 1];
        let x = p ? p.x : hx, y = p ? p.y : hy, back = p ? hs - p.s : 0;
        if (back > len) {                                   // the last piece is cut exactly at `len`
          const f = (len - qb) / (back - qb);
          x = qx + (x - qx) * f; y = qy + (y - qy) * f; back = len;
        }
        const k = back / len, z = -(hs - back - dist), w = T.WIDTH * (1 - 0.7 * k) / 2;
        tr.pos.set([x - w, y, z, x + w, y, z], i * 6);
        tr.alpha[i * 2] = tr.alpha[i * 2 + 1] = Math.pow(1 - k, 1.5);
        n++; qx = x; qy = y; qb = back;
        if (k >= 1) break;
      }
      tr.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
      tr.geo.attributes.position.needsUpdate = true; tr.geo.attributes.aAlpha.needsUpdate = true;
    }
  },
};
