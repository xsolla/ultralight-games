/* Rogue Dice Caves — Ember Bat (GDD 8.1, 14.3 monster 6).
 * A small furry bat with big ears, a glowing ember in its chest and wide
 * wings whose edges smoulder like burning paper.
 * Main challenge: flight, wings and sparks. The wing skin is rebuilt every
 * frame from the arm and finger bones: the tips lag behind the shoulders, the
 * skin billows against the stroke, and the body bobs against the wings. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;
  const SIDES = [-1, 1];
  const Y = new THREE.Vector3(0, 1, 0);

  const HOVER = 0.78;                    // body centre above the floor
  const SHOULDER = [0.07, 0.05, -0.02];

  // Flat wing skeleton measured from the shoulder: x outward, y up.
  const polar = (p, len, a) => [p[0] + Math.cos(a) * len, p[1] + Math.sin(a) * len];
  const ELBOW = polar([0, 0], 0.13, 0.6);
  const WRIST = polar(ELBOW, 0.19, 0.3);
  const FINGERS = [[0.25, 0.45], [0.27, -0.2], [0.27, -0.85], [0.25, -1.5]].map(([l, a]) => polar(WRIST, l, a));
  const HIP = [-0.04, -0.17];
  const mix2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  // Wing skin grid: [x, y, billow, edge, finger] per vertex, shared by all bats.
  const GRID = (() => {
    const N = 6, verts = [], index = [];
    const panel = (at) => {
      const base = verts.length;
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) verts.push(at(i / N, j / N));
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const a = base + i * (N + 1) + j, b = a + N + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    };
    // Between the arm and the body; its lower edge curves up.
    panel((u, v) => {
      const top = u < 0.4 ? mix2([0, 0], ELBOW, u / 0.4) : mix2(ELBOW, WRIST, (u - 0.4) / 0.6);
      const low = mix2(HIP, FINGERS[3], u);
      low[1] += 0.055 * Math.sin(Math.PI * u);
      const p = mix2(top, low, v);
      return [p[0], p[1], Math.sin(Math.PI * u) * Math.sin(Math.PI * v * 0.8), v, u];
    });
    // Between neighbouring fingers, with a scalloped edge.
    for (let f = 0; f < 3; f++) panel((u, v) => {
      const tip = mix2(FINGERS[f], FINGERS[f + 1], u);
      const p = mix2(WRIST, tip, v * (1 - 0.2 * Math.sin(Math.PI * u)));
      return [p[0], p[1], Math.sin(Math.PI * u) * v, v, u];
    });
    return { verts, index };
  })();

  // Bones as [from, to, thickness]; fingers are split, so they can bend.
  const BONES = [[[0, 0], ELBOW, 0.013], [ELBOW, WRIST, 0.01]];
  for (const f of FINGERS) {
    const mid = mix2(WRIST, f, 0.5);
    BONES.push([WRIST, mid, 0.0065], [mid, f, 0.0045]);
  }

  class EmberBat extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const home = opts.biome && opts.biome.id === 'ember' && opts.theme;
      const cA = new THREE.Color(home ? opts.theme.crystal[0] : '#ff7a2a');
      const cHot = new THREE.Color(home ? opts.theme.crystal[2] : '#ffd07a');
      const cGlow = new THREE.Color(home ? opts.theme.glow : '#ff5a1a');
      this.size = 0.98 + 0.1 * K.hash(this.phase * 2.3);
      this.hover = HOVER + (opts.index === 1 ? 0.24 : 0);   // the second one flies higher, so wings do not touch

      this.rig = new THREE.Group();
      this.rig.scale.setScalar(this.size);
      this.group.add(this.rig);
      this.body = new THREE.Group();
      this.rig.add(this.body);

      const fur = new THREE.Color('#5b342b').lerp(cGlow, 0.08);
      this.furMat = M.rimMaterial(this, { color: fur, roughness: 0.9, rim: cGlow.clone().multiplyScalar(0.55), rimPow: 2.0, key: 'bat' });
      this.boneMat = M.rimMaterial(this, { color: new THREE.Color('#3a1c18'), roughness: 0.6, rim: cA.clone().multiplyScalar(0.6), key: 'bat' });
      const sph = this.own(new THREE.SphereGeometry(1, 20, 14));
      const cone = this.own(new THREE.ConeGeometry(1, 1, 7));
      const ball = (parent, mat, x, y, z, sx, sy, sz) => {
        const m = new THREE.Mesh(sph, mat);
        m.position.set(x, y, z); m.scale.set(sx, sy, sz);
        parent.add(m);
        return m;
      };

      // Body with a glowing ember in the chest.
      ball(this.body, this.furMat, 0, -0.01, 0, 0.098, 0.125, 0.092);
      this.coreBase = cHot.clone().lerp(cA, 0.45).multiplyScalar(1.7);
      this.coreMat = this.own(new THREE.MeshBasicMaterial({ color: this.coreBase.clone() }));
      ball(this.body, this.coreMat, 0, -0.03, 0.074, 0.034, 0.045, 0.022);
      this.coreGlow = M.glowSprite(this, cGlow, 0.42, 0.55);
      this.coreGlow.position.set(0, -0.03, 0.1);
      this.body.add(this.coreGlow);

      // Fur tufts make the outline soft: body and a ruff around the neck.
      const tufts = [];
      for (let i = 0; i < 46; i++) {
        const y = 1 - (i + 0.5) / 46 * 1.9, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + this.phase;
        const n = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
        if (n.z > 0.55 && Math.abs(n.x) < 0.5 && y < 0.35) continue;   // keep the ember clear
        tufts.push({ p: new THREE.Vector3(n.x * 0.09, n.y * 0.115 - 0.01, n.z * 0.085), d: n.clone().add(new THREE.Vector3(0, -0.8, 0)).normalize(), l: 0.05 });
      }
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2;
        tufts.push({ p: new THREE.Vector3(Math.cos(a) * 0.066, 0.075, Math.sin(a) * 0.06 + 0.015),
          d: new THREE.Vector3(Math.cos(a), -0.35, Math.sin(a)).normalize(), l: 0.065 });
      }
      const furMesh = new THREE.InstancedMesh(cone, this.furMat, tufts.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      tufts.forEach((t, i) => {
        q.setFromUnitVectors(Y, t.d);
        m4.compose(t.p.clone().addScaledVector(t.d, t.l * 0.35), q, s.set(0.017, t.l, 0.017));
        furMesh.setMatrixAt(i, m4);
      });
      furMesh.frustumCulled = false;
      this.body.add(furMesh);

      // Head: big ears, big eyes, a short snout and two fangs.
      this.head = new THREE.Group();
      this.head.position.set(0, 0.145, 0.03);
      this.body.add(this.head);
      ball(this.head, this.furMat, 0, 0, 0, 0.088, 0.08, 0.08);
      ball(this.head, this.furMat, 0, -0.026, 0.062, 0.038, 0.027, 0.032);
      const dark = this.own(new THREE.MeshBasicMaterial({ color: '#160605' }));
      ball(this.head, dark, 0, -0.012, 0.093, 0.013, 0.009, 0.007);
      this.mouth = ball(this.head, dark, 0, -0.043, 0.081, 0.02, 0.005, 0.01);
      const toothMat = this.own(new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0d8') }));
      this.earInner = this.own(new THREE.MeshBasicMaterial({ color: cA.clone().multiplyScalar(0.8) }));
      this.eyeBase = cHot.clone().lerp(new THREE.Color('#ffffff'), 0.2).multiplyScalar(2.0);
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() }));
      this.ears = []; this.eyes = [];
      for (const sd of SIDES) {
        const ear = new THREE.Group();
        ear.position.set(sd * 0.05, 0.05, -0.005);
        const outer = new THREE.Mesh(cone, this.furMat);
        outer.scale.set(0.042, 0.15, 0.02); outer.position.y = 0.06;
        const inner = new THREE.Mesh(cone, this.earInner);
        inner.scale.set(0.026, 0.108, 0.012); inner.position.set(0, 0.048, 0.012);
        ear.add(outer, inner);
        this.head.add(ear);
        this.ears.push(ear);

        const eye = new THREE.Group();
        eye.position.set(sd * 0.038, 0.014, 0.068);
        eye.rotation.set(0, sd * 0.4, -sd * 0.22);
        ball(eye, this.eyeMat, 0, 0, 0, 0.027, 0.024, 0.013);
        ball(eye, dark, -sd * 0.004, 0, 0.011, 0.007, 0.016, 0.005);
        this.head.add(eye);
        this.eyes.push(eye);

        const fang = new THREE.Mesh(cone, toothMat);
        fang.scale.set(0.0055, 0.024, 0.0055);
        fang.rotation.x = Math.PI;
        fang.position.set(sd * 0.014, -0.054, 0.086);
        this.head.add(fang);
      }

      // Little clawed feet.
      this.feet = SIDES.map((sd) => {
        const f = new THREE.Group();
        f.position.set(sd * 0.035, -0.12, 0.015);
        for (let i = 0; i < 3; i++) {
          const c = new THREE.Mesh(cone, this.boneMat);
          c.scale.set(0.007, 0.045, 0.007);
          c.position.set((i - 1) * 0.012, -0.02, 0.008);
          c.rotation.set(Math.PI - 0.4, 0, (i - 1) * 0.35);
          f.add(c);
        }
        this.body.add(f);
        return f;
      });

      // Wings: one skin mesh and one set of bones for both sides.
      const V = GRID.verts, n = V.length;
      this.wingPos = new Float32Array(n * 2 * 3);
      const info = new Float32Array(n * 2 * 3);
      const index = [];
      for (let k = 0; k < 2; k++) {
        V.forEach((v, i) => info.set([v[3], v[4], Math.min(1, v[0] / 0.5)], (k * n + i) * 3));
        for (const i of GRID.index) index.push(i + k * n);
      }
      const wg = this.own(new THREE.BufferGeometry());
      this.wingAttr = new THREE.BufferAttribute(this.wingPos, 3).setUsage(THREE.DynamicDrawUsage);
      wg.setAttribute('position', this.wingAttr);
      wg.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
      wg.setIndex(index);
      this.wingMat = this.own(new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 }, uGlow: { value: 1 }, uFlash: { value: 0 }, uSeed: { value: this.phase },
          uDark: { value: new THREE.Color('#2a0a0a') }, uMid: { value: cGlow.clone().lerp(cHot, 0.22).multiplyScalar(0.6) }, uHot: { value: cHot.clone() },
        },
        vertexShader: `
          attribute vec3 aInfo; varying vec3 vI;
          void main() { vI = aInfo; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform float uTime, uGlow, uFlash, uSeed; uniform vec3 uDark, uMid, uHot; varying vec3 vI;
          void main() {
            float v = vI.x, u = vI.y;
            // Thin skin: light shines through it more toward the edge.
            vec3 c = mix(uDark, uMid, smoothstep(0.1, 1.0, v) * 0.75 * uGlow);
            float vein = abs(sin(u * 9.4 + sin(v * 7.0 + uSeed) * 0.9));
            c += uMid * (1.0 - smoothstep(0.0, 0.16, vein)) * (0.25 + 0.5 * v) * uGlow;
            // Smouldering edge, uneven like burning paper.
            float w = 0.055 + 0.03 * sin(u * 17.0 + uTime * 1.7 + uSeed) + 0.02 * sin(u * 31.0 - uTime * 2.9);
            float e = smoothstep(1.0 - w * 2.2, 1.0 - w * 0.4, v);
            c += uHot * e * (1.1 + 0.4 * sin(uTime * 5.0 + u * 12.0 + uSeed)) * uGlow;
            gl_FragColor = vec4(c + vec3(1.0, 0.75, 0.45) * uFlash, 1.0);
            #include <colorspace_fragment>
          }`,
        side: THREE.DoubleSide,
      }));
      this.wings = new THREE.Mesh(wg, this.wingMat);
      this.wings.frustumCulled = false;
      this.body.add(this.wings);
      this.bones = new THREE.InstancedMesh(this.own(new THREE.CylinderGeometry(0.75, 1, 1, 6)), this.boneMat, BONES.length * 2);
      this.bones.frustumCulled = false;
      this.body.add(this.bones);

      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 0.8 * this.size);
      this.puddle = M.floorDecal(this, 'glow', cGlow, 1.2 * this.size);
      this.sparks = new M.Sparks(this, cA, 150, { buoy: 0.35, drag: 1.5, parent: this.rig });
      this.ash = new M.Droplets(this, new THREE.Color('#5a2a1c'), 18, true);
      this.ash.mesh.material.emissiveIntensity = 0.35;
      this.spirit = new M.SpiritBurst(this, cA, 120);
      this.ring = new M.Ring(this, cA);
      this.fx.push(this.sparks, this.ash, this.spirit, this.ring);

      // B: eased pose. W: eased wing shape.
      this.B = { x: 0, y: this.hover, z: 0, pitch: 0, roll: 0, yaw: 0, hx: 0, hy: 0, ear: 0 };
      this.W = { amp: 0.5, bias: 0.12, curl: 0.6, spread: 1, rate: 13 };
      this.P = {};
      this.beat = this.phase;
      this.fired = {};
      this.blinkAt = 1.5 + K.hash(this.phase * 3) * 3;
      this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.c = new THREE.Vector3();
      this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.m4 = new THREE.Matrix4();
      this.play('idle');
      this.update(0);
    }

    once(key, fn) { if (!this.fired[key]) { this.fired[key] = true; fn(); } }

    onStart(name) {
      this.fired = {};
      this.rig.visible = this.shadow.visible = this.puddle.visible = name !== 'dead';
      this.body.visible = true;
      if (name === 'hit') this.sparks.burst(this.bodyPoint(0, 0, 0.12), 18, 1.1, new THREE.Vector3(0, 0.2, -0.4), 0.8, 4);
      if (name === 'block') this.ring.start(new THREE.Vector3(0, this.B.y * this.size, 0.35), 0.95 * this.size, 0.5, false);
    }

    // A point of the body in the rig's space, where the sparks live.
    bodyPoint(x, y, z) {
      this.body.updateMatrix();
      return new THREE.Vector3(x, y, z).applyMatrix4(this.body.matrix);
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, P = this.P, B = this.B, W = this.W;
      P.flash = 0; P.glow = 1; P.eye = 1; P.squint = 0; P.mouth = 0; P.embers = 9; P.scale = 1;
      // At rest: hovers on a slow figure of eight and looks around.
      const b = { x: 0.045 * Math.sin(T * 0.9), y: this.hover + 0.03 * Math.sin(T * 1.8), z: 0.03 * Math.sin(T * 0.7),
        pitch: 0.1, roll: -0.12 * Math.cos(T * 0.9), yaw: 0.14 * Math.sin(T * 0.45),
        hx: -0.06 + 0.05 * Math.sin(T * 0.8), hy: 0.3 * Math.sin(T * 0.6) * Math.sin(T * 0.23), ear: 0 };
      const w = { amp: 0.5, bias: 0.12, curl: 0.6, spread: 1, rate: 13 };
      let ease = 9;

      if (name === 'appear') {
        // Drops from the ceiling upside down, wrapped in its wings, then flips and snaps them open.
        const drop = K.easeIn(K.seg(t, 0, 0.55)), open = K.smooth(K.seg(t, 0.55, 0.78));
        P.scale = Math.max(0.05, K.smooth(K.seg(t, 0, 0.2)));
        b.x = 0; b.z = 0; b.yaw = 0;
        b.y = K.lerp(2.5, this.hover, drop) - 0.16 * Math.sin(Math.PI * K.seg(t, 0.55, 1.05));
        b.roll = Math.PI * (1 - open);
        w.curl = K.lerp(7.5, 0.2, open); w.amp = 0.75 * open; w.bias = 0.12; w.rate = K.lerp(6, 19, open);
        P.eye = open; P.glow = K.lerp(0.5, 1.7, open) - 0.7 * K.seg(t, 0.8, 1.3);
        P.embers = 22;
        ease = 0;
        if (t > 0.62) this.once('open', () => {
          this.sparks.burst(this.bodyPoint(0, 0, 0), 40, 1.6, null, 1.0, 4.5);
          this.ring.start(new THREE.Vector3(0, this.hover * this.size, 0.1), 1.3 * this.size, 0.5, false);
        });
      } else if (name === 'attack') {
        // Rises with its wings held high, dives at the player, bites, and flutters back.
        if (t < 0.42) {
          const k = K.smooth(K.seg(t, 0, 0.32));
          b.y = this.hover + 0.24 * k; b.z = -0.2 * k; b.x = 0; b.pitch = -0.35 * k; b.hx = 0.3 * k; b.yaw = 0; b.roll = 0; b.ear = 0.5 * k;
          w.amp = 0.5 * (1 - k) + 0.06; w.bias = 0.12 + 0.55 * k; w.curl = 0.6 - 1.2 * k;
          P.glow = 1 + 1.1 * k; P.squint = 0.6 * k; P.embers = 30;
          ease = 14;
        } else if (t < 0.68) {
          const k = K.easeIn(K.seg(t, 0.42, 0.62));
          b.x = 0; b.yaw = 0; b.roll = 0;
          b.y = K.lerp(this.hover + 0.24, this.hover - 0.08, k); b.z = K.lerp(-0.2, 0.85, k);
          b.pitch = 0.75 * k; b.hx = K.lerp(0.3, -0.55, k); b.ear = 0.9;
          w.amp = 0.04; w.bias = K.lerp(0.67, 0.1, k); w.curl = -1.6; w.spread = 0.8;
          P.glow = 2.1; P.squint = 0.6; P.mouth = 1; P.embers = 150;
          ease = 0;
          if (t > 0.6) this.once('bite', () => {
            const at = this.bodyPoint(0, 0.1, 0.2);
            this.sparks.burst(at, 34, 1.7, new THREE.Vector3(0, 0.1, 0.3), 0.7, 5);
            this.ring.start(at.multiplyScalar(this.size), 0.8 * this.size, 0.35, false);
          });
        } else {
          const k = K.smooth(K.seg(t, 0.68, 1.3));
          b.z = K.lerp(0.85, b.z, k); b.x *= k; b.y = K.lerp(this.hover - 0.08, b.y, k) + 0.2 * Math.sin(Math.PI * k);
          b.pitch = K.lerp(-0.45, 0.1, k);
          w.amp = 0.75 - 0.25 * k; w.rate = 21 - 8 * k; w.bias = 0.2;
          P.glow = 1.5 - 0.5 * k; P.embers = 20;
          ease = 12;
        }
      } else if (name === 'block') {
        // Wraps itself in its wings; the skin blazes while the cocoon holds.
        const k = K.smooth(K.seg(t, 0, 0.16)) * (1 - K.smooth(K.seg(t, 0.75, 1.0)));
        b.y = this.hover - 0.06 * k + 0.008 * Math.sin(t * 45) * k; b.x *= 1 - k; b.z = -0.06 * k; b.pitch = 0.1 * (1 - k);
        b.roll *= 1 - k; b.yaw *= 1 - k; b.ear = 0.6 * k;
        w.curl = K.lerp(0.6, 7.5, k); w.amp = 0.5 * (1 - k); w.bias = 0.12 - 0.1 * k;   // tight enough for the tips to meet
        P.glow = 1 + 0.9 * k; P.squint = k; P.embers = 26;
        ease = 24;
      } else if (name === 'hit') {
        // Knocked back, tumbling, one wing folding; it catches itself in the air.
        const d = Math.exp(-5 * t);
        b.z = -0.28 * d; b.y = this.hover - 0.12 * Math.sin(Math.PI * K.seg(t, 0, 0.6)); b.pitch = -0.6 * d;
        b.roll = 0.75 * K.jiggle(t, 13, 4.5); b.hx = 0.35 * d; b.ear = 0.9 * d;
        w.spread = 1 - 0.3 * d; w.curl = 0.6 + 1.6 * d; w.rate = 24; w.amp = 0.7;
        P.flash = Math.exp(-9 * t); P.squint = Math.exp(-3.5 * t); P.embers = 25;
        ease = 28;
      } else if (name === 'death') {
        // The fire goes out, it spirals down, and crumbles into embers and ash.
        const f = K.seg(t, 0.15, 0.85), k = K.easeIn(f);
        b.x = 0.12 * Math.sin(f * 7) * f; b.z = 0.1 * Math.sin(f * 5) * f;
        b.y = K.lerp(this.hover, 0.13, k); b.pitch = 0.5 * f; b.roll = 1.3 * f; b.yaw = 5.5 * k; b.hx = 0.5 * f; b.ear = f;
        w.spread = 1 - 0.4 * f; w.curl = K.lerp(0.6, 3.0, f); w.amp = 0.4 * (1 - f); w.rate = 26; w.bias = 0.12 + 0.5 * f;
        P.flash = Math.exp(-8 * t); P.glow = 1 - 0.7 * f; P.eye = 1 - K.seg(t, 0.5, 0.85); P.squint = 0.7; P.embers = 60;
        ease = 25;
        if (t > 0.88) {
          const at = this.bodyPoint(0, 0, 0);
          this.once('land', () => {
            this.ring.start(new THREE.Vector3(at.x, 0.03, at.z).multiplyScalar(this.size), 0.9 * this.size, 0.5, true);
            this.sparks.burst(at, 24, 0.9, null, 1.0, 4);
          });
          P.glow = 0.3 + 3 * K.seg(t, 0.9, 1.15);   // flares once more before it breaks
        }
        if (t > 1.15) {
          this.once('burst', () => {
            const at = this.bodyPoint(0, 0, 0).multiplyScalar(this.size);
            this.body.visible = false;
            this.ash.burst(at, 14, 1.0);
            this.sparks.burst(this.bodyPoint(0, 0, 0), 40, 1.2, null, 1.2, 5);
            this.spirit.start(at.setY(0.05), 0.3 * this.size);
          });
          P.embers = 0; P.glow = 0;
        }
      }

      const e = ease ? 1 - Math.exp(-dt * ease) : 1;
      for (const key in B) B[key] += (b[key] - B[key]) * e;
      for (const key in W) W[key] += (w[key] - W[key]) * e;
      // Entering idle after a full turn: keep the yaw in one circle.
      if (name === 'appear' && t < 0.05) B.yaw = 0;
      this.beat += dt * W.rate;
      this.apply(T, dt);
    }

    apply(T, dt) {
      const B = this.B, P = this.P, W = this.W;
      // The body sinks on the upstroke and is pushed up by the downstroke.
      const bob = -0.03 * W.amp * Math.sin(this.beat - 0.9);
      this.body.position.set(B.x, B.y + bob, B.z);
      this.body.rotation.set(B.pitch, B.yaw, B.roll);
      this.body.scale.setScalar(P.scale);
      this.head.rotation.set(B.hx, B.hy, -B.roll * 0.25 * (Math.abs(B.roll) < 1.5 ? 1 : 0));

      this.ears.forEach((ear, i) => {
        const twitch = Math.max(0, Math.sin(T * 1.3 + i * 2.4) - 0.93) * 4 * Math.sin(T * 40);
        ear.rotation.set(-0.15 - 0.7 * B.ear, 0, -SIDES[i] * (0.32 + 0.35 * B.ear) + twitch);
      });
      let open = 1;
      const bt = this.time - this.blinkAt;
      if (bt > 0) { open = bt < 0.16 ? Math.abs(Math.cos(bt / 0.16 * Math.PI)) : 1; if (bt > 0.16) this.blinkAt = this.time + 2 + Math.random() * 3; }
      open = Math.min(open, 1 - 0.65 * P.squint);
      for (const eye of this.eyes) eye.scale.y = Math.max(0.1, open);
      this.mouth.scale.y = 0.005 + 0.016 * P.mouth;
      this.feet.forEach((f, i) => { f.rotation.x = 0.3 * Math.sin(this.beat + 1 + i * 0.5) * W.amp + 0.8 * Math.max(0, B.pitch); });

      this.updateWings();

      const pulse = 0.88 + 0.12 * Math.sin(T * 4.2);
      const u = this.wingMat.uniforms;
      u.uTime.value = T; u.uGlow.value = P.glow * pulse; u.uFlash.value = 0.8 * P.flash;
      this.furMat.userData.u.uFlash.value.setRGB(P.flash, 0.7 * P.flash, 0.4 * P.flash);
      this.coreMat.color.copy(this.coreBase).multiplyScalar(Math.max(0.05, P.glow * pulse));
      this.coreGlow.material.opacity = K.clamp(0.5 * P.glow * pulse, 0, 1);
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(Math.max(0.03, P.eye));

      // Embers come off the wing edges all the time.
      if (this.body.visible && dt > 0) {
        this.owed = (this.owed || 0) + dt * P.embers;
        while (this.owed >= 1) {
          this.owed--;
          const n = GRID.verts.length;
          let i = Math.floor(Math.random() * n * 2);
          i = i - (i % 7) + 6;                         // last vertex of a row: the edge
          const p = this.a.fromArray(this.wingPos, i * 3).applyMatrix4(this.body.matrix);
          this.sparks.emit(p, this.b.set((Math.random() - 0.5) * 0.25, -0.05 + Math.random() * 0.2, (Math.random() - 0.5) * 0.25), 0.7 + Math.random() * 0.6, 2.2 + Math.random() * 1.6);
        }
      }

      const air = K.clamp(B.y / 1.4, 0, 1), here = this.body.visible ? P.scale : 0;
      this.shadow.position.set(B.x * this.size, 0.008, B.z * this.size);
      this.shadow.scale.setScalar(0.7 + 0.5 * air);
      this.shadow.material.opacity = 0.6 * (1 - 0.6 * air) * here;
      this.puddle.position.set(B.x * this.size, 0.012, B.z * this.size);
      this.puddle.material.opacity = 0.2 * K.clamp(P.glow, 0, 2) * here * (1 - 0.4 * air);
    }

    // Bend a flat wing point: flap with lagging tips, billow, then curl round the body.
    wingPoint(out, x, y, billow, side) {
      const W = this.W;
      const ph = this.beat - x * 2.6;
      const a = W.bias + W.amp * Math.sin(ph) * (0.75 + x * 0.9);
      const X = x * W.spread, c = Math.cos(a), s = Math.sin(a);
      const px = X * c - y * s * 0.35, py = X * s + y * (0.65 + 0.35 * c);
      // The stroke also swings forward on the way down, so it reads from the side.
      const push = Math.cos(ph) * W.amp;
      const k = Math.abs(W.curl) < 0.02 ? 0.02 : W.curl;
      const ang = px * k, z0 = -billow * 0.07 * push;
      out.x = side * (SHOULDER[0] + Math.sin(ang) * (1 / k - z0));
      out.y = SHOULDER[1] + py;
      out.z = SHOULDER[2] + (1 - Math.cos(ang)) / k + z0 * Math.cos(ang) - push * px * 0.35;
      return out;
    }

    updateWings() {
      const V = GRID.verts, n = V.length, p = this.a;
      for (let k = 0; k < 2; k++) {
        const side = SIDES[k];
        for (let i = 0; i < n; i++) {
          const v = V[i];
          this.wingPoint(p, v[0], v[1], v[2], side).toArray(this.wingPos, (k * n + i) * 3);
        }
        BONES.forEach(([from, to, r], i) => {
          const a = this.wingPoint(this.a, from[0], from[1], 0, side), b = this.wingPoint(this.b, to[0], to[1], 0, side);
          const d = this.c.subVectors(b, a), len = d.length();
          a.addScaledVector(d, 0.5);
          this.q.setFromUnitVectors(Y, d.divideScalar(len || 1));
          this.bones.setMatrixAt(k * BONES.length + i, this.m4.compose(a, this.q, this.s.set(r, len, r)));
        });
      }
      this.wingAttr.needsUpdate = true;
      this.bones.instanceMatrix.needsUpdate = true;
    }

    dispose() {
      this.bones.dispose();
      super.dispose();
    }

    tapCenter() {
      return this.group.localToWorld(new THREE.Vector3(this.B.x, this.B.y + 0.04, this.B.z).multiplyScalar(this.size));
    }
  }
  EmberBat.DURATIONS = { appear: 1.4, attack: 1.35, block: 1.0, hit: 0.75, death: 2.2 };
  EmberBat.prototype.tapRadius = 0.36;

  M.register({
    id: 'bat', name: 'Ember Bat', biome: 'ember', group: [1, 3], cls: EmberBat,
    eyes: { color: '#ffc04a', r: 0.036, gap: 0.1, low: 0.9, high: 1.6 },
  });
})(typeof window !== 'undefined' ? window : globalThis);
