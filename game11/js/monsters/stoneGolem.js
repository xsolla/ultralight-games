/* Rogue Dice Caves — Stone Golem (GDD 8.2, 14.3 monster 3), the first elite.
 * A hulking figure of rough boulders held together by glowing cracks, with a
 * crystal heart in its chest and stones floating around it. It takes the
 * colours of the current biome, so it fits all four.
 * Main challenge: weight and size. Every move is slow to start and lands
 * hard; the body sinks into the knees, and the ground answers each blow. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;

  // A rough boulder: a rounded box pushed in and out by noise, flat-shaded.
  function boulder(w, h, d, seed, round) {
    const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3);
    const p = g.attributes.position, v = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      s.copy(v).normalize().multiplyScalar(0.62);
      v.lerp(s, round === undefined ? 0.45 : round);
      const n = K.hash(v.x * 12.9 + v.y * 78.2 + v.z * 37.7 + seed) - 0.5;
      v.multiplyScalar(1 + n * 0.18);
      p.setXYZ(i, v.x * w, v.y * h, v.z * d);
    }
    g.computeVertexNormals();
    return g;
  }

  const THIGH = 0.26, SHIN = 0.22, SOLE = 0.06;
  const SIDES = [-1, 1];

  // Hip and knee angles that put the foot `fwd` ahead of the hip and `down` below it.
  function legTo(fwd, down) {
    const r = Math.min(Math.hypot(fwd, down), (THIGH + SHIN) * 0.999);
    const knee = Math.PI - Math.acos(K.clamp((THIGH * THIGH + SHIN * SHIN - r * r) / (2 * THIGH * SHIN), -1, 1));
    const hip = Math.acos(K.clamp((THIGH * THIGH + r * r - SHIN * SHIN) / (2 * THIGH * r), -1, 1));
    return [-Math.atan2(fwd, down) - hip, knee];
  }

  // The attack walk: two steps forward, later the same two steps back.
  // Each step: which foot, when, from where to where, and the body's way (metres).
  const WALK = [
    { foot: 0, t0: 0.12, t1: 0.60, from: 0, to: 0.52, b0: 0, b1: 0.28 },
    { foot: 1, t0: 0.70, t1: 1.18, from: 0, to: 0.84, b0: 0.28, b1: 0.68 },
    { foot: 1, t0: 2.05, t1: 2.50, from: 0.84, to: 0, b0: 0.68, b1: 0.28, back: true },
    { foot: 0, t0: 2.60, t1: 3.05, from: 0.52, to: 0, b0: 0.28, b1: 0, back: true },
  ];

  class StoneGolem extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const theme = opts.theme || { crystal: ['#7fd8ff', '#5aa0ff', '#d8f4ff'], glow: '#5ab0ff', accent: '#c9a2ff' };
      const rock = (opts.biome && opts.biome.rock) || { base: '#3a3a44', light: '#6a6a78' };
      const stone = new THREE.Color(rock.base).lerp(new THREE.Color(rock.light), 0.6).lerp(new THREE.Color('#77757a'), 0.4);
      if (opts.biome && opts.biome.id === 'frozen') stone.multiplyScalar(0.45);   // darker than the pale ice behind it
      const glow = new THREE.Color(theme.glow);
      const cA = new THREE.Color(theme.crystal[0]);
      this.size = 1.0 + 0.06 * K.hash(this.phase * 1.7);

      this.rig = new THREE.Group();
      this.rig.scale.setScalar(this.size);
      this.group.add(this.rig);

      this.veinBase = glow.clone().multiplyScalar(1.5);
      this.stoneMat = M.rimMaterial(this, { color: stone, roughness: 0.93, flat: true,
        rim: glow.clone().multiplyScalar(0.16), veins: { color: this.veinBase, freq: 5.5, width: 0.03 }, key: 'golem' });
      this.crystalMat = this.own(new THREE.MeshStandardMaterial({ color: cA, emissive: cA, emissiveIntensity: 1.2,
        roughness: 0.15, flatShading: true }));
      this.eyeBase = glow.clone().lerp(new THREE.Color('#ffffff'), 0.55).multiplyScalar(2.2);
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() }));
      const oct = this.own(new THREE.OctahedronGeometry(1, 0));
      const sph = this.own(new THREE.SphereGeometry(1, 12, 8));

      this.breakables = [];
      let seed = this.phase * 3.1;
      const rockAt = (parent, w, h, d, x, y, z, round) => {
        const m = new THREE.Mesh(this.own(boulder(w, h, d, seed += 17.3, round)), this.stoneMat);
        m.position.set(x, y, z);
        m.rotation.set((K.hash(seed) - 0.5) * 0.25, (K.hash(seed + 1) - 0.5) * 0.4, (K.hash(seed + 2) - 0.5) * 0.25);
        m.userData.r = Math.min(w, h, d) * 0.45;
        parent.add(m);
        this.breakables.push(m);
        return m;
      };
      const crystalAt = (parent, x, y, z, h, rx, rz) => {
        const c = new THREE.Mesh(oct, this.crystalMat);
        c.scale.set(h * 0.24, h * 0.5, h * 0.24);
        c.position.set(x, y, z);
        c.rotation.set(rx, K.hash(seed += 3.7) * 3, rz);
        c.userData.r = h * 0.12;
        parent.add(c);
        this.breakables.push(c);
        return c;
      };

      // Body: pelvis and legs, then torso with head and arms.
      this.body = new THREE.Group();
      this.rig.add(this.body);
      rockAt(this.body, 0.44, 0.2, 0.32, 0, 0.02, 0);
      this.hips = []; this.knees = []; this.ankles = [];
      for (const s of SIDES) {
        const hip = new THREE.Group();
        hip.position.set(s * 0.17, -0.04, 0);
        rockAt(hip, 0.22, 0.3, 0.24, 0, -THIGH * 0.5, 0);
        const knee = new THREE.Group();
        knee.position.y = -THIGH;
        rockAt(knee, 0.24, 0.25, 0.26, 0, -SHIN * 0.45, 0.01);
        const ankle = new THREE.Group();
        ankle.position.y = -SHIN;
        rockAt(ankle, 0.3, 0.12, 0.4, s * 0.01, -SOLE * 0.5, 0.06, 0.3);
        knee.add(ankle); hip.add(knee); this.body.add(hip);
        this.hips.push(hip); this.knees.push(knee); this.ankles.push(ankle);
      }

      this.torso = new THREE.Group();
      this.torso.position.y = 0.06;
      this.body.add(this.torso);
      rockAt(this.torso, 0.5, 0.26, 0.36, 0, 0.08, 0.02);
      rockAt(this.torso, 0.8, 0.5, 0.5, 0, 0.36, 0);
      // Crystal heart in a crack of the chest, and crystals growing from the back.
      this.core = crystalAt(this.torso, 0, 0.36, 0.25, 0.26, 0.15, 0);
      this.core.scale.set(0.07, 0.11, 0.07);
      this.halo = M.glowSprite(this, glow, 0.9, 0.45);
      this.halo.position.set(0, 0.36, 0.3);
      this.torso.add(this.halo);
      crystalAt(this.torso, 0.16, 0.6, -0.16, 0.36, -0.45, -0.35);
      crystalAt(this.torso, -0.1, 0.62, -0.2, 0.42, -0.55, 0.3);
      crystalAt(this.torso, 0.02, 0.5, -0.3, 0.28, -0.9, 0.05);

      this.head = new THREE.Group();
      this.head.position.set(0, 0.58, 0.1);
      this.torso.add(this.head);
      rockAt(this.head, 0.3, 0.26, 0.28, 0, 0.08, 0);
      rockAt(this.head, 0.36, 0.08, 0.14, 0, 0.16, 0.09, 0.3);
      rockAt(this.head, 0.24, 0.1, 0.2, 0, -0.03, 0.05);
      this.eyes = SIDES.map((s) => {
        const e = new THREE.Mesh(sph, this.eyeMat);
        e.position.set(s * 0.075, 0.1, 0.145);
        e.scale.set(0.032, 0.022, 0.015);
        e.rotation.z = -s * 0.2;
        this.head.add(e);
        return e;
      });
      this.eyeGlow = M.glowSprite(this, glow, 0.55, 0.5);
      this.eyeGlow.position.set(0, 0.1, 0.17);
      this.head.add(this.eyeGlow);

      this.uppers = []; this.elbows = [];
      for (const s of SIDES) {
        const sh = new THREE.Group();
        sh.position.set(s * 0.44, 0.5, 0);
        this.torso.add(sh);
        rockAt(sh, 0.32, 0.28, 0.32, s * 0.04, 0.05, 0);
        crystalAt(sh, s * 0.1, 0.2, -0.04, 0.24, -0.2, -s * 0.5);
        const up = new THREE.Group();
        up.rotation.order = 'XYZ';
        sh.add(up);
        rockAt(up, 0.2, 0.36, 0.2, 0, -0.17, 0);
        const el = new THREE.Group();
        el.position.y = -0.34;
        up.add(el);
        rockAt(el, 0.24, 0.32, 0.24, 0, -0.16, 0);
        rockAt(el, 0.32, 0.27, 0.32, 0, -0.38, 0.01, 0.35);
        this.uppers.push(up); this.elbows.push(el);
      }

      // Stones floating around the golem.
      this.pebbles = [];
      for (let i = 0; i < 6; i++) {
        const r = 0.06 + 0.05 * K.hash(seed + i);
        const m = rockAt(this.rig, r, r * 0.9, r, 0, 0.8, 0);
        this.pebbles.push({ m, a: i / 6 * Math.PI * 2, R: 0.6 + 0.12 * K.hash(seed + i * 3), y: 0.6 + 0.4 * K.hash(seed + i * 5),
          sp: 0.35 + 0.25 * K.hash(seed + i * 7), p: new THREE.Vector3(), vy: 0, off: 0 });
      }

      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 1.5 * this.size);
      this.puddle = M.floorDecal(this, 'glow', glow, 1.8 * this.size);
      this.rubble = new M.Droplets(this, stone, 40, true);
      this.rubble.mesh.material.emissiveIntensity = 0.06;
      this.rubble.mesh.material.opacity = 1;
      this.chips = new M.Droplets(this, cA, 24, true);
      this.sparks = new M.Sparks(this, glow, 90, { buoy: 0.5, drag: 1.8 });
      this.spirit = new M.SpiritBurst(this, glow, 160);
      this.ring = new M.Ring(this, glow);
      this.fx.push(this.rubble, this.chips, this.sparks, this.spirit, this.ring);

      this.J = {}; this.tgt = {};
      this.restPose(this.J, this.phase);
      this.P = {};
      this.fired = {};
      this.play('idle');
      this.update(0);
    }

    once(key, fn) { if (!this.fired[key]) { this.fired[key] = true; fn(); } }
    at(x, y, z) { return new THREE.Vector3(x * this.size, y * this.size, z * this.size); }

    onStart(name) {
      this.fired = {};
      if (this.broken && name !== 'dead') this.restore();
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      if (name === 'hit') {
        this.rubble.burst(this.at(0, 0.95, 0.25), 6, 1.4, new THREE.Vector3(0, 0, 0.5));
        this.chips.burst(this.at(0, 0.95, 0.28), 4, 1.3, new THREE.Vector3(0, 0, 0.4));
      }
      if (name === 'block') this.ring.start(this.at(0, 0.98, 0.55), 1.7 * this.size, 0.55, false);
    }

    // Standing still: slow, heavy breathing, a shift of weight, a look around.
    restPose(J, T) {
      const br = Math.sin(T * 1.3), sw = Math.sin(T * 0.45);
      J.bx = 0.012 * sw; J.by = 0.006 * br; J.bz = 0; J.broll = 0.025 * sw;
      J.lean = 0.2 + 0.025 * br; J.twist = 0.06 * Math.sin(T * 0.31);
      J.hx = -0.05 + 0.04 * Math.sin(T * 0.5);
      J.hy = 0.35 * Math.sin(T * 0.27) * (Math.sin(T * 0.11) > 0 ? 1 : 0.3);
      for (let i = 0; i < 2; i++) {
        const s = SIDES[i];
        J['ux' + i] = -0.12 + 0.06 * Math.sin(T * 0.7 + i * 2);
        J['uz' + i] = 0.22 + 0.03 * br;
        J['ex' + i] = -0.3 - 0.05 * Math.sin(T * 0.7 + i * 2);
        J['lh' + i] = -0.18;
        J['lk' + i] = 0.36 + 0.07 * s * sw;
      }
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, J = this.tgt, P = this.P;
      this.restPose(J, T);
      P.vein = 1; P.eye = 1; P.core = 1; P.flash = 0; P.emerge = 0; P.shield = 0; P.shake = 0;
      let rate = 7;
      const mix = (key, v, w) => { J[key] += (v - J[key]) * w; };
      const arms = (ux, uz, ex, w) => { for (let i = 0; i < 2; i++) { mix('ux' + i, ux, w); mix('uz' + i, uz, w); mix('ex' + i, ex, w); } };
      const legs = (lh, lk, w) => { for (let i = 0; i < 2; i++) { mix('lh' + i, lh, w); mix('lk' + i, lk, w); } };

      if (name === 'appear') {
        // Climbs out of the floor, slams the ground with both fists, then wakes up.
        const e = K.easeOut(K.seg(t, 0, 1.15));
        P.emerge = -1.55 * (1 - e);
        P.shake = 0.02 * (1 - e) * (t < 1.15 ? 1 : 0);
        rate = 60;
        if (t < 1.15) { arms(-1.15, 0.35, -0.9, 1); mix('hx', 0.45, 1); legs(-0.4, 0.8, 1 - e); }
        else if (t < 1.38) { const k = K.smooth(K.seg(t, 1.15, 1.38)); arms(K.lerp(-1.15, -2.3, k), 0.25, K.lerp(-0.9, -0.5, k), 1); mix('lean', -0.1, k); mix('hx', K.lerp(0.45, 0.1, k), 1); }
        else if (t < 1.52) { const k = K.easeIn(K.seg(t, 1.38, 1.52)); arms(K.lerp(-2.3, -0.5, k), 0.25, K.lerp(-0.5, -0.2, k), 1); mix('lean', K.lerp(-0.1, 0.6, k), 1); legs(-0.5, 0.85, k); mix('hx', -0.15, 1); }
        else { const k = K.smooth(K.seg(t, 1.6, 2.2)); arms(-0.5, 0.25, -0.2, 1 - k); mix('lean', 0.6, 1 - k); legs(-0.5, 0.85, 1 - k); mix('hx', -0.15, 1 - k); }
        P.eye = t < 1.6 ? 0 : K.seg(t, 1.6, 1.9) * (0.6 + 0.4 * Math.abs(Math.sin(t * 37)));
        P.vein = 0.3 + 0.7 * K.seg(t, 1.0, 1.9);
        if (t < 1.1) this.once('e' + Math.floor(t / 0.14), () => {
          const a = Math.random() * 6.3;
          this.rubble.burst(this.at(Math.cos(a) * 0.35, 0.03, Math.sin(a) * 0.3), 3, 1.1);
          this.sparks.burst(this.at(Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.3), 3, 0.5, null, 0.9);
        });
        if (t > 1.48) this.once('slam', () => this.slam(0.62, 1.8));
      } else if (name === 'attack') {
        // Strides at the player in two heavy steps with its fists rising,
        // slams the ground, then trudges back to its place.
        rate = 60;
        const foot = [0, 0], lift = [0, 0];
        let z = 0, sway = 0, rise = 0, thud = 0;
        for (const w of WALK) {
          const k = K.seg(t, w.t0, w.t1);
          if (k <= 0) continue;
          foot[w.foot] = K.lerp(w.from, w.to, K.smooth(k));
          z = K.lerp(w.b0, w.b1, K.smooth(k));
          if (k < 1) {
            const up = Math.sin(Math.PI * k);
            lift[w.foot] = (w.back ? 0.07 : 0.11) * up;
            sway = -SIDES[w.foot] * up;          // weight over the standing leg
            rise = 0.012 * up;
          } else {
            thud += Math.exp(-9 * (t - w.t1)) * (w.back ? 0.5 : 1);
            this.once('step' + w.t0, () => this.footfall(w.foot, foot[w.foot], w.back ? 0.5 : 1));
          }
        }
        const slamK = K.easeIn(K.seg(t, 1.32, 1.50)), up = K.smooth(K.seg(t, 1.5, 2.1));
        const down = slamK * (1 - up);
        z += 0.12 * down;                        // the whole body goes into the blow
        const walk = K.smooth(K.seg(t, 0, 0.12)) * (1 - K.smooth(K.seg(t, 3.05, 3.25)));
        const hipH = K.lerp(0.472, 0.38, walk) + rise - 0.025 * thud - 0.06 * down;   // low enough for the long stride
        for (let i = 0; i < 2; i++) {
          const [lh, lk] = legTo(foot[i] - z, hipH - lift[i]);
          mix('lh' + i, lh, walk); mix('lk' + i, lk, walk);
        }
        mix('bz', z, 1); mix('bx', 0, walk); mix('by', 0, walk);
        mix('broll', 0.05 * sway, walk); mix('twist', 0.12 * sway, walk); mix('hy', 0, walk);

        if (t < 1.32) {
          // The fists climb during both steps and hang at the top for a moment.
          const k = K.smooth(K.seg(t, 0.15, 1.2));
          arms(-2.75, 0.38, -0.35, k);           // spread a little, so the raised fists read from the front
          mix('lean', -0.18 + 0.05 * thud, k); mix('hx', 0.3, k);
          P.vein = 1 + 1.4 * k; P.core = 1 + 0.8 * k;
        } else if (t < 1.5) {
          const k = slamK;
          arms(K.lerp(-2.75, -0.55, k), K.lerp(0.38, 0.06, k), K.lerp(-0.35, -0.12, k), 1);
          mix('lean', K.lerp(-0.18, 0.66, k), 1); mix('hx', K.lerp(0.3, -0.25, k), 1);
          P.vein = 2.4; P.core = 1.8;
        } else {
          const k = K.smooth(K.seg(t, 1.8, 2.5));
          arms(-0.55, 0.06, -0.12, 1 - k);
          mix('lean', 0.66, 1 - k); mix('hx', -0.25, 1 - k);
          P.shake = 0.035 * Math.exp(-6 * (t - 1.5));
          P.vein = 1 + 1.4 * (1 - k); P.core = 1 + 0.8 * (1 - k);
        }
        if (t > 1.49) this.once('slam', () => this.slam(1.15, 3.0));
      } else if (name === 'block') {
        // Fists up in front of the face, crouched, stones forming a wall.
        const k = K.smooth(K.seg(t, 0, 0.22)) * (1 - K.smooth(K.seg(t, 1.0, 1.3)));
        arms(-0.85, -0.28, -1.95, k);
        mix('lean', 0.34, k); mix('hx', 0.22, k); mix('bz', -0.04, k); legs(-0.45, 0.75, k);
        P.vein = 1 + 1.4 * k; P.core = 1 - 0.5 * k; P.shield = k;
        rate = 14;
      } else if (name === 'hit') {
        // Barely moves: a short jolt back, the head knocked up, chips flying.
        const d = Math.exp(-6 * t);
        mix('lean', J.lean - 0.16 * d * Math.cos(t * 9), 1); mix('hx', J.hx - 0.3 * d, 1); mix('bz', -0.05 * d, 1);
        legs(-0.3, 0.55, d);
        P.flash = Math.exp(-8 * t); P.vein = 1 + 1.5 * Math.exp(-5 * t);
        rate = 30;
      } else if (name === 'death') {
        // Shakes as the cracks blaze, then falls apart into loose boulders.
        if (t < 0.55) {
          const k = K.seg(t, 0, 0.5);
          arms(-0.7, 0.45, -0.6, k); mix('hx', -0.45, k); legs(-0.4, 0.7, k);
          P.shake = 0.035 * K.seg(t, 0, 0.2);
          P.vein = 1 + 3.5 * k;
          P.eye = 0.4 + 0.6 * Math.abs(Math.sin(t * 31));
          rate = 12;
        } else {
          this.once('break', () => {
            this.breakApart();
            this.rubble.burst(this.at(0, 0.5, 0), 16, 1.8);
            this.sparks.burst(this.at(0, 0.7, 0), 30, 1.4, null, 1.1, 4);
            this.ring.start(this.at(0, 0.03, 0), 2.6 * this.size, 0.7, true);
          });
          P.vein = 4.5 * (1 - K.seg(t, 0.6, 1.6)); P.eye = 0;
          P.core = 1 + 2 * K.seg(t, 0.55, 0.8) - 3 * K.seg(t, 0.9, 1.5);
          if (t > 1.45) this.once('spirit', () => this.spirit.start(this.at(0, 0.35, 0), 0.6 * this.size));
          this.simBreak(dt, t);
        }
      }

      // Ease the joints toward this frame's pose: heavy limbs never snap.
      const k = rate >= 60 ? 1 : 1 - Math.exp(-dt * rate);
      for (const key in J) this.J[key] = this.J[key] === undefined ? J[key] : this.J[key] + (J[key] - this.J[key]) * k;
      if (!this.broken) { this.applyJoints(P); this.updatePebbles(dt, T, name, t); }
      this.applyLooks(P, T);
    }

    // Fists hit the floor: a ring on the ground, rubble, sparks, stones jump.
    slam(z, size) {
      this.ring.start(this.at(0, 0.03, z), size * this.size, 0.6, true);
      this.rubble.burst(this.at(0, 0.06, z), 16, 1.7, new THREE.Vector3(0, 0.2, 0.3));
      this.sparks.burst(this.at(0, 0.08, z), 22, 1.3, null, 0.9, 4);
      this.chips.burst(this.at(0, 0.08, z), 6, 1.5);
      for (const p of this.pebbles) p.vy = 1.2 + Math.random() * 0.6;
    }

    // A heavy foot lands: dust stones, a small ring, the floating stones bounce.
    footfall(i, z, power) {
      const at = this.at(SIDES[i] * 0.18, 0.03, z + 0.06);
      this.ring.start(at, 0.95 * power * this.size, 0.4, true);
      this.rubble.burst(at, Math.round(8 * power), 1.0 * power + 0.2);
      this.sparks.burst(at, Math.round(8 * power), 0.6, null, 0.6, 3);
      for (const p of this.pebbles) p.vy = Math.max(p.vy, 0.6 * power);
    }

    applyJoints(P) {
      const J = this.J;
      let h = 0;
      for (let i = 0; i < 2; i++) {
        const lh = J['lh' + i], lk = J['lk' + i];
        this.hips[i].rotation.x = lh;
        this.knees[i].rotation.x = lk;
        this.ankles[i].rotation.x = -(lh + lk);
        h = Math.max(h, THIGH * Math.cos(lh) + SHIN * Math.cos(lh + lk) + SOLE);
      }
      const sh = P.shake ? P.shake * Math.sin(this.time * 61) : 0;
      this.body.position.set(J.bx + sh, h + 0.04 + J.by + P.emerge, J.bz);
      this.body.rotation.set(0, 0, J.broll + sh * 2);
      this.torso.rotation.set(J.lean, J.twist, 0);
      this.head.rotation.set(J.hx, J.hy, 0);
      for (let i = 0; i < 2; i++) {
        this.uppers[i].rotation.set(J['ux' + i], 0, SIDES[i] * J['uz' + i]);
        this.elbows[i].rotation.x = J['ex' + i];
      }
    }

    // Floating stones orbit the waist; when blocking they gather into a wall.
    updatePebbles(dt, T, name, t) {
      const P = this.P, tgt = this.tmpV || (this.tmpV = new THREE.Vector3());
      const em = P.emerge;
      this.pebbles.forEach((p, i) => {
        p.a += dt * p.sp * (name === 'attack' && t < 1.45 ? 2.5 : 1);
        tgt.set(Math.cos(p.a) * p.R, p.y + 0.05 * Math.sin(T * 1.3 + i * 1.7), Math.sin(p.a) * p.R * 0.8 + this.J.bz);
        if (P.shield > 0) {
          const a = i / this.pebbles.length * Math.PI * 2 + T * 0.6;
          tgt.lerp(new THREE.Vector3(Math.cos(a) * 0.3, 0.95 + Math.sin(a) * 0.26, 0.62), P.shield);
        }
        tgt.y += em;
        p.vy -= 5 * dt; p.off = Math.max(0, p.off + p.vy * dt);
        if (p.off === 0) p.vy = 0;
        tgt.y += p.off;
        if (p.p.lengthSq() === 0) p.p.copy(tgt);
        p.p.lerp(tgt, 1 - Math.exp(-dt * 5));
        p.m.position.copy(p.p);
        p.m.rotation.x += dt * (0.4 + i * 0.1); p.m.rotation.y += dt * 0.3;
      });
    }

    applyLooks(P, T) {
      const u = this.stoneMat.userData.u;
      u.uVein.value.copy(this.veinBase).multiplyScalar(Math.max(0, P.vein));
      u.uFlash.value.setRGB(0.7 * P.flash, 0.55 * P.flash, 0.45 * P.flash);
      const pulse = 0.85 + 0.15 * Math.sin(T * 2.6);
      this.crystalMat.emissiveIntensity = 1.2 * Math.max(0, P.core) * pulse;
      this.halo.material.opacity = 0.45 * K.clamp(P.core, 0, 2) * pulse;
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(Math.max(0.02, P.eye));
      for (const e of this.eyes) e.visible = P.eye > 0.01 && !this.broken;
      this.eyeGlow.visible = P.eye > 0.01 && !this.broken;
      this.eyeGlow.material.opacity = 0.5 * P.eye;
      const em = K.clamp(1 + P.emerge / 1.2, 0, 1);
      const gone = this.broken ? 1 - K.seg(this.animT, 0.6, 1.2) : 1;
      this.shadow.material.opacity = 0.75 * em * gone;
      this.puddle.material.opacity = 0.22 * em * K.clamp(P.vein, 0, 2.5) / 1.5;
      this.puddle.position.z = (0.1 + this.J.bz) * this.size;
      this.shadow.position.z = this.J.bz * this.size;
    }

    // Death: every boulder lets go of the body and falls on its own.
    breakApart() {
      this.rig.updateMatrixWorld(true);
      this.broken = [];
      const c = new THREE.Vector3(0, 0.75, 0.1);
      for (const m of this.breakables) {
        const saved = { parent: m.parent, p: m.position.clone(), q: m.quaternion.clone(), s: m.scale.clone() };
        this.rig.attach(m);
        const dir = m.position.clone().sub(c);
        dir.y *= 0.3;
        if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
        dir.normalize();
        const v = dir.multiplyScalar(0.35 + Math.random() * 0.7);
        v.y += 0.3 + Math.random() * 0.7;
        v.z += 0.15;
        this.broken.push({ m, saved, v, s0: m.scale.clone(), rest: false,
          axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
          w: 2 + Math.random() * 5 });
      }
    }

    simBreak(dt, t) {
      const q = this.tmpQ || (this.tmpQ = new THREE.Quaternion());
      const shrink = 1 - K.easeIn(K.seg(t, 1.7, 2.45));
      for (const b of this.broken || []) {
        const r = (b.m.userData.r || 0.05) * b.s0.y;
        if (!b.rest) {
          b.v.y -= 5.5 * dt;
          b.m.position.addScaledVector(b.v, dt);
          b.m.quaternion.premultiply(q.setFromAxisAngle(b.axis, b.w * dt));
          if (b.m.position.y < r) {
            b.m.position.y = r;
            b.v.y = -b.v.y * 0.3; b.v.x *= 0.55; b.v.z *= 0.55; b.w *= 0.5;
            if (Math.abs(b.v.y) < 0.35) { b.rest = true; b.v.set(0, 0, 0); }
          }
        }
        b.m.scale.copy(b.s0).multiplyScalar(Math.max(0.001, shrink));
        if (b.rest) b.m.position.y = r * shrink - 0.04 * (1 - shrink);
      }
    }

    restore() {
      for (const b of this.broken) {
        b.saved.parent.add(b.m);
        b.m.position.copy(b.saved.p); b.m.quaternion.copy(b.saved.q); b.m.scale.copy(b.saved.s);
      }
      this.broken = null;
    }

    tapCenter() { return this.group.localToWorld(this.at(0, 0.85, this.J.bz)); }
  }
  StoneGolem.DURATIONS = { appear: 2.3, attack: 3.3, block: 1.3, hit: 0.8, death: 2.6 };
  StoneGolem.prototype.tapRadius = 0.65;

  M.register({
    id: 'golem', name: 'Stone Golem', biome: 'crystal', elite: true, group: [1, 1], cls: StoneGolem,
    eyes: { color: '#ffd27a', r: 0.06, gap: 0.2 },
  });
})(typeof window !== 'undefined' ? window : globalThis);
