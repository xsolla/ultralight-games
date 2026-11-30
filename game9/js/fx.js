// ============================================================================
// fx.js — short-lived effects: one pool of glowing particles (ring bursts, mote sparkles, rock chips,
// spray off the river, the crash), the full-screen hit flash and the camera shake amount.
//
// Particles live in canyon coordinates (x, y, s) like everything else, so they are left behind by the
// glider unless a burst is given some of its speed (FX.CARRY): that is what keeps a ring burst on screen
// for a moment instead of vanishing behind the camera in two frames.
//
//   Fx.init() / reset()
//   Fx.burst(kind, x, y, s, speed)    'ring' | 'perfect' | 'mote' | 'repair' | 'hit' | 'crash'
//   Fx.spray(x, s, speed, dt)         water thrown up while skimming the river
//   Fx.smoke(x, y, s, speed)          one puff, for the falling glider
//   Fx.flash(kind)                    'hit' | 'good' : a brief tint over the whole screen
//   Fx.shakeBy(amount)                camera.js reads Fx.shake
//   Fx.update(dt, dist)
// ============================================================================

const Fx = {
  n: 0,
  px: null, py: null, ps: null, vx: null, vy: null, vs: null, life: null, span: null, size: null, grav: null, rgb: null,
  pos: null, col: null, siz: null, points: null,
  shake: 0, flashEl: null, sprayAcc: 0,

  PALETTE: {
    gold: Util.rgb('#ffd66b'), white: Util.rgb('#fff6d8'), mint: Util.rgb('#9dfff0'), green: Util.rgb('#69ffa0'),
    ember: Util.rgb('#ff8a3c'), rock: Util.rgb('#ffcf9a'), spray: Util.rgb('#e8f6ff'), smoke: Util.rgb('#8a93a8'),
  },

  init() {
    const M = CONFIG.FX.MAX, f = () => new Float32Array(M);
    Fx.px = f(); Fx.py = f(); Fx.ps = f(); Fx.vx = f(); Fx.vy = f(); Fx.vs = f(); Fx.life = f(); Fx.span = f(); Fx.size = f(); Fx.grav = f();
    Fx.rgb = new Float32Array(M * 3);
    Fx.pos = new Float32Array(M * 3); Fx.col = new Float32Array(M * 4); Fx.siz = f();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(Fx.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(Fx.col, 4));
    geo.setAttribute('aSize', new THREE.BufferAttribute(Fx.siz, 1));
    geo.setDrawRange(0, 0);
    Fx.points = new THREE.Points(geo, GLSL.points());
    Fx.points.frustumCulled = false;
    Fx.points.renderOrder = 40;
    Stage.scene.add(Fx.points);
    Fx.flashEl = document.getElementById('flash');
  },

  reset() { Fx.n = 0; Fx.shake = 0; Fx.points.geometry.setDrawRange(0, 0); },

  spawn(x, y, s, vx, vy, vs, life, size, c, grav = 0) {
    if (Fx.n >= CONFIG.FX.MAX) return;
    const i = Fx.n++;
    Fx.px[i] = x; Fx.py[i] = y; Fx.ps[i] = s; Fx.vx[i] = vx; Fx.vy[i] = vy; Fx.vs[i] = vs;
    Fx.life[i] = Fx.span[i] = life; Fx.size[i] = size; Fx.grav[i] = grav;
    Fx.rgb[i * 3] = c[0]; Fx.rgb[i * 3 + 1] = c[1]; Fx.rgb[i * 3 + 2] = c[2];
  },

  burst(kind, x, y, s, speed) {
    const P = Fx.PALETTE, carry = speed * CONFIG.FX.CARRY, rnd = Math.random;
    if (kind === 'ring' || kind === 'perfect') {
      const n = CONFIG.RINGS.BURST * (kind === 'perfect' ? 1.6 : 1), col = kind === 'perfect' ? P.white : P.gold;
      for (let i = 0; i < n; i++) {
        const a = rnd() * Util.TAU, v = 7 + rnd() * 13, r = 2 + rnd() * 3;
        Fx.spawn(x + Math.cos(a) * r, y + Math.sin(a) * r, s, Math.cos(a) * v, Math.sin(a) * v, carry * (0.75 + rnd() * 0.35), 0.45 + rnd() * 0.45, 0.5 + rnd() * 0.7, rnd() < 0.3 ? P.white : col);
      }
    } else if (kind === 'mote' || kind === 'repair') {
      const n = kind === 'repair' ? 28 : 5, col = kind === 'repair' ? P.green : P.mint;
      for (let i = 0; i < n; i++) {
        const a = rnd() * Util.TAU, v = (kind === 'repair' ? 9 : 4) * (0.4 + rnd());
        Fx.spawn(x, y, s, Math.cos(a) * v, Math.sin(a) * v, carry * (0.85 + rnd() * 0.2), 0.3 + rnd() * 0.35, 0.35 + rnd() * 0.45, col);
      }
    } else if (kind === 'hit' || kind === 'crash') {
      const big = kind === 'crash', n = big ? 90 : 34;
      for (let i = 0; i < n; i++) {
        const a = rnd() * Util.TAU, v = (big ? 16 : 11) * (0.3 + rnd());
        Fx.spawn(x, y, s, Math.cos(a) * v, Math.sin(a) * v + 4, carry * (0.6 + rnd() * 0.45), 0.4 + rnd() * (big ? 0.9 : 0.5), 0.45 + rnd() * (big ? 1.3 : 0.7),
          rnd() < 0.45 ? P.ember : P.rock, -16);
      }
    }
  },

  spray(x, s, speed, dt) {
    Fx.sprayAcc += CONFIG.FX.SPRAY_RATE * dt;
    while (Fx.sprayAcc >= 1) {
      Fx.sprayAcc--;
      const side = Math.random() < 0.5 ? -1 : 1;
      Fx.spawn(x + side * (0.4 + Math.random() * 1.6), 0.15, s - 1, side * (2 + Math.random() * 5), 3 + Math.random() * 5, speed * (0.25 + Math.random() * 0.25),
        0.5 + Math.random() * 0.4, 0.5 + Math.random() * 0.7, Fx.PALETTE.spray, -14);
    }
  },

  smoke(x, y, s, speed) {
    const P = Fx.PALETTE;
    Fx.spawn(x + (Math.random() - 0.5), y + (Math.random() - 0.5), s, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, speed * 0.5,
      0.5 + Math.random() * 0.5, 0.9 + Math.random() * 1.2, Math.random() < 0.4 ? P.ember : P.smoke);
  },

  flash(kind) {
    const el = Fx.flashEl;
    el.className = '';
    void el.offsetWidth;                     // restart the css animation
    el.className = kind;
  },

  shakeBy(a) { Fx.shake = Math.max(Fx.shake, a); },

  update(dt, dist) {
    Fx.shake = Math.max(0, Fx.shake - CONFIG.CAMERA.SHAKE_DECAY * dt * Math.max(0.25, Fx.shake));
    const pos = Fx.pos, col = Fx.col, siz = Fx.siz;
    for (let i = Fx.n - 1; i >= 0; i--) {
      Fx.life[i] -= dt;
      if (Fx.life[i] <= 0) {
        const j = --Fx.n;                    // remove by swapping the last one in
        if (i !== j) {
          Fx.px[i] = Fx.px[j]; Fx.py[i] = Fx.py[j]; Fx.ps[i] = Fx.ps[j]; Fx.vx[i] = Fx.vx[j]; Fx.vy[i] = Fx.vy[j]; Fx.vs[i] = Fx.vs[j];
          Fx.life[i] = Fx.life[j]; Fx.span[i] = Fx.span[j]; Fx.size[i] = Fx.size[j]; Fx.grav[i] = Fx.grav[j];
          Fx.rgb[i * 3] = Fx.rgb[j * 3]; Fx.rgb[i * 3 + 1] = Fx.rgb[j * 3 + 1]; Fx.rgb[i * 3 + 2] = Fx.rgb[j * 3 + 2];
        }
        continue;
      }
      Fx.vy[i] += Fx.grav[i] * dt;
      Fx.px[i] += Fx.vx[i] * dt; Fx.py[i] += Fx.vy[i] * dt; Fx.ps[i] += Fx.vs[i] * dt;
    }
    for (let i = 0; i < Fx.n; i++) {
      const k = Fx.life[i] / Fx.span[i];
      pos[i * 3] = Fx.px[i]; pos[i * 3 + 1] = Fx.py[i]; pos[i * 3 + 2] = -(Fx.ps[i] - dist);
      col[i * 4] = Fx.rgb[i * 3]; col[i * 4 + 1] = Fx.rgb[i * 3 + 1]; col[i * 4 + 2] = Fx.rgb[i * 3 + 2]; col[i * 4 + 3] = Math.min(1, k * 2.2);
      siz[i] = Fx.size[i] * (0.5 + 0.5 * k);
    }
    const geo = Fx.points.geometry;
    geo.setDrawRange(0, Fx.n);
    geo.attributes.position.needsUpdate = true; geo.attributes.aColor.needsUpdate = true; geo.attributes.aSize.needsUpdate = true;
  },
};
