// ============================================================================
// fx.js — effects: what is in the air of the cave and over the picture.
//
//   Dust     motes drifting through the hall that catch the light near them. They fill a fixed box and
//            never move on the CPU: their drift is computed in the shader (glsl.js). A mote inside the
//            rock of a particular cave is simply hidden by the wall.
//   Sparks   one pool of glowing points for every burst: a crystal shattering, a light striking the wall,
//            the wall bursting, the trail behind a flying light. Kinds are rows of CONFIG.FX.
//   Wisp     the light that leads through the passage. It is not a crystal's light: it has its own slot in
//            the shaders, so it survives the change of cave.
//   Shake    how hard the camera shakes; camera.js reads Fx.shake.
//   Flash    a brief tint over the whole picture (css: #flash).
//
//   Fx.init() / reset() / clear()
//   Fx.burst(kind, pos, rgb)      'shatter' | 'hit' | 'wall' | 'trail': sparks of that kind at pos, in that colour
//   Fx.shakeBy(amount)
//   Fx.flash(kind)                'dark' (a mistake: the light goes out) | 'bright' (the cave is opened)
//   Fx.wisp                       { on, pos, power }: set by the finale
//   Fx.update(dt)
// ============================================================================

const Fx = {
  dust: null, flashEl: null,
  n: 0, p: null, v: null, life: null, span: null, size: null, grav: null, drag: null, rgb: null,
  pos: null, col: null, siz: null, points: null,
  shake: 0,
  wisp: null,

  init() {
    Fx.flashEl = document.getElementById('flash');
    Fx.initDust();
    Fx.initSparks();
    const glow = (hex, order) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: Crystals.glowTex, color: Util.color(hex), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false }));
      s.visible = false; s.renderOrder = order;
      Stage.scene.add(s);
      return s;
    };
    Fx.wisp = { on: false, pos: new THREE.Vector3(), power: 0, glow: 0, trail: 0, halo: glow(CONFIG.WISP.COLOR, 12), core: glow('#ffffff', 13) };
  },

  initDust() {
    const D = CONFIG.DUST, n = D.COUNT, B = D.BOX, rnd = Util.rng(0x0d1ce);
    const pos = new Float32Array(n * 3), size = new Float32Array(n), phase = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (rnd() * 2 - 1) * B[0];
      pos[i * 3 + 1] = Util.lerp(B[1], B[2], rnd());
      pos[i * 3 + 2] = Util.lerp(B[3], B[4], rnd());
      size[i] = Util.lerp(D.SIZE[0], D.SIZE[1], rnd() * rnd());
      phase[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    Fx.dust = new THREE.Points(geo, GLSL.dust());
    Fx.dust.frustumCulled = false;
    Fx.dust.renderOrder = 5;
    Stage.scene.add(Fx.dust);
  },

  initSparks() {
    const M = CONFIG.FX.MAX, f = k => new Float32Array(M * k);
    Fx.p = f(3); Fx.v = f(3); Fx.rgb = f(3); Fx.life = f(1); Fx.span = f(1); Fx.size = f(1); Fx.grav = f(1); Fx.drag = f(1);
    Fx.pos = f(3); Fx.col = f(4); Fx.siz = f(1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(Fx.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(Fx.col, 4));
    geo.setAttribute('aSize', new THREE.BufferAttribute(Fx.siz, 1));
    geo.setDrawRange(0, 0);
    Fx.points = new THREE.Points(geo, GLSL.sparks());
    Fx.points.frustumCulled = false;
    Fx.points.renderOrder = 8;
    Stage.scene.add(Fx.points);
  },

  // No sparks left in the air
  clear() { Fx.n = 0; Fx.points.geometry.setDrawRange(0, 0); },

  // ...and nothing shaking, no wisp
  reset() {
    Fx.clear();
    Fx.shake = 0;
    Fx.wisp.on = false; Fx.wisp.power = 0; Fx.wisp.glow = 0;
  },

  // Sparks of one kind (a row of CONFIG.FX) flying out of pos in all directions; rgb: their colour
  burst(kind, pos, rgb) {
    const K = CONFIG.FX[kind], M = CONFIG.FX.MAX, R = (a, b) => a + (b - a) * Math.random();
    for (let k = 0; k < K.COUNT && Fx.n < M; k++) {
      const i = Fx.n++, a = Math.random() * Util.TAU, up = Math.random() * 2 - 1, flat = Math.sqrt(1 - up * up), speed = R(K.SPEED[0], K.SPEED[1]);
      const white = Math.random() < K.WHITE;
      Fx.p[i * 3] = pos.x; Fx.p[i * 3 + 1] = pos.y; Fx.p[i * 3 + 2] = pos.z;
      Fx.v[i * 3] = Math.cos(a) * flat * speed; Fx.v[i * 3 + 1] = up * speed; Fx.v[i * 3 + 2] = Math.sin(a) * flat * speed;
      Fx.rgb[i * 3] = white ? 1 : rgb[0]; Fx.rgb[i * 3 + 1] = white ? 1 : rgb[1]; Fx.rgb[i * 3 + 2] = white ? 1 : rgb[2];
      Fx.life[i] = Fx.span[i] = R(K.LIFE[0], K.LIFE[1]); Fx.size[i] = R(K.SIZE[0], K.SIZE[1]);
      Fx.grav[i] = K.GRAVITY; Fx.drag[i] = K.DRAG;
    }
  },

  shakeBy(amount) { Fx.shake = Math.max(Fx.shake, amount); },

  flash(kind) {
    const el = Fx.flashEl;
    el.className = '';
    void el.offsetWidth;                     // restart the css animation
    el.className = kind;
  },

  update(dt) {
    const F = CONFIG.FX, W = CONFIG.WISP, U = GLSL.U, w = Fx.wisp;
    Fx.shake = Math.max(0, Fx.shake - F.SHAKE_DECAY * dt * Math.max(0.2, Fx.shake));

    // the wisp: its light in the shaders, its glow, the sparks it sheds
    w.glow = Util.damp(w.glow, w.on ? w.power : 0, 6, dt);
    U.uWispPos.value.copy(w.pos); U.uWispLit.value = w.glow * W.LIGHT;
    w.halo.visible = w.core.visible = w.glow > 0.01;
    w.halo.position.copy(w.pos); w.core.position.copy(w.pos);
    w.halo.scale.setScalar(W.SIZE * (0.4 + 0.6 * w.glow)); w.core.scale.setScalar(W.CORE * w.glow);
    w.halo.material.opacity = w.glow; w.core.material.opacity = w.glow;
    if (w.on && w.power > 0.2) for (w.trail += W.TRAIL * dt * 60; w.trail >= 1; w.trail--) Fx.burst('trail', w.pos, U.uWispCol.value.toArray());

    // the sparks: move, age, and remove the dead by swapping the last one in
    for (let i = Fx.n - 1; i >= 0; i--) {
      const a = i * 3;
      if ((Fx.life[i] -= dt) <= 0) {
        const j = --Fx.n, b = j * 3;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { Fx.p[a + k] = Fx.p[b + k]; Fx.v[a + k] = Fx.v[b + k]; Fx.rgb[a + k] = Fx.rgb[b + k]; }
          Fx.life[i] = Fx.life[j]; Fx.span[i] = Fx.span[j]; Fx.size[i] = Fx.size[j]; Fx.grav[i] = Fx.grav[j]; Fx.drag[i] = Fx.drag[j];
        }
        continue;
      }
      const slow = Math.exp(-Fx.drag[i] * dt);
      Fx.v[a] *= slow; Fx.v[a + 1] = Fx.v[a + 1] * slow + Fx.grav[i] * dt; Fx.v[a + 2] *= slow;
      Fx.p[a] += Fx.v[a] * dt; Fx.p[a + 1] += Fx.v[a + 1] * dt; Fx.p[a + 2] += Fx.v[a + 2] * dt;
    }
    for (let i = 0; i < Fx.n; i++) {
      const a = i * 3, k = Fx.life[i] / Fx.span[i];
      Fx.pos[a] = Fx.p[a]; Fx.pos[a + 1] = Fx.p[a + 1]; Fx.pos[a + 2] = Fx.p[a + 2];
      Fx.col[i * 4] = Fx.rgb[a]; Fx.col[i * 4 + 1] = Fx.rgb[a + 1]; Fx.col[i * 4 + 2] = Fx.rgb[a + 2]; Fx.col[i * 4 + 3] = Math.min(1, k * 2.2);
      Fx.siz[i] = Fx.size[i] * (0.4 + 0.6 * k);
    }
    const geo = Fx.points.geometry;
    geo.setDrawRange(0, Fx.n);
    geo.attributes.position.needsUpdate = true; geo.attributes.aColor.needsUpdate = true; geo.attributes.aSize.needsUpdate = true;
  },
};
