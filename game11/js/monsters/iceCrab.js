/* Rogue Dice Caves — Ice Crab (GDD 8.1, 14.3 monster 9).
 * A broad crab in a dark blue shell grown over with ice spikes, with eyes on
 * stalks and two claws: a big one to strike and a small one to guard.
 * Main challenge: shell, claws and side movement. It shuffles sideways on six
 * planted legs and keeps the small claw up even while it attacks. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const SIDES = [-1, 1];
  const HEIGHT = 0.29;

  class IceCrab extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const home = opts.biome && opts.biome.id === 'frozen' && opts.theme;
      const cI = new THREE.Color(home ? opts.theme.crystal[0] : '#bfe8ff');
      const cAcc = new THREE.Color(home ? opts.theme.accent : '#ffb8e6');
      const white = new THREE.Color('#ffffff');
      this.size = 1.12 + 0.08 * K.hash(this.phase * 2.7);
      this.mirror = opts.index === 1 ? -1 : 1;   // which side the big claw is on

      this.rig = new THREE.Group();
      this.rig.scale.setScalar(this.size);
      this.group.add(this.rig);
      this.body = new THREE.Group();
      this.rig.add(this.body);

      this.veinBase = cI.clone().multiplyScalar(0.75);
      this.shellMat = M.rimMaterial(this, { color: new THREE.Color('#1c3a6e'), roughness: 0.35, flat: true, rim: new THREE.Color('#5fa8ec').multiplyScalar(0.55),
        veins: { color: this.veinBase, freq: 2.1, width: 0.028 }, key: 'crab' });
      this.limbMat = M.rimMaterial(this, { color: new THREE.Color('#2f5c9e'), roughness: 0.4, flat: true, rim: new THREE.Color('#8fd0ff').multiplyScalar(0.5), key: 'crab' });
      this.bellyMat = M.rimMaterial(this, { color: new THREE.Color('#7fa8d8'), roughness: 0.6, flat: true, rim: cI.clone().multiplyScalar(0.3), key: 'crab' });
      this.iceMat = this.own(new THREE.MeshStandardMaterial({ color: cI, emissive: cI, emissiveIntensity: 0.4, roughness: 0.12, flatShading: true }));
      const lumps = [0, 1, 2].map(i => M.lump(this, this.phase + i * 7.3, 0.15));
      const sph = this.own(new THREE.SphereGeometry(1, 16, 12));
      const dome = this.own(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2));
      const cone = this.own(new THREE.ConeGeometry(1, 1, 5));
      const oct = this.own(new THREE.OctahedronGeometry(1, 0));
      let ln = 0;
      const part = (parent, mat, x, y, z, sx, sy, sz) => {
        const m = new THREE.Mesh(lumps[ln++ % 3], mat);
        m.position.set(x, y, z); m.scale.set(sx, sy, sz);
        parent.add(m);
        return m;
      };
      const put = (parent, geom, mat, x, y, z, sx, sy, sz) => {
        const m = new THREE.Mesh(geom, mat);
        m.position.set(x, y, z); m.scale.set(sx, sy, sz);
        parent.add(m);
        return m;
      };

      // Shell: a wide dome with a scalloped front, and a paler belly.
      this.shell = part(this.body, this.shellMat, 0, 0.05, -0.02, 0.31, 0.17, 0.25);
      part(this.body, this.bellyMat, 0, -0.035, 0.01, 0.25, 0.085, 0.21);
      for (let i = -2; i <= 2; i++) part(this.body, this.shellMat, i * 0.1, 0.03 - 0.008 * i * i, 0.2 - 0.018 * i * i, 0.065, 0.045, 0.05);
      this.spikes = [];
      const SP = [[0, 0.2, -0.05, 0.3], [-0.12, 0.18, -0.02, 0.23], [0.12, 0.18, -0.03, 0.25], [-0.06, 0.18, -0.16, 0.25], [0.07, 0.18, -0.17, 0.22], [-0.22, 0.12, -0.08, 0.18], [0.22, 0.12, -0.07, 0.19], [-0.05, 0.19, 0.08, 0.15], [0.07, 0.18, 0.09, 0.13]];
      for (const [x, y, z, h] of SP) {
        const m = put(this.body, oct, this.iceMat, x, y, z, h * 0.17, h * 0.5, h * 0.17);
        const lean = V(x * 2.2, 1, z * 1.6).normalize();
        m.quaternion.setFromUnitVectors(V(0, 1, 0), lean);
        this.spikes.push({ m, h, p: V(x, y, z), d: lean });
      }

      // Face: two eyes on stalks, small busy mouthparts.
      const dark = this.own(new THREE.MeshBasicMaterial({ color: '#04122c' }));
      this.eyeBase = cI.clone().lerp(white, 0.55).multiplyScalar(1.8);
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() }));
      this.stalks = SIDES.map((s) => {
        const g = new THREE.Group();
        g.position.set(s * 0.075, 0.07, 0.2);
        const st = put(g, sph, this.limbMat, 0, 0.055, 0, 0.018, 0.065, 0.018);
        st.renderOrder = 0;
        const eye = new THREE.Group();
        eye.position.y = 0.13;
        put(eye, sph, this.eyeMat, 0, 0, 0, 0.045, 0.047, 0.042);
        put(eye, sph, dark, 0, 0, 0.034, 0.018, 0.026, 0.013);
        const lid = put(eye, dome, this.limbMat, 0, 0, 0, 0.052, 0.054, 0.052);   // tips back when open, forward when shut
        g.add(eye);
        this.body.add(g);
        return { g, eye, lid };
      });
      this.mouth = SIDES.map(s => put(this.body, cone, this.bellyMat, s * 0.03, -0.03, 0.225, 0.015, 0.06, 0.015));
      for (const m of this.mouth) m.rotation.x = Math.PI;

      // Claws: arm of two bones, then a pincer. claws[1] is the big one.
      this.claws = [0, 1].map((i) => {
        const big = i === 1, s = (big ? 1 : -1) * this.mirror, k = big ? 1.65 : 0.95;
        const upper = part(this.rig, this.limbMat, 0, 0, 0, 1, 1, 1), lower = part(this.rig, this.limbMat, 0, 0, 0, 1, 1, 1);
        const g = new THREE.Group();
        g.rotation.order = 'YXZ';
        g.scale.setScalar(k);
        part(g, this.shellMat, 0, 0, 0.065, 0.07, 0.06, 0.092);
        const lowF = part(g, this.limbMat, 0, -0.03, 0.175, 0.03, 0.026, 0.085); lowF.rotation.x = -0.12;
        const jaw = new THREE.Group();
        jaw.position.set(0, 0.025, 0.105);
        part(jaw, this.shellMat, 0, 0.005, 0.07, 0.036, 0.032, 0.095);
        for (let j = 0; j < 3; j++) { const th = put(jaw, cone, this.iceMat, 0, -0.026, 0.05 + j * 0.036, 0.01, 0.026, 0.01); th.rotation.x = Math.PI; }
        g.add(jaw);
        put(g, oct, this.iceMat, 0, 0.066, 0.045, 0.018, 0.055, 0.018);
        put(g, oct, this.iceMat, s * 0.045, 0.05, 0.02, 0.014, 0.04, 0.014);
        this.rig.add(g);
        return { s, k, upper, lower, g, jaw, hip: V(s * 0.21, 0.0, 0.16), a: V(0, 0, 0), e: V(0, 0, 0), w: V(0, 0, 0), pole: V(s, 0.4, -0.2) };
      });

      // Six walking legs.
      const homes = [];
      this.legs = [];
      for (const s of SIDES) for (let i = 0; i < 3; i++) {
        // Hind legs stand wider, so all three show past the claws from the front.
        homes.push({ x: s * (0.52 - 0.065 * i), z: (i - 1) * 0.2 - 0.05, pair: (i + (s > 0 ? 1 : 0)) % 2 });
        this.legs.push({ s, i, up: part(this.rig, this.limbMat, 0, 0, 0, 1, 1, 1), lo: part(this.rig, this.limbMat, 0, 0, 0, 1, 1, 1),
          hip: V(s * 0.2, -0.02, (i - 1) * 0.12 - 0.03), curl: V(s * (0.13 + 0.03 * i), -0.2, (i - 1) * 0.1), a: V(0, 0, 0), k: V(0, 0, 0), f: V(0, 0, 0), pole: V(s * 0.5, 1, (i - 1) * 0.3) });
      }
      this.walker = new M.Walker(this, homes, { reach: 0.075, time: 0.13, lift: 0.06 });

      // Ice wall that springs up when it blocks.
      this.wall = [];
      for (let i = 0; i < 7; i++) {
        const a = (i - 3) / 3 * 0.95, m = new THREE.Mesh(oct, this.iceMat);
        m.visible = false;
        this.rig.add(m);
        this.wall.push({ m, x: Math.sin(a) * 0.55, z: Math.cos(a) * 0.55 + 0.02, h: 0.36 - 0.035 * Math.abs(i - 3) + 0.05 * K.hash(i + this.phase), r: a });
      }

      this.shadow = M.floorDecal(this, 'shadow', 0x061430, 1.15 * this.size);
      this.puddle = M.floorDecal(this, 'glow', cI, 1.2 * this.size);
      this.chips = new M.Droplets(this, cI, 44, true);
      this.snow = new M.Sparks(this, cI.clone().lerp(white, 0.5), 110, { buoy: -0.4, drag: 1.5, flicker: 0.3, parent: this.rig });
      this.spirit = new M.SpiritBurst(this, cAcc.clone().lerp(cI, 0.5), 130);
      this.ring = new M.Ring(this, cI);
      this.fx.push(this.chips, this.snow, this.spirit, this.ring);

      this.B = { x: 0, z: 0, y: HEIGHT, pitch: 0, roll: 0, yaw: 0, stalk: 1, limp: 0, wall: 0, spike: 0 };
      // Claw poses: wrist position (x is outward), pitch, turn, opening.
      for (const i of [0, 1]) Object.assign(this.B, { ['cx' + i]: 0.33, ['cy' + i]: 0.0, ['cz' + i]: 0.3, ['cp' + i]: -0.6, ['ct' + i]: 0.2, ['co' + i]: 0.3 });
      this.P = {}; this.fired = {}; this.tmp = V(0, 0, 0);
      this.blinkAt = 2 + 3 * K.hash(this.phase);
      this.play('idle');
      this.update(0);
      this.walker.place(0, 0, 0);
    }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      this.showParts(true);
      if (name === 'appear') { this.walker.place(0, 0, 0); this.B.limp = 0; this.B.roll = 0; }
      if (name === 'hit') this.chips.burst(this.at(0, 0.45, 0.2), 9, 1.4, V(0, 0, 0.3));
      if (name === 'block') this.once('b', () => { this.ring.start(this.at(0, 0.03, 0.2), 1.7 * this.size, 0.5, true); this.chips.burst(this.at(0, 0.05, 0.55), 10, 1.1); });
    }

    showParts(on) {
      this.body.visible = on;
      for (const l of this.legs) l.up.visible = l.lo.visible = on;
      for (const c of this.claws) c.upper.visible = c.lower.visible = c.g.visible = on;
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, P = this.P, B = this.B, big = this.mirror;
      P.flash = 0; P.vein = 1; P.eye = 1; P.emerge = 0; P.squint = 0;
      // At rest: shuffles from side to side, claws opening and closing.
      const click = (o) => 0.22 + 0.35 * Math.max(0, Math.sin(T * 1.1 + o)) * (0.5 + 0.5 * Math.sin(T * 9 + o));
      const b = { x: 0.13 * Math.sin(T * 0.75) * K.smooth(0.5 + 0.5 * Math.sin(T * 0.31)), z: 0.02 * Math.sin(T * 0.5), y: HEIGHT + 0.01 * Math.sin(T * 1.9), pitch: 0.02 * Math.sin(T * 0.8), roll: 0.03 * Math.sin(T * 1.5), yaw: 0.07 * Math.sin(T * 0.4),
        stalk: 1, limp: 0, wall: 0, spike: 0,
        cx0: 0.33, cy0: 0.03 + 0.015 * Math.sin(T * 1.6), cz0: 0.27, cp0: -0.75, ct0: 0.25, co0: click(2),
        cx1: 0.35, cy1: 0.0 + 0.015 * Math.sin(T * 1.4 + 1), cz1: 0.27, cp1: -0.65, ct1: 0.3, co1: click(0) };
      let ease = 8;
      const guard = (w) => { b.cx0 = K.lerp(b.cx0, 0.06, w); b.cy0 = K.lerp(b.cy0, 0.09, w); b.cz0 = K.lerp(b.cz0, 0.42, w); b.cp0 = K.lerp(b.cp0, -1.35, w); b.ct0 = K.lerp(b.ct0, -0.5, w); b.co0 *= 1 - w; };

      if (name === 'appear') {
        // The snow trembles, then it breaks through and snaps its claws.
        const k = K.easeOutBack(K.seg(t, 0.45, 0.85)), up = K.smooth(K.seg(t, 0.75, 0.95)) * (1 - K.smooth(K.seg(t, 1.35, 1.6)));
        P.emerge = -0.62 * (1 - k) + (t < 0.45 ? 0.012 * Math.sin(t * 55) + 0.12 * K.seg(t, 0, 0.45) : 0);
        b.x = 0; b.pitch = -0.2 * up;
        for (const i of [0, 1]) { b['cy' + i] = 0.02 + 0.3 * up; b['cp' + i] = -0.7 - 0.7 * up; b['co' + i] = up > 0.1 ? 0.45 + 0.45 * Math.sin(t * 30) : 0.2; }
        b.stalk = K.seg(t, 0.7, 1.0); P.eye = K.seg(t, 0.7, 0.9);
        ease = 24;
        if (t < 0.45) this.once('q' + Math.floor(t / 0.09), () => this.snow.burst(V((Math.random() - 0.5) * 0.4, 0.05, (Math.random() - 0.5) * 0.4), 7, 0.5, null, 0.7, 3.5));
        if (t > 0.5) this.once('out', () => { this.chips.burst(this.at(0, 0.1, 0), 22, 1.8); this.snow.burst(V(0, 0.15, 0), 45, 1.4, null, 1.1, 5); this.ring.start(this.at(0, 0.03, 0), 1.7 * this.size, 0.5, true); });
      } else if (name === 'attack') {
        // Scuttles out to the side behind its small claw, then punches with the big one.
        const go = K.smooth(K.seg(t, 0.05, 0.6)), hit = K.easeIn(K.seg(t, 0.72, 0.86)), back = K.smooth(K.seg(t, 1.2, 1.9));
        const s = -big;
        b.x = s * 0.3 * Math.sin(Math.PI * Math.min(1, go)) * (1 - back) + s * 0.05 * go * (1 - back); b.z = (0.45 * go + 0.22 * hit) * (1 - back); b.roll = 0; b.yaw = -s * 0.35 * go * (1 - hit) * (1 - back);
        guard(go * (1 - back));
        const wind = K.smooth(K.seg(t, 0.35, 0.68)) * (1 - hit), out = hit * (1 - K.smooth(K.seg(t, 1.0, 1.35)));
        b.cx1 = 0.35 + 0.1 * wind - 0.3 * out; b.cy1 = 0.24 * wind + 0.06 * out; b.cz1 = 0.27 - 0.2 * wind + 0.42 * out; b.cp1 = -0.65 - 0.75 * wind + 0.65 * out; b.ct1 = 0.3 - 0.35 * out; b.co1 = 0.9 * wind * 1.0 + (hit < 1 ? 0.6 * hit : 0);
        b.pitch = -0.1 * wind + 0.16 * out; P.vein = 1 + 1.4 * wind + out; b.spike = 0.3 * wind;
        ease = t > 0.7 && t < 1.0 ? 45 : 18;
        if (t > 0.87) this.once('punch', () => {
          const at = this.at(big * 0.05, 0.36, 1.5);
          this.ring.start(at, 1.1 * this.size, 0.4, false);
          this.chips.burst(at, 18, 1.9, V(0, 0, 0.4));
          this.snow.burst(V(big * 0.05, 0.36, 1.5), 30, 1.8, null, 0.7, 5);
        });
      } else if (name === 'block') {
        // Drops to the floor, claws shut in front; a wall of ice springs up.
        const k = K.smooth(K.seg(t, 0, 0.14)) * (1 - K.smooth(K.seg(t, 0.85, 1.1)));
        guard(k);
        b.x *= 1 - k; b.y = HEIGHT - 0.11 * k; b.stalk = 1 - 0.85 * k; b.wall = k; b.spike = 0.5 * k;
        b.cx1 = K.lerp(b.cx1, 0.08, k); b.cy1 = 0.06 * k; b.cz1 = K.lerp(b.cz1, 0.4, k); b.cp1 = K.lerp(b.cp1, -1.2, k); b.ct1 = K.lerp(b.ct1, -0.4, k); b.co1 *= 1 - k;
        P.vein = 1 + 1.8 * k; P.squint = k;
        ease = 24;
      } else if (name === 'hit') {
        const d = Math.exp(-5.5 * t);
        b.z = -0.16 * d; b.pitch = -0.3 * d; b.roll = 0.28 * K.jiggle(t, 18, 5.5); b.y = HEIGHT - 0.06 * d; b.stalk = 1 - 0.6 * d;
        for (const i of [0, 1]) { b['cy' + i] = 0.12 * d; b['co' + i] = 0.9 * d; b['cx' + i] = 0.35 + 0.06 * d; }
        P.flash = Math.exp(-9 * t); P.squint = d; P.vein = 1 + d;
        ease = 28;
      } else if (name === 'death') {
        // Flips on its back, legs curl and twitch, then the ice cracks apart.
        const k = K.smooth(K.seg(t, 0.12, 0.6));
        b.x = 0; b.roll = big * Math.PI * k; b.y = HEIGHT + 0.42 * Math.sin(Math.PI * K.seg(t, 0.12, 0.6)) - 0.02 * k; b.limp = K.smooth(K.seg(t, 0.2, 0.75)); b.stalk = 1 - 0.5 * k; b.pitch = 0.05 * Math.sin(t * 26) * K.seg(t, 0.6, 0.7) * (1 - K.seg(t, 1.0, 1.3));
        for (const i of [0, 1]) { b['cx' + i] = 0.3; b['cy' + i] = 0.1; b['cz' + i] = 0.2; b['co' + i] = 0.7; b['cp' + i] = -0.2; }
        P.flash = Math.exp(-8 * t); P.eye = 1 - K.seg(t, 0.7, 1.2); P.squint = 0.6; P.vein = 1 + 3.5 * K.seg(t, 0.9, 1.45);
        ease = 26;
        if (t > 0.62) this.once('land', () => { this.snow.burst(V(0, 0.06, 0), 26, 1.0, null, 0.9, 4); this.ring.start(this.at(0, 0.03, 0), 1.1 * this.size, 0.4, true); });
        if (t > 1.5) this.once('shatter', () => {
          this.showParts(false);
          this.chips.burst(this.at(-0.12, 0.2, 0), 20, 1.8); this.chips.burst(this.at(0.12, 0.2, 0), 20, 1.8);
          this.snow.burst(V(0, 0.2, 0), 50, 1.4, null, 1.2, 5);
          this.spirit.start(this.at(0, 0.05, 0), 0.4 * this.size);
        });
      }

      const e = 1 - Math.exp(-dt * ease);
      for (const key in B) B[key] += (b[key] - B[key]) * e;
      this.apply(T, dt);
    }

    apply(T, dt) {
      const B = this.B, P = this.P;
      this.rig.position.y = P.emerge * this.size;
      this.body.position.set(B.x, B.y, B.z);
      this.body.rotation.set(B.pitch, B.yaw, B.roll);
      this.body.updateMatrix();
      for (const s of this.spikes) { const g = 1 + B.spike; s.m.scale.y = s.h * 0.5 * g; s.m.position.copy(s.p).addScaledVector(s.d, s.h * 0.25 * (g - 1)); }

      let open = 1;
      const bt = this.time - this.blinkAt;
      if (bt > 0) { open = bt < 0.18 ? Math.abs(Math.cos(bt / 0.18 * Math.PI)) : 1; if (bt > 0.18) this.blinkAt = this.time + 2 + Math.random() * 4; }
      open = Math.min(open, 1 - 0.6 * P.squint);
      this.stalks.forEach((s, i) => {
        // The eyes look around separately.
        s.g.scale.setScalar(0.5 + 0.5 * B.stalk);
        s.g.rotation.set(0.12 * Math.sin(T * 0.9 + i * 2.1) + 0.5 * (1 - B.stalk), 0, -SIDES[i] * 0.22 + 0.12 * Math.sin(T * 0.7 + i * 1.3));
        s.eye.rotation.y = 0.3 * Math.sin(T * 0.6 + i * 0.7);
        s.lid.rotation.x = K.lerp(1.35, -0.65, K.clamp(open, 0, 1));
      });
      this.mouth.forEach((m, i) => { m.rotation.z = SIDES[i] * (0.2 + 0.2 * Math.sin(T * 6 + i)); });

      // Legs: planted, or curled against the belly when it lies on its back.
      this.walker.update(dt, B.x, B.z, B.yaw);
      this.legs.forEach((l, i) => {
        l.a.copy(l.hip).applyMatrix4(this.body.matrix);
        l.f.copy(this.walker.feet[i].p);
        if (B.limp > 0.001) {
          const c = this.tmp.copy(l.curl); c.x += 0.02 * Math.sin(T * 21 + i * 2) * B.limp;
          l.f.lerp(c.applyMatrix4(this.body.matrix), B.limp);
        }
        M.knee(l.k, l.a, l.f, 0.21, 0.3, l.pole);
        M.placeBone(l.up, l.a, l.k, 0.036); M.placeBone(l.lo, l.k, l.f, 0.025, 1.05);
      });

      // Claws.
      this.claws.forEach((c, i) => {
        c.a.copy(c.hip).applyMatrix4(this.body.matrix);
        c.w.set(c.s * B['cx' + i], B['cy' + i], B['cz' + i]).applyMatrix4(this.body.matrix);
        M.knee(c.e, c.a, c.w, 0.17, 0.17, c.pole);
        M.placeBone(c.upper, c.a, c.e, 0.042 * c.k); M.placeBone(c.lower, c.e, c.w, 0.038 * c.k);
        c.g.position.copy(c.w);
        c.g.rotation.set(B['cp' + i] + B.pitch, B.yaw + c.s * B['ct' + i], B.roll);
        c.jaw.rotation.x = -0.75 * Math.max(0, B['co' + i]);
      });

      this.wall.forEach((w, i) => {
        const g = K.clamp(B.wall * 1.25 - 0.04 * Math.abs(i - 3), 0, 1);
        w.m.visible = g > 0.02;
        w.m.position.set(B.x + w.x, w.h * 0.35 * g, B.z + w.z);
        w.m.rotation.set(0.25, w.r, -w.r * 0.35);
        w.m.scale.set(0.075 * g, w.h * 0.62 * g, 0.05 * g);
      });

      const pulse = 0.88 + 0.12 * Math.sin(T * 2.1), u = this.shellMat.userData.u;
      u.uVein.value.copy(this.veinBase).multiplyScalar(P.vein * pulse);
      for (const m of [this.shellMat, this.limbMat, this.bellyMat]) m.userData.u.uFlash.value.setRGB(0.7 * P.flash, 0.85 * P.flash, P.flash);
      this.iceMat.emissiveIntensity = 0.3 + 0.15 * P.vein * pulse;
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(Math.max(0.05, P.eye));
      const here = this.body.visible ? K.clamp(1 + P.emerge * 1.4, 0, 1) : 0;
      this.shadow.position.set(B.x * this.size, 0.008, B.z * this.size);
      this.shadow.material.opacity = 0.7 * here;
      this.puddle.position.set(B.x * this.size, 0.012, B.z * this.size);
      this.puddle.material.opacity = 0.08 * P.vein * here;
    }

    tapCenter() { return this.group.localToWorld(this.at(this.B.x, this.B.y + 0.06, this.B.z + 0.08)); }
  }
  IceCrab.DURATIONS = { appear: 1.8, attack: 2.0, block: 1.2, hit: 0.75, death: 2.4 };
  IceCrab.prototype.tapRadius = 0.48;

  M.register({
    id: 'crab', name: 'Ice Crab', biome: 'frozen', group: [1, 2], cls: IceCrab,
    eyes: { color: '#a8e0ff', r: 0.042, gap: 0.17, low: 0.45, high: 0.6, round: true },
  });
})(typeof window !== 'undefined' ? window : globalThis);
