/* Rogue Dice Caves — Frost Wisp (GDD 8.1, 14.3 monster 8).
 * A little ghost of cold light: a deep blue flame-shaped shroud around a
 * shining ice heart, with bright eyes in a dark hood and a ring of ice shards.
 * Main challenge: a ghostly body made of light and ice. The shroud is a
 * see-through shell that waves in the shader and glows at its edges, dark
 * enough inside to stand out against the pale ice cave. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const SIDES = [-1, 1];
  const HOVER = 0.68, SHARDS = 6;

  class FrostWisp extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const home = opts.biome && opts.biome.id === 'frozen' && opts.theme;
      const cI = new THREE.Color(home ? opts.theme.crystal[0] : '#bfe8ff');
      const cAcc = new THREE.Color(home ? opts.theme.accent : '#ffb8e6');
      const white = new THREE.Color('#ffffff');
      this.size = 1.12 + 0.1 * K.hash(this.phase * 2.1);
      this.hover = HOVER + (opts.index === 1 ? 0.12 : 0);

      this.rig = new THREE.Group();
      this.rig.scale.setScalar(this.size);
      this.group.add(this.rig);
      this.float = new THREE.Group();
      this.rig.add(this.float);
      this.ghost = new THREE.Group();
      this.float.add(this.ghost);

      // Ice heart.
      const oct = this.own(new THREE.OctahedronGeometry(1, 0));
      const sph = this.own(new THREE.SphereGeometry(1, 16, 12));
      this.iceMat = this.own(new THREE.MeshStandardMaterial({ color: cI, emissive: cI, emissiveIntensity: 0.55, roughness: 0.12, flatShading: true }));
      this.heartBase = cI.clone().lerp(white, 0.4).multiplyScalar(1.7);
      this.heartMat = this.own(new THREE.MeshBasicMaterial({ color: this.heartBase.clone() }));
      this.heart = new THREE.Mesh(oct, this.heartMat);
      this.heart.scale.set(0.034, 0.066, 0.034);
      this.heart.position.set(0, -0.075, 0.02);
      this.ghost.add(this.heart);
      this.heartGlow = M.glowSprite(this, cI, 0.42, 0.6);
      this.heartGlow.position.set(0, -0.075, 0.05);
      this.ghost.add(this.heartGlow);

      // Shroud: a flame turned into cloth.
      const prof = new THREE.SplineCurve([[0.003, -0.46], [0.022, -0.36], [0.062, -0.25], [0.112, -0.12], [0.146, 0.0], [0.146, 0.09], [0.112, 0.165], [0.06, 0.215], [0.025, 0.27], [0.002, 0.335]]
        .map(([x, y]) => new THREE.Vector2(x, y))).getPoints(34);
      for (const p of prof) p.x = Math.max(0.001, p.x);
      this.shroudMat = this.own(new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uWave: { value: 1 }, uGlow: { value: 1 }, uFlash: { value: 0 }, uIce: { value: 0 }, uLag: { value: new THREE.Vector2() },
          uDeep: { value: new THREE.Color('#061c52') }, uMid: { value: new THREE.Color('#1c5cc0') }, uEdge: { value: cI.clone().lerp(white, 0.25) }, uAcc: { value: cAcc } },
        vertexShader: `
          uniform float uTime, uWave; uniform vec2 uLag; varying vec3 vN, vV, vP;
          void main() {
            vec3 p = position; float low = clamp((0.12 - p.y) / 0.58, 0.0, 1.0), top = clamp((p.y - 0.17) / 0.17, 0.0, 1.0);
            float a = atan(p.z, p.x);
            p.xz *= 1.0 + uWave * (0.05 + 0.2 * low) * sin(a * 3.0 + uTime * 2.2 - p.y * 14.0);
            p.x += uWave * (0.1 * low * low * sin(uTime * 2.6 + p.y * 9.0) + 0.05 * top * sin(uTime * 3.1 - p.y * 8.0)) - uLag.x * low * low;
            p.z += uWave * 0.07 * low * low * cos(uTime * 2.1 + p.y * 7.0) - uLag.y * low * low - 0.06 * top;
            vP = position; vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform float uTime, uGlow, uFlash, uIce; uniform vec3 uDeep, uMid, uEdge, uAcc; varying vec3 vN, vV, vP;
          void main() {
            float f = pow(max(0.0, 1.0 - abs(dot(normalize(vN), normalize(vV)))), 2.8);
            float low = clamp((0.05 - vP.y) / 0.5, 0.0, 1.0);
            float a = atan(vP.z, vP.x);
            float flow = 0.5 + 0.5 * sin(a * 5.0 + vP.y * 22.0 - uTime * 3.0 + 1.5 * sin(vP.y * 13.0 + uTime));
            vec3 c = mix(uDeep, uMid, 0.25 + 0.45 * flow * (0.4 + low));
            c = mix(c, uEdge * 1.5, f);
            c = mix(c, uAcc * 1.3, 0.35 * f * smoothstep(-0.05, -0.4, vP.y));
            c = mix(c, vec3(0.8, 0.93, 1.05) * (0.7 + 0.5 * f), uIce);
            float alpha = mix(0.86, 0.98, f) * (1.0 - 0.7 * smoothstep(0.6, 1.0, low));
            gl_FragColor = vec4(c * (0.55 + 0.45 * uGlow) + vec3(0.9, 0.97, 1.0) * uFlash, mix(alpha, 1.0, uIce));
            #include <colorspace_fragment>
          }`,
        transparent: true, depthWrite: false,
      }));
      this.shroud = new THREE.Mesh(this.own(new THREE.LatheGeometry(prof, 36)), this.shroudMat);
      this.shroud.renderOrder = 9;
      this.ghost.add(this.shroud);

      // Dark hood with bright eyes; drawn over the shroud.
      const face = (color, order) => { const m = this.own(new THREE.MeshBasicMaterial({ color, transparent: true })); m.userData.order = order; return m; };
      const add = (mat, x, y, z, sx, sy, sz, rz) => {
        const m = new THREE.Mesh(sph, mat);
        m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.z = rz || 0; m.renderOrder = mat.userData.order;
        this.ghost.add(m);
        return m;
      };
      add(face('#04102a', 10), 0, 0.055, 0.118, 0.096, 0.074, 0.034);
      this.eyeBase = cI.clone().lerp(white, 0.6).multiplyScalar(2.1);
      this.eyeMat = face(this.eyeBase.clone(), 11);
      this.eyes = SIDES.map(s => add(this.eyeMat, s * 0.04, 0.058, 0.148, 0.021, 0.03, 0.01, s * 0.2));
      this.mouth = add(this.eyeMat, 0, 0.012, 0.147, 0.012, 0.004, 0.006);

      // Little floating hands of ice.
      this.hands = SIDES.map((s) => {
        const g = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const c = new THREE.Mesh(oct, this.iceMat);
          c.scale.set(0.014, 0.042 - 0.007 * Math.abs(i - 1), 0.014);
          c.position.set((i - 1) * 0.02, 0.0, 0); c.rotation.z = -(i - 1) * 0.35;
          g.add(c);
        }
        this.float.add(g);
        return g;
      });

      // Ring of ice shards: they circle it, fly as missiles and close as a shield.
      this.shards = [];
      for (let i = 0; i < SHARDS; i++) {
        const m = new THREE.Mesh(oct, this.iceMat);
        this.rig.add(m);
        this.shards.push({ m, a: i / SHARDS * Math.PI * 2, p: V(0, 0, 0), fly: -1, grow: 1, from: V(0, 0, 0), init: false });
      }

      this.shadow = M.floorDecal(this, 'shadow', 0x0a1a3a, 0.75 * this.size);
      this.puddle = M.floorDecal(this, 'glow', cI, 1.0 * this.size);
      this.snow = new M.Sparks(this, cI.clone().lerp(white, 0.4), 130, { buoy: -0.15, drag: 1.3, flicker: 0.35, parent: this.rig });
      this.chips = new M.Droplets(this, cI, 40, true);
      this.spirit = new M.SpiritBurst(this, cI, 120);
      this.ring = new M.Ring(this, cI);
      this.fx.push(this.snow, this.chips, this.spirit, this.ring);

      this.B = { x: 0, y: this.hover, z: 0, tilt: 0, roll: 0, yaw: 0, sx: 1, sy: 1, hx: 0.21, hy: -0.02, hz: 0.1, hr: 0.3 };
      this.P = {}; this.fired = {}; this.lag = new THREE.Vector2(); this.last = new THREE.Vector2();
      this.blinkAt = 2 + K.hash(this.phase) * 3;
      this.play('idle');
      this.update(0);
    }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      this.float.visible = true;
      for (const s of this.shards) { s.m.visible = true; if (name === 'appear') { s.grow = 0; s.fly = -1; } }
      if (name === 'hit') { this.chips.burst(this.at(0, this.B.y, 0.15), 7, 1.3, V(0, 0, -0.2)); this.snow.burst(V(0, this.B.y, 0.1), 16, 1.0, V(0, 0, -0.5), 0.9, 4); }
      if (name === 'block') this.ring.start(this.at(0, this.B.y, 0.4), 1.0 * this.size, 0.45, false);
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, P = this.P, B = this.B, y0 = this.hover;
      P.flash = 0; P.glow = 1; P.eye = 1; P.wave = 1; P.ice = 0; P.swirl = 1; P.shield = 0; P.alpha = 1; P.squint = 0; P.mouth = 0;
      const b = { x: 0.06 * Math.sin(T * 0.8), y: y0 + 0.045 * Math.sin(T * 1.5), z: 0.04 * Math.cos(T * 0.6), tilt: 0.05 * Math.sin(T * 0.9), roll: -0.09 * Math.cos(T * 0.8), yaw: 0.22 * Math.sin(T * 0.4),
        sx: 1, sy: 1 + 0.03 * Math.sin(T * 2), hx: 0.21 + 0.015 * Math.sin(T * 1.3), hy: -0.03 + 0.03 * Math.sin(T * 1.7), hz: 0.1, hr: 0.35 };
      let ease = 7;

      if (name === 'appear') {
        // A whirl of snow draws together into a ghost.
        const k = K.smooth(K.seg(t, 0.35, 1.05));
        b.sx = Math.max(0.02, k); b.sy = Math.max(0.02, K.easeOutBack(K.seg(t, 0.35, 1.15))); b.yaw = 9 * (1 - K.easeOut(K.seg(t, 0.2, 1.25))); b.x = 0; b.z = 0;
        b.y = y0 - 0.25 * (1 - k); P.eye = K.seg(t, 1.0, 1.15); P.wave = 2 - k; P.glow = 1 + 1.2 * (1 - K.seg(t, 0.9, 1.5)); P.swirl = 1 + 5 * (1 - k);
        ease = 0;
        if (t < 0.95) for (let i = 0; i < 2; i++) {
          const a = t * 11 + i * Math.PI, r = 0.45 * (1 - 0.8 * K.seg(t, 0, 0.95));
          this.snow.emit(V(Math.cos(a) * r, 0.1 + t * 0.7, Math.sin(a) * r), V(-Math.sin(a) * 0.5, 0.2, Math.cos(a) * 0.5), 0.6, 4);
        }
        for (const s of this.shards) s.grow = K.seg(t, 0.9, 1.3);
        if (t > 1.05) this.once('pop', () => { this.ring.start(this.at(0, y0, 0.05), 1.0 * this.size, 0.45, false); this.snow.burst(V(0, y0, 0), 24, 1.0, null, 1.0, 4); });
      } else if (name === 'attack') {
        // Hurls its ice shards one after another: three quick strikes.
        const k = K.smooth(K.seg(t, 0, 0.32)), out = K.smooth(K.seg(t, 1.05, 1.5));
        b.x = 0; b.yaw = 0; b.y = y0 + 0.12 * k * (1 - out); b.z = 0.1 * k * (1 - out); b.hy = 0.12 * k * (1 - out); b.hz = 0.1 + 0.12 * k * (1 - out);
        P.swirl = 1 + 4 * k * (1 - out); P.glow = 1 + 0.9 * k * (1 - out); P.squint = 0.5 * k * (1 - out);
        ease = 14;
        for (let i = 0; i < 3; i++) {
          const at = 0.42 + i * 0.22, since = t - at;
          if (since > 0) {
            this.once('throw' + i, () => {
              const s = this.shards[i * 2]; s.fly = 0; s.from.copy(s.p); s.to = V((i - 1) * 0.12, 0.55 - 0.06 * i, 1.35);
              this.snow.burst(s.p, 8, 0.6, null, 0.5, 3);
            });
            const j = Math.exp(-9 * since);
            b.z += 0.16 * j; b.tilt += 0.35 * j; b.roll += (i % 2 ? 0.3 : -0.3) * j; P.mouth = Math.max(P.mouth, j);
          }
        }
      } else if (name === 'block') {
        // The shards lock into a star of ice in front of it.
        const k = K.smooth(K.seg(t, 0, 0.16)) * (1 - K.smooth(K.seg(t, 0.75, 1.0)));
        b.x *= 1 - k; b.yaw *= 1 - k; b.z = -0.07 * k; b.sx = 1 - 0.12 * k; b.hx = K.lerp(b.hx, 0.1, k); b.hz = 0.1 + 0.12 * k; b.hy = 0.02 * k;
        P.shield = k; P.squint = k; P.glow = 1 + 0.5 * k; P.wave = 1 - 0.6 * k;
        ease = 18;
      } else if (name === 'hit') {
        // Blown aside like a flame in the wind.
        const d = Math.exp(-5 * t);
        b.z = -0.25 * d; b.tilt = -0.55 * d; b.roll = 0.5 * K.jiggle(t, 14, 5); b.sx = 1 + 0.25 * K.jiggle(t, 22, 6); b.sy = 1 - 0.25 * K.jiggle(t, 22, 6);
        P.flash = 0.8 * Math.exp(-9 * t); P.wave = 1 + 3 * d; P.squint = d; P.glow = 1 - 0.4 * d; P.swirl = 1 + 3 * d;
        ease = 26;
      } else if (name === 'death') {
        // Its light goes out, it freezes solid, falls and shatters.
        P.ice = K.smooth(K.seg(t, 0.1, 0.55)); P.wave = 1 - P.ice; P.flash = 0.7 * Math.exp(-8 * t);
        P.eye = 1 - K.seg(t, 0.35, 0.6); P.glow = 1 - 0.5 * P.ice; P.swirl = 1 - P.ice; P.squint = 0.6;
        b.x = 0; b.yaw = 0; b.roll = 0.5 * K.easeIn(K.seg(t, 0.6, 0.95)); b.y = K.lerp(y0, 0.24, K.easeIn(K.seg(t, 0.62, 0.95)));
        ease = 30;
        if (t > 0.95) this.once('shatter', () => {
          this.float.visible = false;
          for (const s of this.shards) s.m.visible = false;
          this.chips.burst(this.at(0, 0.2, 0), 34, 1.7);
          this.snow.burst(V(0, 0.2, 0), 50, 1.3, null, 1.3, 5);
          this.ring.start(this.at(0, 0.03, 0), 1.3 * this.size, 0.5, true);
          this.spirit.start(this.at(0, 0.1, 0), 0.3 * this.size);
        });
      }

      const e = ease ? 1 - Math.exp(-dt * ease) : 1;
      for (const key in B) B[key] += (b[key] - B[key]) * e;
      if (name === 'idle' && Math.abs(B.yaw) > 3) B.yaw = b.yaw;
      this.apply(T, dt);
    }

    apply(T, dt) {
      const B = this.B, P = this.P;
      this.float.position.set(B.x, B.y, B.z);
      this.float.rotation.set(B.tilt, B.yaw, B.roll);
      this.ghost.scale.set(B.sx, B.sy, B.sx);
      // The tail trails behind the movement.
      if (dt > 0) {
        const k = 1 - Math.exp(-dt * 7);
        this.lag.x += (K.clamp((B.x - this.last.x) / dt * 0.25, -0.25, 0.25) - this.lag.x) * k;
        this.lag.y += (K.clamp((B.z - this.last.y) / dt * 0.25, -0.25, 0.25) - this.lag.y) * k;
        this.last.set(B.x, B.z);
      }
      const u = this.shroudMat.uniforms, pulse = 0.88 + 0.12 * Math.sin(T * 2.4);
      u.uTime.value = T; u.uWave.value = P.wave; u.uGlow.value = P.glow * pulse; u.uFlash.value = P.flash; u.uIce.value = P.ice; u.uLag.value.copy(this.lag);
      this.heart.rotation.y = T * 1.4;
      this.heartMat.color.copy(this.heartBase).multiplyScalar(P.glow * pulse);
      this.heartGlow.material.opacity = K.clamp(0.5 * P.glow * pulse * (1 - P.ice), 0, 1);

      let open = 1;
      const bt = this.time - this.blinkAt;
      if (bt > 0) { open = bt < 0.16 ? Math.abs(Math.cos(bt / 0.16 * Math.PI)) : 1; if (bt > 0.16) this.blinkAt = this.time + 2.5 + Math.random() * 3; }
      open = Math.min(open, 1 - 0.6 * P.squint);
      for (const e of this.eyes) e.scale.y = 0.03 * Math.max(0.1, open);
      this.mouth.scale.set(0.012 + 0.006 * P.mouth, 0.004 + 0.016 * P.mouth, 0.006);
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(Math.max(0.02, P.eye));

      this.hands.forEach((h, i) => {
        const s = SIDES[i];
        h.position.set(s * B.hx, B.hy + 0.015 * Math.sin(T * 2 + i * 2), B.hz);
        h.rotation.set(0.5, 0, -s * B.hr + 0.15 * Math.sin(T * 1.9 + i));
        h.scale.setScalar(Math.min(1, B.sx));
      });

      const tgt = this.tgt || (this.tgt = V(0, 0, 0));
      this.shards.forEach((s, i) => {
        s.a += dt * 0.9 * P.swirl;
        const m = s.m;
        if (s.fly >= 0) {
          s.fly += dt / 0.2;
          m.position.lerpVectors(s.from, s.to, K.easeIn(Math.min(1, s.fly)));
          m.rotation.set(Math.PI / 2, 0, 0);
          m.scale.set(0.034, 0.13, 0.034);
          if (dt > 0) this.snow.emit(m.position, V(0, 0, 0), 0.35, 4);
          if (s.fly >= 1) {
            this.chips.burst(m.position.clone().multiplyScalar(this.size), 7, 1.4);
            this.ring.start(m.position.clone().multiplyScalar(this.size), 0.6 * this.size, 0.3, false);
            s.fly = -1; s.grow = -0.6;
          }
          s.p.copy(m.position);
          return;
        }
        s.grow = Math.min(1, s.grow + dt * 1.6);
        const g = K.smooth(K.clamp(s.grow, 0, 1));
        tgt.set(B.x + Math.cos(s.a) * 0.32, B.y - 0.05 + 0.035 * Math.sin(T * 1.7 + i * 1.3), B.z + Math.sin(s.a) * 0.32);
        const w = i / SHARDS * Math.PI * 2 + T * 0.4, q = P.shield;
        tgt.x = K.lerp(tgt.x, Math.cos(w) * 0.17, q); tgt.y = K.lerp(tgt.y, B.y + Math.sin(w) * 0.17, q); tgt.z = K.lerp(tgt.z, B.z + 0.34, q);
        if (!s.init || s.grow <= 0) { s.p.copy(tgt); s.init = true; }
        s.p.lerp(tgt, 1 - Math.exp(-dt * (q > 0 ? 22 : 9)));
        m.position.copy(s.p);
        m.rotation.set(0.2 * (1 - q), (T + i) * (1 - q), q * (w - Math.PI / 2));
        m.scale.set((0.022 + 0.034 * q) * g, (0.056 + 0.115 * q) * g, 0.022 * g);
      });
      this.iceMat.emissiveIntensity = 0.55 + 0.7 * P.shield + 0.35 * (P.glow - 1);

      if (this.float.visible && dt > 0 && Math.random() < dt * 14 * (1 - P.ice))
        this.snow.emit(V(B.x + (Math.random() - 0.5) * 0.22, B.y - 0.15 - Math.random() * 0.2, B.z), V((Math.random() - 0.5) * 0.1, -0.12, 0), 1.3, 2.8);
      const here = this.float.visible ? Math.min(1, B.sx) : 0;
      this.shadow.position.set(B.x * this.size, 0.008, B.z * this.size);
      this.shadow.material.opacity = 0.4 * here;
      this.puddle.position.set(B.x * this.size, 0.012, B.z * this.size);
      this.puddle.material.opacity = 0.14 * P.glow * here;
    }

    tapCenter() { return this.group.localToWorld(this.at(this.B.x, this.B.y - 0.03, this.B.z)); }
  }
  FrostWisp.DURATIONS = { appear: 1.5, attack: 1.65, block: 1.05, hit: 0.75, death: 2.1 };
  FrostWisp.prototype.tapRadius = 0.36;

  M.register({
    id: 'wisp', name: 'Frost Wisp', biome: 'frozen', group: [1, 3], cls: FrostWisp,
    eyes: { color: '#c8f0ff', r: 0.032, gap: 0.095, low: 0.75, high: 1.25, round: true },
  });
})(typeof window !== 'undefined' ? window : globalThis);
