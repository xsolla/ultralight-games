/* Rogue Dice Caves — Magma Hound (GDD 8.1, 14.3 monster 7).
 * A heavy dog of cooled lava: black rock plates over a molten inside, glowing
 * cracks, a burning mane of obsidian spikes and fire in its throat.
 * Main challenge: four-legged movement and glowing cracks. Paws stay planted
 * and step in diagonal pairs; hind legs have a real hock. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const SIDES = [-1, 1];
  const HEIGHT = 0.47;                       // body centre above the floor
  const BACK = V(0, 0, -1), AHEAD = V(0, 0, 1);

  class MagmaHound extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const home = opts.biome && opts.biome.id === 'ember' && opts.theme;
      const cA = new THREE.Color(home ? opts.theme.crystal[0] : '#ff7a2a');
      const cHot = new THREE.Color(home ? opts.theme.crystal[2] : '#ffd07a');
      const cGlow = new THREE.Color(home ? opts.theme.glow : '#ff5a1a');
      this.size = 1.12 + 0.08 * K.hash(this.phase * 1.9);
      this.turn = opts.index === 1 ? -0.5 : 0.5;   // stands at an angle, so its whole body reads

      this.rig = new THREE.Group();
      this.rig.scale.setScalar(this.size);
      this.group.add(this.rig);
      this.body = new THREE.Group();
      this.body.rotation.order = 'YXZ';
      this.rig.add(this.body);

      this.veinBase = cGlow.clone().lerp(cHot, 0.4).multiplyScalar(1.7);
      this.rockMat = M.rimMaterial(this, { color: new THREE.Color('#2b1d1b'), roughness: 0.85, flat: true,
        rim: cGlow.clone().multiplyScalar(0.4), rimPow: 2.2, veins: { color: this.veinBase, freq: 1.5, width: 0.075 }, key: 'hound' });
      this.hotMat = this.own(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      this.hotBase = cHot.clone().lerp(cA, 0.35).multiplyScalar(1.6);
      this.spikeMat = this.own(new THREE.MeshStandardMaterial({ color: '#1a0d0c', emissive: cA, emissiveIntensity: 0.7, roughness: 0.2, flatShading: true }));
      this.eyeBase = cHot.clone().lerp(new THREE.Color('#ffffff'), 0.3).multiplyScalar(2.3);
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() }));
      const lumps = [0, 1, 2, 3].map(i => M.lump(this, this.phase + i * 9.1, 0.2));
      const sph = this.own(new THREE.SphereGeometry(1, 12, 8));
      const cone = this.own(new THREE.ConeGeometry(1, 1, 5));
      const oct = this.own(new THREE.OctahedronGeometry(1, 0));
      let ln = 0;
      const rock = (parent, x, y, z, sx, sy, sz, rx) => {
        const m = new THREE.Mesh(lumps[ln++ % 4], this.rockMat);
        m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.x = rx || 0;
        parent.add(m);
        return m;
      };
      const put = (parent, geom, mat, x, y, z, sx, sy, sz, rx, rz) => {
        const m = new THREE.Mesh(geom, mat);
        m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx || 0, 0, rz || 0);
        parent.add(m);
        return m;
      };

      // Trunk: deep chest, tucked belly, strong haunches.
      this.chest = rock(this.body, 0, 0.02, 0.19, 0.175, 0.195, 0.23);
      rock(this.body, 0, 0.0, -0.07, 0.135, 0.14, 0.22);
      rock(this.body, 0, 0.01, -0.29, 0.155, 0.165, 0.18);
      for (const s of SIDES) { rock(this.body, s * 0.12, 0.03, 0.23, 0.085, 0.14, 0.11); rock(this.body, s * 0.115, 0.0, -0.3, 0.08, 0.13, 0.12); }

      // Burning mane: obsidian spikes along the spine.
      this.spikes = [];
      const SP = [[0.36, 0.17, 0.17], [0.27, 0.2, 0.24], [0.16, 0.2, 0.26], [0.04, 0.16, 0.22], [-0.09, 0.14, 0.19], [-0.21, 0.15, 0.17], [-0.33, 0.14, 0.13]];
      SP.forEach(([z, y, h], i) => {
        for (const s of i < 4 ? [-1, 1] : [0]) {
          const m = put(this.body, oct, this.spikeMat, s * 0.05, y, z, h * 0.17, h * 0.5, h * 0.2, -0.55, -s * 0.3);
          this.spikes.push({ m, h, y, z });
        }
      });
      this.backGlow = M.glowSprite(this, cGlow, 0.75, 0.4);
      this.backGlow.position.set(0, 0.2, 0.1);
      this.body.add(this.backGlow);

      // Neck and head.
      this.neck = new THREE.Group();
      this.neck.position.set(0, 0.1, 0.33);
      this.body.add(this.neck);
      rock(this.neck, 0, 0.05, 0.05, 0.11, 0.14, 0.12, 0.5);
      this.head = new THREE.Group();
      this.head.position.set(0, 0.14, 0.13);
      this.neck.add(this.head);
      rock(this.head, 0, 0.0, 0, 0.115, 0.1, 0.125);
      rock(this.head, 0, -0.012, 0.14, 0.066, 0.05, 0.1);                  // muzzle
      put(this.head, sph, this.own(new THREE.MeshBasicMaterial({ color: '#0c0505' })), 0, 0.012, 0.235, 0.026, 0.018, 0.014);
      put(this.head, sph, this.hotMat, 0, -0.045, 0.1, 0.045, 0.022, 0.085);  // fire in the throat
      this.jaw = new THREE.Group();
      this.jaw.position.set(0, -0.05, 0.03);
      this.head.add(this.jaw);
      rock(this.jaw, 0, -0.014, 0.09, 0.056, 0.026, 0.1);
      const tooth = this.own(new THREE.MeshBasicMaterial({ color: '#ffe9cf' }));
      for (const s of SIDES) {
        put(this.head, cone, tooth, s * 0.04, -0.062, 0.2, 0.01, 0.045, 0.01, Math.PI);
        put(this.head, cone, tooth, s * 0.048, -0.055, 0.145, 0.008, 0.028, 0.008, Math.PI);
        put(this.jaw, cone, tooth, s * 0.032, 0.022, 0.16, 0.009, 0.034, 0.009);
      }
      this.eyes = []; this.ears = [];
      for (const s of SIDES) {
        const e = put(this.head, sph, this.eyeMat, s * 0.066, 0.03, 0.098, 0.027, 0.018, 0.014, 0, s * 0.35);
        e.rotation.y = s * 0.45;
        this.eyes.push(e);
        rock(this.head, s * 0.06, 0.058, 0.09, 0.045, 0.018, 0.035).rotation.z = s * 0.35;   // brow
        const ear = new THREE.Group();
        ear.position.set(s * 0.075, 0.07, -0.03);
        put(ear, cone, this.rockMat, 0, 0.06, 0, 0.036, 0.15, 0.022);
        this.head.add(ear);
        this.ears.push(ear);
      }
      this.eyeGlow = M.glowSprite(this, cA, 0.38, 0.35);
      this.eyeGlow.position.set(0, 0.02, 0.15);
      this.head.add(this.eyeGlow);

      // Tail: a chain with an ember at the end.
      this.tail = [];
      let tp = this.body;
      for (let i = 0; i < 5; i++) {
        const g = new THREE.Group();
        if (i === 0) g.position.set(0, 0.08, -0.44); else g.position.z = -0.09;
        rock(g, 0, 0, -0.045, 0.036 - i * 0.004, 0.034 - i * 0.004, 0.06);
        tp.add(g); tp = g;
        this.tail.push(g);
      }
      put(tp, oct, this.hotMat, 0, 0, -0.13, 0.026, 0.026, 0.06);

      // Legs, placed joint by joint every frame.
      this.legs = [];
      const homes = [];
      for (const front of [true, false]) for (const s of SIDES) {
        homes.push({ x: s * 0.145, z: front ? 0.24 : -0.33, pair: front === (s > 0) ? 0 : 1 });
        const seg = [rock(this.rig, 0, 0, 0, 1, 1, 1), rock(this.rig, 0, 0, 0, 1, 1, 1)];
        if (!front) seg.push(rock(this.rig, 0, 0, 0, 1, 1, 1));
        const paw = new THREE.Group();
        rock(paw, 0, 0.03, 0.025, 0.066, 0.04, 0.085);
        for (let c = -1; c <= 1; c++) put(paw, cone, this.hotMat, c * 0.034, 0.018, 0.115, 0.01, 0.045, 0.01, Math.PI / 2);
        this.rig.add(paw);
        this.legs.push({ front, seg, paw, hip: V(s * 0.125, front ? -0.03 : -0.02, front ? 0.23 : -0.3), a: V(0, 0, 0), k: V(0, 0, 0), c: V(0, 0, 0) });
      }
      this.walker = new M.Walker(this, homes, { reach: 0.1, time: 0.17, lift: 0.09 });

      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 1.15 * this.size);
      this.puddle = M.floorDecal(this, 'glow', cGlow, 1.5 * this.size);
      this.flames = new M.Sparks(this, cA, 170, { buoy: 1.5, drag: 1.6, parent: this.rig });
      this.rubble = new M.Droplets(this, new THREE.Color('#2b1d1b'), 34, true);
      this.rubble.mesh.material.emissive.copy(cGlow); this.rubble.mesh.material.emissiveIntensity = 0.25; this.rubble.mesh.material.opacity = 1;
      this.spirit = new M.SpiritBurst(this, cA, 140);
      this.ring = new M.Ring(this, cA);
      this.fx.push(this.flames, this.rubble, this.spirit, this.ring);

      this.B = { x: 0, z: 0, y: HEIGHT, pitch: 0, roll: 0, yaw: this.turn, nx: 0, ny: 0, hx: 0, jaw: 0, spike: 0, ear: 0, wag: 1 };
      this.P = {}; this.fired = {};
      this.tmp = V(0, 0, 0);
      this.play('idle');
      this.update(0);
      this.walker.place(0, 0, this.turn);
    }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      this.body.visible = true;
      for (const l of this.legs) { l.paw.visible = true; for (const s of l.seg) s.visible = true; }
      if (name === 'appear') this.walker.place(0, 0, this.turn);
      if (name === 'hit') {
        this.rubble.burst(this.at(0, 0.6, 0.35), 8, 1.4, V(0, 0, 0.4));
        this.flames.burst(V(0, 0.6, 0.4), 16, 1.1, null, 0.7, 5);
      }
      if (name === 'block') this.ring.start(this.at(0, 0.5, 0.55), 1.3 * this.size, 0.5, false);
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, P = this.P, B = this.B, br = Math.sin(T * 2.3);
      P.flash = 0; P.vein = 1; P.eye = 1; P.emerge = 0; P.air = 0; P.fire = 1; P.splay = 0;
      // At rest: panting, shifting its weight, eyes on the player.
      const b = { x: 0.02 * Math.sin(T * 0.6), z: 0.015 * Math.sin(T * 0.43), y: HEIGHT + 0.008 * br, pitch: 0.02 * Math.sin(T * 0.5), roll: 0.025 * Math.sin(T * 0.6),
        yaw: this.turn + 0.12 * Math.sin(T * 0.27), nx: 0.05 + 0.05 * Math.sin(T * 0.7), ny: 0, hx: 0.04 * br,
        jaw: 0.2 + 0.09 * Math.sin(T * 4.6), spike: 0.06 * br, ear: 0, wag: 1 };
      let ease = 8;

      if (name === 'appear') {
        // Climbs out of a pool of glowing rock, then shakes the lava off.
        const k = K.easeOut(K.seg(t, 0.1, 0.95)), sh = K.seg(t, 0.95, 1.05) * (1 - K.seg(t, 1.4, 1.65));
        P.emerge = -0.95 * (1 - k);
        b.pitch = -0.4 * (1 - k); b.nx = -0.4 * (1 - k); b.jaw = 0.6 * K.seg(t, 0.7, 0.95);
        b.roll = 0.22 * Math.sin(t * 32) * sh; b.ear = 0.6 * sh;
        P.vein = 3.2 - 2.2 * K.seg(t, 0.5, 1.7); P.fire = 2.5; P.eye = K.seg(t, 0.6, 0.8);
        ease = 30;
        if (t < 0.9) this.once('e' + Math.floor(t / 0.13), () => {
          const a = Math.random() * 6.3;
          this.flames.burst(V(Math.cos(a) * 0.35, 0.03, Math.sin(a) * 0.35), 7, 0.9, V(0, 0.5, 0), 0.9, 5);
          this.rubble.burst(this.at(Math.cos(a) * 0.35, 0.03, Math.sin(a) * 0.35), 2, 1.1);
        });
        if (sh > 0.5) this.once('s' + Math.floor(t / 0.1), () => this.flames.burst(V(0, 0.55, 0), 12, 1.5, null, 0.7, 4));
      } else if (name === 'attack') {
        // Crouches, leaps at the player and lands with one crushing bite; then trots back.
        b.yaw = 0; b.x = 0; ease = 0;
        if (t < 0.45) {
          const k = K.smooth(K.seg(t, 0, 0.36));
          b.yaw = this.turn * (1 - k); b.z = -0.14 * k; b.y = HEIGHT - 0.12 * k; b.pitch = 0.12 * k; b.nx = -0.25 * k; b.jaw = 0.2 + 0.2 * k; b.ear = k; b.spike = 0.5 * k; b.wag = 0.2;
          P.vein = 1 + 1.6 * k; P.fire = 1 + 2 * k;
          ease = 16;
        } else if (t < 0.76) {
          const k = K.seg(t, 0.45, 0.76);
          b.z = K.lerp(-0.14, 0.95, k); b.y = HEIGHT - 0.12 * (1 - k) + 0.42 * Math.sin(Math.PI * k);
          b.pitch = K.lerp(-0.45, 0.32, k); b.nx = K.lerp(-0.1, -0.45, k); b.jaw = 0.95 * K.seg(k, 0, 0.5); b.ear = 1; b.spike = 0.6;
          P.air = 1; P.vein = 2.6; P.fire = 4;
        } else if (t < 1.1) {
          const k = K.seg(t, 0.76, 1.1), d = Math.exp(-7 * k);
          b.z = 0.95; b.y = HEIGHT - 0.17 * d; b.pitch = 0.32 * d; b.nx = 0.35 * d; b.jaw = 0; b.ear = 0.8; b.spike = 0.6 * d;
          P.vein = 1 + 2 * d; P.fire = 2;
          this.once('bite', () => {
            this.walker.place(0, 0.95, 0);
            this.ring.start(this.at(0, 0.03, 1.35), 2.2 * this.size, 0.5, true);
            this.flames.burst(V(0, 0.4, 1.5), 40, 1.9, null, 0.8, 6);
            this.rubble.burst(this.at(0, 0.06, 1.3), 14, 1.7);
          });
        } else {
          const k = K.smooth(K.seg(t, 1.1, 2.0));
          b.z = 0.95 * (1 - k); b.yaw = this.turn * K.smooth(K.seg(t, 1.6, 2.1));
          b.pitch = 0.03 * Math.sin(t * 18) * (1 - k);
          ease = 22;
        }
      } else if (name === 'block') {
        // Drops low, head down behind a wall of flaring spikes.
        const k = K.smooth(K.seg(t, 0, 0.14)) * (1 - K.smooth(K.seg(t, 0.8, 1.05)));
        b.yaw = K.lerp(b.yaw, 0, k); b.y -= 0.13 * k; b.pitch = 0.2 * k; b.nx = 0.65 * k; b.hx = 0.35 * k; b.jaw = 0; b.spike = 0.95 * k; b.ear = k; b.z = -0.08 * k; b.wag = 1 - k;
        P.vein = 1 + 2.4 * k; P.fire = 1 + 4 * k;
        ease = 22;
      } else if (name === 'hit') {
        const d = Math.exp(-5 * t);
        b.z = -0.2 * d; b.pitch = -0.3 * d; b.roll = 0.22 * K.jiggle(t, 16, 5); b.nx = -0.5 * d; b.ny = 0.5 * K.jiggle(t, 10, 4); b.jaw = 0.8 * d; b.ear = d; b.wag = 0;
        P.flash = Math.exp(-9 * t); P.vein = 1 + 1.6 * d; P.eye = 1 - 0.7 * d;
        ease = 28;
      } else if (name === 'death') {
        // Blazes up, sinks to the ground, cools to dead rock and crumbles.
        const k = K.smooth(K.seg(t, 0.2, 0.85)), cool = K.seg(t, 0.8, 1.5);
        b.y = K.lerp(HEIGHT, 0.17, k); b.roll = 0.5 * k; b.pitch = 0.08 * k; b.nx = 0.75 * k; b.hx = 0.2 * k; b.jaw = 0.5 * (1 - k); b.ear = k; b.wag = 0; b.x = 0.05 * k;
        P.splay = k; P.flash = Math.exp(-8 * t);
        P.vein = (1 + 2.5 * K.seg(t, 0, 0.3)) * (1 - cool); P.eye = 1 - K.seg(t, 0.6, 1.0); P.fire = t < 0.5 ? 4 : Math.max(0, 1 - cool * 1.5);
        ease = 14;
        if (t > 1.6) this.once('crumble', () => {
          this.body.visible = false;
          for (const l of this.legs) { l.paw.visible = false; for (const s of l.seg) s.visible = false; }
          for (const z of [-0.3, 0, 0.3]) this.rubble.burst(this.at(0, 0.2, z), 10, 1.1);
          this.flames.burst(V(0, 0.15, 0), 45, 1.0, null, 1.1, 5);
          this.spirit.start(this.at(0, 0.05, 0), 0.45 * this.size);
        });
      }
      if (name !== 'hit') b.ny = -b.yaw * 0.85 + 0.12 * Math.sin(T * 0.5) * (name === 'idle' ? 1 : 0);

      const e = ease ? 1 - Math.exp(-dt * ease) : 1;
      for (const key in B) B[key] += (b[key] - B[key]) * e;
      this.apply(T, dt);
    }

    apply(T, dt) {
      const B = this.B, P = this.P;
      this.rig.position.y = P.emerge * this.size;
      this.body.position.set(B.x, B.y, B.z);
      this.body.rotation.set(B.pitch, B.yaw, B.roll);
      const br = 1 + 0.025 * Math.sin(T * 2.3);
      this.chest.scale.set(0.175 * br, 0.195 * br, 0.23);
      this.neck.rotation.set(B.nx, B.ny * 0.5, 0);
      this.head.rotation.set(-B.nx * 0.35 + B.hx, B.ny * 0.5, 0);
      this.jaw.rotation.x = 0.7 * Math.max(0, B.jaw);
      this.ears.forEach((ear, i) => ear.rotation.set(-0.35 - 0.8 * B.ear, 0, -SIDES[i] * (0.35 + 0.2 * B.ear) + 0.25 * Math.max(0, Math.sin(T * 1.7 + i * 2) - 0.92) * 12 * Math.sin(T * 30)));
      this.tail.forEach((g, i) => g.rotation.set(i === 0 ? 0.55 - 0.3 * B.wag : 0.14, 0.28 * B.wag * Math.sin(T * 5 - i * 0.7), 0));
      for (const s of this.spikes) {
        const g = 1 + B.spike + 0.05 * Math.sin(T * 3 + s.z * 9);
        s.m.scale.y = s.h * 0.5 * g; s.m.position.y = s.y + s.h * 0.2 * (g - 1);
      }

      // Paws: planted, or tucked under the body in the air, or sprawled at the end.
      if (P.air) {
        this.walker.place(B.x, B.z, B.yaw);
        this.walker.feet.forEach((f, i) => { f.p.y += Math.max(0, B.y - HEIGHT) * 0.9 + 0.05; f.p.z += i < 2 ? 0.14 : -0.12; });
      } else this.walker.update(dt, B.x, B.z, B.yaw);
      this.body.updateMatrix();
      this.legs.forEach((l, i) => {
        const foot = this.walker.feet[i].p, s = i % 2 ? 1 : -1;
        l.a.copy(l.hip).applyMatrix4(this.body.matrix);
        l.c.copy(foot);
        l.c.x += s * 0.16 * P.splay; l.c.z += (l.front ? 0.14 : 0.08) * P.splay;
        l.paw.position.copy(l.c);
        l.paw.rotation.y = B.yaw;
        if (l.front) {
          l.c.y += 0.045;
          M.knee(l.k, l.a, l.c, 0.21, 0.23, BACK);
          M.placeBone(l.seg[0], l.a, l.k, 0.062); M.placeBone(l.seg[1], l.k, l.c, 0.045);
        } else {
          const heel = this.tmp.copy(l.c); heel.y += 0.045;
          l.c.y += 0.16 - 0.08 * P.splay; l.c.z -= 0.085;
          M.knee(l.k, l.a, l.c, 0.2, 0.19, AHEAD);
          M.placeBone(l.seg[0], l.a, l.k, 0.075); M.placeBone(l.seg[1], l.k, l.c, 0.05); M.placeBone(l.seg[2], l.c, heel, 0.036);
        }
      });

      // Fire: cracks, throat, mane.
      const pulse = 0.85 + 0.15 * Math.sin(T * 2.7);
      const u = this.rockMat.userData.u;
      u.uVein.value.copy(this.veinBase).multiplyScalar(P.vein * pulse);
      u.uFlash.value.setRGB(P.flash, 0.6 * P.flash, 0.35 * P.flash);
      this.hotMat.color.copy(this.hotBase).multiplyScalar(K.clamp(P.vein, 0.03, 2) * pulse);
      this.spikeMat.emissiveIntensity = 0.7 * P.vein * pulse;
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(Math.max(0.02, P.eye));
      this.eyeGlow.material.opacity = 0.35 * P.eye;
      this.backGlow.material.opacity = K.clamp(0.28 * P.vein * pulse, 0, 1);
      if (this.body.visible && dt > 0) {
        this.owed = (this.owed || 0) + dt * 34 * P.fire;
        while (this.owed >= 1) {
          this.owed--;
          const s = this.spikes[Math.floor(Math.random() * this.spikes.length)];
          const p = this.tmp.set((Math.random() - 0.5) * 0.12, s.y + s.h * 0.45, s.z).applyMatrix4(this.body.matrix);
          this.flames.emit(p, V((Math.random() - 0.5) * 0.15, 0.25 + Math.random() * 0.3, -0.1), 0.35 + Math.random() * 0.4, 4 + Math.random() * 4);
        }
      }
      const here = this.body.visible ? K.clamp(1 + P.emerge, 0, 1) : 0;
      this.shadow.position.set(B.x * this.size, 0.008, B.z * this.size);
      this.shadow.material.opacity = 0.75 * here * (P.air ? 0.6 : 1);
      this.puddle.position.set(B.x * this.size, 0.012, B.z * this.size);
      this.puddle.material.opacity = K.clamp(0.16 * P.vein - 0.45 * P.emerge, 0, 0.8) * (this.body.visible ? 1 : 0);
    }

    tapCenter() { return this.group.localToWorld(this.at(this.B.x, this.B.y + 0.08, this.B.z + 0.1)); }
  }
  MagmaHound.DURATIONS = { appear: 1.8, attack: 2.15, block: 1.1, hit: 0.75, death: 2.5 };
  MagmaHound.prototype.tapRadius = 0.46;

  M.register({
    id: 'hound', name: 'Magma Hound', biome: 'ember', group: [1, 2], cls: MagmaHound,
    eyes: { color: '#ff9a2a', r: 0.04, gap: 0.15, low: 0.6, high: 0.85 },
  });
})(typeof window !== 'undefined' ? window : globalThis);
