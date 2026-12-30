/* Rogue Dice Caves — Crystal Spider (GDD 8.1, 14.3 monster 2).
 * Dark glossy chitin with glowing crystals growing from its back and knees.
 * Main challenge: convincing legs. Each of the 8 legs is a two-bone limb
 * solved with inverse kinematics: feet stay planted on the floor while the
 * body moves, and a leg steps when its foot drifts too far from its rest spot.
 * Legs step in two alternating groups of four, like a real spider. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;

  const CHITIN = '#1c1a3c';
  const Y = new THREE.Vector3(0, 1, 0);
  const BODY_Y = 0.3;

  // Leg layout per side, front to back.
  const LEGS = [
    { z: 0.085, x: 0.07, ang: 0.95, r: 0.52, a: 0.3, b: 0.44 },
    { z: 0.035, x: 0.085, ang: 0.35, r: 0.49, a: 0.28, b: 0.39 },
    { z: -0.02, x: 0.085, ang: -0.25, r: 0.48, a: 0.28, b: 0.39 },
    { z: -0.07, x: 0.07, ang: -0.85, r: 0.53, a: 0.32, b: 0.45 },
  ];

  function chitinMaterial(rim) {
    const m = new THREE.MeshStandardMaterial({ color: CHITIN, roughness: 0.32, metalness: 0.25 });
    const u = { uRim: { value: new THREE.Color(rim).multiplyScalar(0.55) }, uFlash: { value: new THREE.Color(0, 0, 0) } };
    m.userData.u = u;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uRim;\nuniform vec3 uFlash;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float rdcRim = pow(max(0.0, 1.0 - abs(dot(normalize(vViewPosition), normal))), 2.4);\n' +
          'totalEmissiveRadiance += uRim * (0.12 + 1.3 * rdcRim) + uFlash;');
    };
    m.customProgramCacheKey = () => 'rdc-chitin';
    return m;
  }

  class CrystalSpider extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const v = K.hash(this.phase * 2.3);
      this.size = 1.2 + 0.14 * v;   // a little bigger than life, so legs read at battle distance
      const inCrystal = opts.biome && opts.biome.id === 'crystal' && opts.theme;
      const cA = new THREE.Color(inCrystal ? opts.theme.crystal[0] : '#7fd8ff');
      const cB = new THREE.Color(inCrystal ? opts.theme.crystal[2] || opts.theme.crystal[1] : '#c9a2ff');
      this.cA = cA;

      // rig: everything, scaled for size and the death shrink. body: torso parts.
      this.rig = new THREE.Group();
      this.rig.scale.setScalar(this.size);
      this.group.add(this.rig);
      this.body = new THREE.Group();
      this.body.rotation.order = 'YXZ';
      this.rig.add(this.body);

      this.chitin = this.own(chitinMaterial(cA));
      this.crystalMat = this.own(new THREE.MeshStandardMaterial({ color: cA, emissive: cA, emissiveIntensity: 1.1,
        roughness: 0.15, flatShading: true }));
      this.crystalMat2 = this.own(new THREE.MeshStandardMaterial({ color: cB, emissive: cB, emissiveIntensity: 1.0,
        roughness: 0.15, flatShading: true }));
      const sph = this.own(new THREE.SphereGeometry(1, 20, 14));
      const oct = this.own(new THREE.OctahedronGeometry(1, 0));

      // Head and thorax, then the big abdomen with a crystal cluster.
      const ceph = new THREE.Mesh(sph, this.chitin);
      ceph.scale.set(0.09, 0.065, 0.11);
      ceph.position.set(0, 0.01, 0.05);
      this.abdomen = new THREE.Group();
      this.abdomen.position.set(0, 0.05, -0.17);
      this.abdomen.rotation.x = 0.3;
      const abd = new THREE.Mesh(sph, this.chitin);
      abd.scale.set(0.14, 0.11, 0.17);
      this.abdomen.add(abd);
      this.crystals = [];
      const spots = [[0, 0.09, 0.0, 0.22, 0], [0.06, 0.07, 0.05, 0.15, -0.5], [-0.06, 0.075, 0.04, 0.16, 0.5],
        [0.05, 0.06, -0.08, 0.12, -0.6], [-0.05, 0.065, -0.07, 0.13, 0.6], [0, 0.07, -0.11, 0.1, 0]];
      spots.forEach(([x, y, z, h, tilt], i) => {
        const c = new THREE.Mesh(oct, i % 2 ? this.crystalMat2 : this.crystalMat);
        c.scale.set(h * 0.22, h * 0.5, h * 0.22);
        c.position.set(x, y + h * 0.35, z);
        c.rotation.set(-0.35 + (z < 0 ? -0.3 : 0.1), i * 0.7, tilt);
        this.abdomen.add(c);
        this.crystals.push(c);
      });
      this.halo = M.glowSprite(this, cA, 0.9, 0.35);
      this.halo.position.set(0, 0.16, -0.02);
      this.abdomen.add(this.halo);

      // Eyes: two big and four small, all glowing.
      const eyeMat = this.own(new THREE.MeshBasicMaterial({ color: cB.clone().lerp(new THREE.Color('#ffffff'), 0.35).multiplyScalar(1.8) }));
      this.eyeMat = eyeMat;
      this.eyes = new THREE.Group();
      for (const [x, y, z, r] of [[0.03, 0.04, 0.148, 0.022], [-0.03, 0.04, 0.148, 0.022], [0.06, 0.045, 0.12, 0.012],
        [-0.06, 0.045, 0.12, 0.012], [0.042, 0.065, 0.11, 0.011], [-0.042, 0.065, 0.11, 0.011]]) {
        const e = new THREE.Mesh(sph, eyeMat);
        e.scale.setScalar(r);
        e.position.set(x, y, z);
        this.eyes.add(e);
      }
      // Fangs that open and snap shut.
      const fangGeom = this.own(new THREE.ConeGeometry(0.014, 0.07, 6));
      fangGeom.translate(0, -0.035, 0);
      this.fangs = [-1, 1].map((s) => {
        const f = new THREE.Mesh(fangGeom, this.crystalMat2);
        f.position.set(s * 0.024, -0.025, 0.145);
        f.userData.s = s;
        return f;
      });
      // Small feelers in front.
      const palpGeom = this.own(new THREE.CylinderGeometry(0.006, 0.01, 1, 5));
      palpGeom.translate(0, 0.5, 0);
      this.palps = [-1, 1].map((s) => {
        const p = new THREE.Mesh(palpGeom, this.chitin);
        p.position.set(s * 0.045, -0.005, 0.14);
        p.scale.set(1, 0.09, 1);
        p.userData.s = s;
        return p;
      });
      this.body.add(ceph, this.abdomen, this.eyes, ...this.fangs, ...this.palps);

      // Legs.
      const femurGeom = this.own(new THREE.CylinderGeometry(0.013, 0.022, 1, 6));
      femurGeom.translate(0, 0.5, 0);
      const tibiaGeom = this.own(new THREE.CylinderGeometry(0.004, 0.015, 1, 6));
      tibiaGeom.translate(0, 0.5, 0);
      tibiaGeom.rotateX(Math.PI); tibiaGeom.translate(0, 1, 0);   // thick end at the knee
      this.legs = [];
      for (const s of [-1, 1]) {
        LEGS.forEach((L, i) => {
          const leg = {
            s, i, a: L.a, b: L.b, group: (i + (s > 0 ? 1 : 0)) % 2,
            root: new THREE.Vector3(s * L.x, 0, L.z),
            home: new THREE.Vector3(s * L.r * Math.cos(L.ang), 0, L.r * Math.sin(L.ang)),
            foot: new THREE.Vector3(), step: null, ot: new THREE.Vector3(), ow: 0,
            femur: new THREE.Mesh(femurGeom, this.chitin),
            tibia: new THREE.Mesh(tibiaGeom, this.chitin),
            knee: new THREE.Mesh(sph, this.chitin),
            spike: new THREE.Mesh(oct, i % 2 ? this.crystalMat : this.crystalMat2),
            tip: new THREE.Mesh(sph, this.crystalMat),
          };
          leg.knee.scale.setScalar(0.022);
          leg.spike.scale.set(0.012, 0.045, 0.012);
          leg.tip.scale.setScalar(0.011);
          this.rig.add(leg.femur, leg.tibia, leg.knee, leg.spike, leg.tip);
          this.legs.push(leg);
        });
      }

      // Silk thread for the entrance from the ceiling.
      this.thread = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.004, 0.004, 1, 4)),
        this.own(new THREE.MeshBasicMaterial({ color: '#dff4ff', transparent: true, opacity: 0.7, depthWrite: false })));
      this.thread.geometry.translate(0, 0.5, 0);
      this.thread.visible = false;
      this.rig.add(this.thread);

      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 0.95 * this.size);
      this.puddle = M.floorDecal(this, 'glow', cA, 1.3 * this.size);
      this.chips = new M.Droplets(this, cA, 30, true);
      this.spirit = new M.SpiritBurst(this, cA, 120);
      this.ring = new M.Ring(this, cA);
      this.fx.push(this.chips, this.spirit, this.ring);

      // Body state and the idle shuffle.
      this.B = { x: 0, y: BODY_Y, z: 0, yaw: 0, pitch: 0, roll: 0 };
      this.yawTarget = 0; this.posTarget = new THREE.Vector2();
      this.nextShuffle = 1.5 + K.hash(this.phase) * 2;
      this.P = { flash: 0, flare: 1, fang: 0, scale: 1, thread: 0 };
      this.fired = {};
      this.tmp = { v: new THREE.Vector3(), u: new THREE.Vector3(), p: new THREE.Vector3(), k: new THREE.Vector3(),
        r: new THREE.Vector3(), f: new THREE.Vector3(), h: new THREE.Vector3() };
      this.placeBody();
      for (const leg of this.legs) leg.foot.copy(this.homeOf(leg, this.tmp.h));
      this.play('idle');
      this.update(0);
    }

    once(key, fn) { if (!this.fired[key]) { this.fired[key] = true; fn(); } }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      if (name === 'block') this.ring.start(new THREE.Vector3(0, 0.3, 0.32), 1.1 * this.size, 0.5, false);
      if (name === 'hit') this.chips.burst(new THREE.Vector3(0, 0.45, -0.15), 7, 1.5, new THREE.Vector3(0, 0, -0.5));
      if (name === 'appear') {
        this.B.y = 2.6; this.B.x = this.B.z = 0; this.yawTarget = 0;
        for (const leg of this.legs) leg.step = null;
      }
    }

    // Rest spot of a foot: the body's position and heading, on the floor.
    homeOf(leg, out) {
      const B = this.B, c = Math.cos(B.yaw), s = Math.sin(B.yaw);
      const hx = leg.home.x, hz = leg.home.z;
      return out.set(B.x + hx * c + hz * s, 0, B.z - hx * s + hz * c);
    }

    // A point in the body's own frame (moves and tilts with the body), in rig space.
    bodyPt(x, y, z, out) { return out.set(x, y, z).applyMatrix4(this.body.matrix); }

    placeBody() {
      const B = this.B;
      this.body.position.set(B.x, B.y, B.z);
      this.body.rotation.set(B.pitch, B.yaw, B.roll);
      this.body.updateMatrix();
    }

    pose(name, t, dt) {
      const B = this.B, P = this.P, T = this.time + this.phase;
      P.flash = 0; P.flare = 1; P.fang = 0; P.scale = 1; P.thread = 0;
      for (const leg of this.legs) leg.ow = 0;
      let stepDur = 0.16, stepErr = 0.085;

      // Idle: breathe, sway, and now and then turn a little and shuffle the feet.
      let tx = this.posTarget.x, tz = this.posTarget.y, ty = BODY_Y + 0.012 * Math.sin(T * 2.2);
      let tpitch = 0.03 * Math.sin(T * 1.1), troll = 0.02 * Math.sin(T * 0.9), ease = 6;
      if (name === 'idle' && this.time > this.nextShuffle) {
        this.nextShuffle = this.time + 2.6 + K.hash(this.time * 1.3 + this.phase) * 3.2;
        this.yawTarget = (K.hash(this.time + this.phase * 3) - 0.5) * 0.5;
        this.posTarget.set((K.hash(this.time * 2.1) - 0.5) * 0.08, (K.hash(this.time * 3.7) - 0.5) * 0.06);
      }
      let yaw = this.yawTarget;

      if (name === 'appear') {
        // Drops from the ceiling on a thread, legs folded, then unfolds and lands.
        const d = K.seg(t, 0, 0.9);
        ty = K.lerp(2.6, BODY_Y, K.easeOut(d)) + (t > 0.9 ? 0.04 * K.jiggle(t - 0.9, 18, 7) : 0);
        B.y = ty; ease = 0; yaw = Math.sin(t * 5) * 0.3 * (1 - d);
        P.thread = 1 - K.seg(t, 1.05, 1.3);
        const curl = 1 - K.smooth(K.seg(t, 0.7, 1.1));
        this.curlLegs(curl, 0.18);
        if (t > 0.9) this.once('land', () => {
          this.ring.start(new THREE.Vector3(0, 0.02, 0), 1.3 * this.size, 0.6, true);
          for (const leg of this.legs) { leg.foot.copy(this.homeOf(leg, this.tmp.h)); leg.step = null; }
        });
      } else if (name === 'attack') {
        const a = K.seg(t, 0, 0.38), b = K.seg(t, 0.38, 0.56), c = K.seg(t, 0.75, 1.3);
        stepDur = 0.1; stepErr = 0.07; ease = 14;
        if (t < 0.38) {
          tz = -0.08 * K.smooth(a); ty = BODY_Y + 0.12 * K.smooth(a); tpitch = -0.5 * K.smooth(a);
          P.fang = K.smooth(a);
          this.frontLegs(K.smooth(a), (s) => [s * 0.2, 0.42 + 0.05 * Math.sin(T * 18 + s), 0.28]);
        } else if (t < 0.75) {
          const k = K.easeOut(b);
          tz = K.lerp(-0.08, 0.45, k); ty = K.lerp(BODY_Y + 0.12, BODY_Y + 0.04, k); tpitch = K.lerp(-0.5, 0.28, k);
          P.fang = t < 0.5 ? 1 : 0;
          this.frontLegs(1, (s) => [s * K.lerp(0.2, 0.14, k), K.lerp(0.42, -0.28, k), K.lerp(0.28, 0.42, k)]);
          if (t > 0.5) this.once('strike', () => {
            const at = new THREE.Vector3(0, 0.03, 0.85);
            this.ring.start(at, 1.2 * this.size, 0.4, true);
            this.chips.burst(at, 8, 1.4);
          });
        } else {
          const k = K.smooth(c);
          tz = K.lerp(0.45, 0, k); ty = BODY_Y + 0.04 * (1 - k); tpitch = 0.28 * (1 - k);
          this.frontLegs(1 - k, (s) => [s * 0.14, -0.28, 0.42]);
        }
        B.z = tz; B.y = ty; B.pitch = tpitch; ease = 0;   // follow the curve exactly; legs keep up by stepping
      } else if (name === 'block') {
        const k = K.smooth(K.seg(t, 0, 0.15)) * (1 - K.smooth(K.seg(t, 0.75, 1.0)));
        ty = BODY_Y - 0.12 * k; tz = -0.05 * k; tpitch = -0.12 * k; ease = 18;
        P.flare = 1 + 1.4 * k;
        this.frontLegs(k, (s) => [s * -0.04, 0.3, 0.26]);
        troll += 0.01 * Math.sin(t * 60) * k;
      } else if (name === 'hit') {
        tz = -0.12 * Math.sin(Math.min(1, t / 0.15) * Math.PI / 2) * (1 - K.smooth(K.seg(t, 0.2, 0.55)));
        troll = 0.18 * K.jiggle(t, 22, 6); tpitch = -0.15 * K.jiggle(t, 14, 6);
        P.flash = Math.exp(-9 * t);
        stepDur = 0.1; ease = 20;
      } else if (name === 'death') {
        P.flash = Math.exp(-7 * t);
        if (t < 0.3) { troll = 0.2 * K.jiggle(t, 20, 5); ease = 20; }
        const m = K.smooth(K.seg(t, 0.3, 0.85));
        ty = K.lerp(BODY_Y, 0.1, m); tpitch = 0.15 * m; ease = 12;
        this.curlLegs(m, 0.2);
        P.flare = 1 + 1.2 * K.seg(t, 0.85, 1.05) - 2.2 * K.seg(t, 1.05, 1.3);
        P.scale = 1 - K.easeIn(K.seg(t, 1.05, 1.45));
        if (t > 1.05) this.once('spirit', () => this.spirit.start(new THREE.Vector3(B.x, 0.18, B.z), 0.38 * this.size));
        if (t > 1.0) this.once('shatter', () => this.chips.burst(new THREE.Vector3(B.x, 0.25, B.z), 12, 1.6));
      }

      // Ease the body toward this frame's targets.
      const k = ease ? 1 - Math.exp(-dt * ease) : 1;
      if (ease) {
        B.x += (tx - B.x) * k; B.z += (tz - B.z) * k; B.y += (ty - B.y) * k;
        B.pitch += (tpitch - B.pitch) * k;
      }
      B.roll += (troll - B.roll) * (ease ? k : 1);
      B.yaw += (yaw - B.yaw) * (1 - Math.exp(-dt * 5));
      this.placeBody();
      this.gait(dt, stepDur, stepErr, name);
      this.apply(T);
    }

    // Front pair (left and right) reach for points given in the body frame.
    frontLegs(w, fn) {
      for (const leg of this.legs) {
        if (leg.i !== 0) continue;
        const [x, y, z] = fn(leg.s);
        this.bodyPt(x, y, z, leg.ot);
        leg.ow = w;
      }
    }

    // All legs fold up under the body (falling, landing, dying).
    curlLegs(w, lift) {
      for (const leg of this.legs) {
        this.bodyPt(leg.root.x * 1.6, lift - 0.05 * leg.i, leg.root.z * 1.6 + 0.04, leg.ot);
        leg.ow = Math.max(leg.ow, w);
      }
    }

    // Stepping: a planted foot steps when it is too far from its rest spot.
    // Only one group of four steps at a time.
    gait(dt, dur, err, name) {
      const busy = [false, false];
      for (const leg of this.legs) if (leg.step) busy[leg.group] = true;
      const h = this.tmp.h;
      for (const leg of this.legs) {
        if (leg.step) {
          const st = leg.step;
          st.t += dt / st.dur;
          if (st.t >= 1) { leg.foot.copy(st.to); leg.step = null; continue; }
          const s = K.smooth(st.t);
          leg.foot.lerpVectors(st.from, st.to, s);
          leg.foot.y = Math.sin(st.t * Math.PI) * st.lift;
          continue;
        }
        if (leg.ow > 0.5 || name === 'appear' && this.animT < 0.9) continue;
        if (busy[1 - leg.group]) continue;
        this.homeOf(leg, h);
        const d = Math.hypot(h.x - leg.foot.x, h.z - leg.foot.z);
        if (d > err) {
          const to = h.clone().addScaledVector(h.clone().sub(leg.foot).setY(0), 0.25);
          leg.step = { from: leg.foot.clone().setY(0), to, t: 0, dur: dur * (0.9 + 0.2 * K.hash(leg.i + leg.s)), lift: 0.06 + d * 0.15 };
          busy[leg.group] = true;
        }
      }
    }

    // Two-bone IK for every leg, then the small details.
    apply(T) {
      const P = this.P, tmp = this.tmp;
      for (const leg of this.legs) {
        const R = this.bodyPt(leg.root.x, leg.root.y, leg.root.z, tmp.r);
        const F = tmp.f.copy(leg.foot);
        if (leg.ow > 0) F.lerp(leg.ot, K.clamp(leg.ow, 0, 1));
        this.solveLeg(leg, R, F);
      }
      // Fangs, feelers, crystals.
      for (const f of this.fangs) f.rotation.set(0.25 - 0.35 * P.fang, 0, f.userData.s * (0.15 + 0.55 * P.fang));
      for (const p of this.palps) p.rotation.set(1.9 + 0.25 * Math.sin(T * 3 + p.userData.s * 2), 0, p.userData.s * 0.35);
      const glow = P.flare * (0.95 + 0.1 * Math.sin(T * 1.7));
      this.crystalMat.emissiveIntensity = 1.1 * Math.max(0, glow);
      this.crystalMat2.emissiveIntensity = 1.0 * Math.max(0, glow);
      this.halo.material.opacity = 0.35 * K.clamp(glow, 0, 2);
      this.abdomen.scale.setScalar(1 + 0.025 * Math.sin(T * 2.2));
      this.chitin.userData.u.uFlash.value.setRGB(1.2 * P.flash, 0.5 * P.flash, 0.7 * P.flash);
      this.eyeMat.color.setScalar(1).multiplyScalar(1);
      this.rig.scale.setScalar(this.size * Math.max(0.001, P.scale));
      // Thread up to the ceiling.
      this.thread.visible = P.thread > 0.01;
      if (this.thread.visible) {
        this.thread.position.set(this.B.x, this.B.y + 0.12, this.B.z);
        this.thread.scale.set(1, 4, 1);
        this.thread.material.opacity = 0.7 * P.thread;
      }
      // Floor decals follow the body.
      const B = this.B, air = K.clamp((B.y - BODY_Y) / 1.2, 0, 1);
      this.shadow.position.set(B.x * this.size, 0.008, B.z * this.size);
      this.shadow.scale.setScalar(P.scale * (1 - 0.5 * air));
      this.shadow.material.opacity = 0.7 * (1 - 0.8 * air);
      this.puddle.position.set(B.x * this.size, 0.012, B.z * this.size);
      this.puddle.scale.setScalar(P.scale);
      this.puddle.material.opacity = 0.28 * K.clamp(P.flare, 0, 1.6) * (1 - air);
    }

    solveLeg(leg, R, F) {
      const tmp = this.tmp, a = leg.a, b = leg.b;
      const v = tmp.v.subVectors(F, R);
      let L = v.length();
      L = K.clamp(L, Math.abs(a - b) + 0.01, a + b - 0.004);
      const u = tmp.u.copy(v).normalize();
      // The knee bends up and slightly outward, away from the body.
      const ox = R.x - this.B.x, oz = R.z - this.B.z, ol = Math.hypot(ox, oz) || 1;
      const p = tmp.p.set(0.45 * ox / ol, 1, 0.45 * oz / ol);
      p.addScaledVector(u, -p.dot(u));
      if (p.lengthSq() < 1e-6) p.set(0, 0, 1); else p.normalize();
      const x = (a * a - b * b + L * L) / (2 * L);
      const hgt = Math.sqrt(Math.max(0, a * a - x * x));
      const Kp = tmp.k.copy(R).addScaledVector(u, x).addScaledVector(p, hgt);
      const end = F.copy(R).addScaledVector(u, L);
      this.place(leg.femur, R, Kp);
      this.place(leg.tibia, Kp, end);
      leg.knee.position.copy(Kp);
      leg.spike.position.copy(Kp).addScaledVector(p, 0.03);
      leg.spike.quaternion.setFromUnitVectors(Y, p);
      leg.tip.position.copy(end);
    }

    place(mesh, A, B) {
      const d = this.tmp.h.subVectors(B, A);
      const len = d.length();
      mesh.position.copy(A);
      if (len > 1e-5) mesh.quaternion.setFromUnitVectors(Y, d.multiplyScalar(1 / len));
      mesh.scale.set(1, Math.max(1e-4, len), 1);
    }

    tapCenter() {
      return this.group.localToWorld(new THREE.Vector3(this.B.x * this.size, this.B.y * this.size, this.B.z * this.size));
    }
  }
  CrystalSpider.DURATIONS = { appear: 1.6, attack: 1.3, block: 1.0, hit: 0.6, death: 2.0 };
  CrystalSpider.prototype.tapRadius = 0.45;

  M.register({
    id: 'spider', name: 'Crystal Spider', biome: 'crystal', group: [1, 2], cls: CrystalSpider,
    eyes: { color: '#c9a6ff', r: 0.028, gap: 0.09, low: 0.22, high: 0.42, round: true },
  });
})(typeof window !== 'undefined' ? window : globalThis);
