/* Rogue Dice Caves — Spore Puff (GDD 8.1, 14.3 monster 4).
 * A round puffball that floats above the floor, dotted with glowing spots,
 * with a frill underneath and thin tendrils hanging down. A cloud of glowing
 * spores always circles it, and it breathes them out through a vent on top.
 * Main challenge: floating and the spore cloud. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;

  const R = 0.17;          // body radius
  const HOVER = 0.42;      // body centre above the floor
  const Z = new THREE.Vector3(0, 0, 1);

  class SporePuff extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const home = opts.biome && opts.biome.id === 'mushroom' && opts.theme;
      const cA = new THREE.Color(home ? opts.theme.crystal[0] : '#2ff0c0');
      const cS = new THREE.Color(home ? opts.theme.crystal[2] : '#d8ff7a');
      const cAcc = new THREE.Color(home ? opts.theme.accent : '#ffc24a');
      this.size = 0.95 + 0.12 * K.hash(this.phase * 2.9);

      this.rig = new THREE.Group();
      this.rig.scale.setScalar(this.size);
      this.group.add(this.rig);
      this.float = new THREE.Group();
      this.rig.add(this.float);
      this.bodyG = new THREE.Group();
      this.float.add(this.bodyG);

      const skin = new THREE.Color('#d9ecc8').lerp(cA, 0.22);
      this.skin = M.rimMaterial(this, { color: skin, roughness: 0.75, rim: cA.clone().multiplyScalar(0.5), rimPow: 2.0, key: 'puff' });
      const sph = this.own(new THREE.SphereGeometry(1, 24, 18));
      const body = new THREE.Mesh(sph, this.skin);
      body.scale.set(R, R * 0.94, R);
      this.bodyG.add(body);

      // Glowing spots on the skin, kept away from the face.
      this.spotMats = [cA, cAcc].map(c => this.own(new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.6) })));
      const n = new THREE.Vector3();
      for (let i = 0, made = 0; i < 40 && made < 13; i++) {
        const y = 1 - (i + 0.5) / 40 * 1.5, rr = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + this.phase;
        n.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
        if (n.z > 0.35 && n.y < 0.55 && n.y > -0.5) continue;
        if (n.y < -0.55) continue;
        const s = new THREE.Mesh(sph, this.spotMats[made % 3 === 2 ? 1 : 0]);
        const r = 0.014 + 0.012 * K.hash(i + this.phase);
        s.position.copy(n).multiplyScalar(R * 0.97);
        s.position.y *= 0.94;
        s.quaternion.setFromUnitVectors(Z, n);
        s.scale.set(r, r, r * 0.35);
        this.bodyG.add(s);
        made++;
      }
      // Spore vent on top.
      this.ventMat = this.own(new THREE.MeshBasicMaterial({ color: cS.clone().multiplyScalar(1.8) }));
      const vent = new THREE.Mesh(this.own(new THREE.TorusGeometry(0.03, 0.009, 8, 16)), this.ventMat);
      vent.rotation.x = Math.PI / 2;
      vent.position.y = R * 0.93;
      this.bodyG.add(vent);
      this.ventGlow = M.glowSprite(this, cS, 0.25, 0.5);
      this.ventGlow.position.y = R * 0.98;
      this.bodyG.add(this.ventGlow);

      // Frill under the body.
      const frillMat = M.rimMaterial(this, { color: skin.clone().multiplyScalar(0.75), roughness: 0.8, rim: cA.clone().multiplyScalar(0.4), key: 'puff' });
      for (let i = 0; i < 11; i++) {
        const a = i / 11 * Math.PI * 2;
        const p = new THREE.Mesh(sph, frillMat);
        p.scale.set(0.045, 0.016, 0.03);
        p.position.set(Math.cos(a) * 0.12, -0.115, Math.sin(a) * 0.12);
        p.rotation.set(0, -a, -0.6);
        this.bodyG.add(p);
      }

      // Eyes and a small mouth.
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: cS.clone().lerp(new THREE.Color('#ffffff'), 0.4).multiplyScalar(1.7) }));
      const pupilMat = this.own(new THREE.MeshBasicMaterial({ color: '#0b1410' }));
      this.eyes = [-1, 1].map((s) => {
        const g = new THREE.Group();
        g.position.set(s * 0.058, 0.025, R * 0.93);
        g.rotation.y = s * 0.3;
        const w = new THREE.Mesh(sph, this.eyeMat);
        w.scale.set(0.04, 0.046, 0.02);
        const p = new THREE.Mesh(sph, pupilMat);
        p.scale.set(0.02, 0.024, 0.01);
        p.position.z = 0.016;
        g.add(w, p);
        g.userData.pupil = p;
        this.bodyG.add(g);
        return g;
      });
      this.mouth = new THREE.Mesh(this.own(new THREE.TorusGeometry(0.022, 0.006, 6, 14, Math.PI)), pupilMat);
      this.mouth.position.set(0, -0.035, R * 0.97);
      this.mouth.rotation.z = Math.PI;
      this.bodyG.add(this.mouth);

      // Tendrils: short chains that sway under the body.
      const segGeom = this.own(new THREE.CylinderGeometry(0.004, 0.006, 1, 5));
      segGeom.translate(0, -0.5, 0);
      this.tendrils = [];
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2 + 0.4;
        let parent = this.bodyG;
        const segs = [];
        for (let j = 0; j < 3; j++) {
          const g = new THREE.Group();
          if (j === 0) g.position.set(Math.cos(a) * 0.05, -0.15, Math.sin(a) * 0.05);
          else g.position.y = -0.055;
          const m = new THREE.Mesh(segGeom, frillMat);
          m.scale.set(1, 0.058, 1);
          g.add(m);
          parent.add(g);
          parent = g;
          segs.push(g);
        }
        const tip = new THREE.Mesh(sph, this.spotMats[0]);
        tip.scale.setScalar(0.009);
        tip.position.y = -0.058;
        parent.add(tip);
        this.tendrils.push({ segs, a, ph: K.hash(i * 3.3 + this.phase) * 6 });
      }

      // Spore cloud.
      this.cloud = new M.PointCloud(this, cS, 70, this.rig);
      this.motes = [];
      for (let i = 0; i < 46; i++) {
        this.motes.push({ a: K.hash(i * 1.7 + this.phase) * 6.28, r: 0.55 + 0.6 * K.hash(i * 2.3), h: K.hash(i * 4.1) * 2 - 1,
          sp: (0.5 + K.hash(i * 5.9)) * (i % 2 ? 1 : -1), size: 2.5 + 2.5 * K.hash(i * 7.7), ph: K.hash(i * 9.1) * 20,
          p: new THREE.Vector3(), v: new THREE.Vector3(), free: 0, init: false });
      }
      this.puffs = new M.Sparks(this, cS, 90, { buoy: 0.25, drag: 1.4, flicker: 0.3, parent: this.rig });

      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 0.7 * this.size);
      this.puddle = M.floorDecal(this, 'glow', cA, 1.0 * this.size);
      this.spirit = new M.SpiritBurst(this, cS, 110);
      this.ring = new M.Ring(this, cS);
      this.fx.push(this.puffs, this.spirit, this.ring);

      this.B = { y: HOVER, z: 0, yaw: 0, tilt: 0, roll: 0, sx: 1, sy: 1 };
      this.P = {};
      this.fired = {};
      this.nextPuff = 1 + K.hash(this.phase) * 2;
      this.blinkAt = 2 + K.hash(this.phase * 3) * 3;
      this.cloudAlpha = 1;
      this.play('idle');
      this.update(0);
    }

    once(key, fn) { if (!this.fired[key]) { this.fired[key] = true; fn(); } }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      this.bodyG.visible = true;
      if (name !== 'dead' && name !== 'death') this.cloudAlpha = Math.max(this.cloudAlpha, name === 'appear' ? 0 : 1);
      if (name === 'hit') this.blast(new THREE.Vector3(0, 0.1, -1), 0.6, 0.35);
      if (name === 'block') this.ring.start(new THREE.Vector3(0, this.B.y * this.size, 0.25), 0.9 * this.size, 0.5, false);
    }

    // Throw part of the cloud out along dir; those spores drift back later.
    blast(dir, speed, share) {
      for (const m of this.motes) {
        if (Math.random() > share) continue;
        m.free = 0.9 + Math.random() * 0.7;
        m.v.copy(dir).multiplyScalar(speed * (0.6 + Math.random() * 0.8))
          .add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(speed * 0.8));
      }
    }

    pose(name, t, dt) {
      const B = this.B, P = this.P, T = this.time + this.phase;
      P.flash = 0; P.glow = 1; P.swirl = 1; P.radius = 1; P.squint = 0; P.mouth = 0;
      let y = HOVER + 0.035 * Math.sin(T * 1.6), z = 0, scale = 1 + 0.045 * Math.sin(T * 2.2);
      let sx = 1, sy = 1, tilt = 0.06 * Math.sin(T * 0.9), roll = 0.05 * Math.sin(T * 0.7 + 1), ease = 8;
      let yawT = 0.25 * Math.sin(T * 0.33);

      if (name === 'idle' && this.time > this.nextPuff) {
        // Now and then it breathes a little puff of spores out of its vent.
        this.nextPuff = this.time + 2.4 + K.hash(this.time) * 2.5;
        this.puffTime = this.time;
        for (let i = 0; i < 9; i++) {
          this.puffs.emit(new THREE.Vector3(0, B.y + R * 0.95, B.z),
            new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.35 + Math.random() * 0.3, (Math.random() - 0.5) * 0.25), 1.6, 3.5);
        }
      }
      if (this.puffTime !== undefined) {
        const pt = this.time - this.puffTime;
        if (pt < 0.5) { const k = Math.sin(pt / 0.5 * Math.PI); sy -= 0.1 * k; sx += 0.06 * k; }
      }

      if (name === 'appear') {
        // A tiny bud swells on the floor, then pops up and floats.
        const g = K.easeOutBack(K.seg(t, 0.05, 0.7));
        scale = Math.max(0.05, g);
        y = K.lerp(0.06, HOVER, K.easeOut(K.seg(t, 0.3, 1.1))) + 0.03 * K.jiggle(t - 1.0, 12, 5);
        ease = 0;
        sx = 1 + 0.15 * K.jiggle(t - 0.6, 18, 6); sy = 2 - sx;
        this.cloudAlpha = K.seg(t, 0.55, 1.2);
        if (t > 0.6) this.once('pop', () => {
          this.ring.start(new THREE.Vector3(0, 0.03, 0), 1.0 * this.size, 0.5, true);
          this.puffs.burst(new THREE.Vector3(0, 0.25, 0), 22, 0.6, null, 1.4, 4);
        });
      } else if (name === 'attack') {
        // Swells up, darts forward and blows a cone of spores, then drifts back.
        if (t < 0.45) {
          const k = K.smooth(K.seg(t, 0, 0.45));
          scale = 1 + 0.38 * k; y = HOVER + 0.06 * k; z = -0.06 * k; P.squint = k; tilt = -0.15 * k;
          P.swirl = 1 + 2 * k; P.radius = 1 - 0.3 * k; P.glow = 1 + 0.8 * k;
        } else if (t < 0.7) {
          const k = K.easeOut(K.seg(t, 0.45, 0.62));
          scale = K.lerp(1.38, 0.86, k); y = HOVER + 0.06 - 0.04 * k; z = K.lerp(-0.06, 0.42, k); tilt = K.lerp(-0.15, 0.35, k);
          P.mouth = 1; P.glow = 1.8;
          if (t > 0.5) this.once('blow', () => {
            const at = new THREE.Vector3(0, (HOVER + 0.02) * this.size, 0.65 * this.size);
            for (let i = 0; i < 46; i++) {
              const v = new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.4) * 0.6, 1.6 + Math.random() * 1.6);
              this.puffs.emit(new THREE.Vector3(0, B.y, B.z + R), v, 1.2 + Math.random() * 0.6, 3 + Math.random() * 3);
            }
            this.blast(new THREE.Vector3(0, 0, 1), 1.8, 0.6);
            this.ring.start(at, 0.75 * this.size, 0.4, false);

          });
        } else {
          const k = K.smooth(K.seg(t, 0.7, 1.3));
          scale = K.lerp(0.86, 1, k); z = K.lerp(0.42, 0, k); tilt = K.lerp(0.35, 0, k); y = HOVER + 0.02 * (1 - k);
        }
        B.z = z; B.y = y; B.tilt = tilt; ease = 0;
      } else if (name === 'block') {
        // Tucks in, the skin dims, and the spores close into a fast spinning shell.
        const k = K.smooth(K.seg(t, 0, 0.15)) * (1 - K.smooth(K.seg(t, 0.75, 1.0)));
        scale = 1 - 0.18 * k; y = HOVER - 0.05 * k; z = -0.05 * k; P.squint = k;
        P.swirl = 1 + 5 * k; P.radius = 1 - 0.55 * k; P.glow = 1 - 0.4 * k;
        roll += 0.03 * Math.sin(t * 50) * k;
        ease = 16;
      } else if (name === 'hit') {
        const j = K.jiggle(t, 22, 6);
        sx = 1 + 0.3 * j; sy = 1 - 0.3 * j;
        z = -0.12 * Math.exp(-6 * t); tilt = -0.4 * K.jiggle(t, 12, 5); roll = 0.3 * K.jiggle(t, 15, 6);
        P.flash = Math.exp(-9 * t); P.squint = Math.exp(-4 * t);
        ease = 25;
      } else if (name === 'death') {
        // Swells in jerks, then pops in a burst of spores; the empty skin drops.
        const k = K.seg(t, 0, 0.6);
        P.flash = 0.6 * k * (0.5 + 0.5 * Math.sin(t * 40));
        scale = 1 + 0.5 * k + 0.08 * Math.sin(t * 35) * k;
        P.squint = 1; P.swirl = 1 + 4 * k; P.radius = 1 - 0.4 * k;
        if (t > 0.6) {
          this.once('pop', () => {
            this.bodyG.visible = false;
            this.blast(new THREE.Vector3(0, 0.2, 0), 2.2, 1);
            this.puffs.burst(new THREE.Vector3(0, B.y, B.z), 60, 1.3, null, 1.6, 5);
            this.ring.start(new THREE.Vector3(0, B.y * this.size, 0), 1.3 * this.size, 0.5, false);
            this.spirit.start(new THREE.Vector3(0, (B.y - 0.1) * this.size, B.z * this.size), 0.3 * this.size);
          });
          this.cloudAlpha = 1 - K.seg(t, 0.8, 1.7);
        }
        ease = 20;
      }

      // Ease toward this frame's targets.
      const e = ease ? 1 - Math.exp(-dt * ease) : 1;
      if (ease) { B.y += (y - B.y) * e; B.z += (z - B.z) * e; B.tilt += (tilt - B.tilt) * e; }
      B.roll += (roll - B.roll) * e;
      B.sx += (sx * scale - B.sx) * (ease ? e : 1);
      B.sy += (sy * scale - B.sy) * (ease ? e : 1);
      B.yaw += (yawT - B.yaw) * (1 - Math.exp(-dt * 2));
      this.apply(T, dt);
    }

    apply(T, dt) {
      const B = this.B, P = this.P;
      this.float.position.set(0, B.y, B.z);
      this.float.rotation.set(B.tilt, B.yaw, B.roll);
      this.bodyG.scale.set(B.sx, B.sy, B.sx);

      // Blink now and then; squint when straining or hurt.
      let open = 1;
      if (this.time > this.blinkAt) { const bt = this.time - this.blinkAt; open = bt < 0.16 ? Math.abs(Math.cos(bt / 0.16 * Math.PI)) : 1; if (bt > 0.16) this.blinkAt = this.time + 2.5 + Math.random() * 3; }
      open = Math.min(open, 1 - 0.75 * P.squint);
      for (const e of this.eyes) {
        e.scale.y = Math.max(0.1, open);
        e.userData.pupil.position.x = 0.006 * Math.sin(T * 0.5);
      }
      this.mouth.scale.set(1 + 0.4 * P.mouth, 1 + 1.6 * P.mouth, 1);

      // Tendrils trail behind the body's movement.
      for (const td of this.tendrils) {
        td.segs.forEach((g, j) => {
          g.rotation.x = 0.25 * Math.sin(T * 2.1 + td.ph + j * 0.9) - B.tilt * 0.5 * (j + 1) * 0.5;
          g.rotation.z = 0.25 * Math.cos(T * 1.7 + td.ph + j * 0.7) + Math.cos(td.a) * 0.25 * (j === 0 ? 1 : 0);
        });
      }

      this.skin.userData.u.uFlash.value.setRGB(1.0 * P.flash, 0.9 * P.flash, 0.6 * P.flash);
      const g = P.glow * (0.85 + 0.15 * Math.sin(T * 2.2));
      for (const m of this.spotMats) {
        if (!m.userData.base) m.userData.base = m.color.clone();
        m.color.copy(m.userData.base).multiplyScalar(Math.max(0.2, g));
      }
      this.ventGlow.material.opacity = 0.5 * g;

      this.updateCloud(dt, T);

      const air = K.clamp((B.y - 0.1) / 0.6, 0, 1);
      this.shadow.position.set(0, 0.008, B.z * this.size);
      this.shadow.scale.setScalar(B.sx * (1 - 0.3 * air));
      this.shadow.material.opacity = this.bodyG.visible ? 0.55 * (1 - 0.4 * air) : 0;
      this.puddle.position.set(0, 0.012, B.z * this.size);
      this.puddle.material.opacity = 0.18 * this.cloudAlpha * K.clamp(P.glow, 0, 2);
    }

    // The spore cloud: spores circle the body; thrown spores drift back.
    updateCloud(dt, T) {
      const B = this.B, P = this.P, c = this.cloud;
      const rad = 0.3 * P.radius * Math.max(0.6, B.sx);
      c.begin();
      for (const m of this.motes) {
        m.a += dt * m.sp * 0.9 * P.swirl;
        const tx = Math.cos(m.a) * rad * m.r, tz = B.z + Math.sin(m.a) * rad * m.r;
        const ty = B.y + m.h * 0.22 * P.radius + 0.03 * Math.sin(T * 1.3 + m.ph);
        if (!m.init) { m.p.set(tx, ty, tz); m.init = true; }
        if (m.free > 0) {
          m.free -= dt;
          m.v.multiplyScalar(Math.exp(-2.2 * dt));
          m.v.y += 0.12 * dt;
          m.p.addScaledVector(m.v, dt);
        } else {
          const k = 1 - Math.exp(-dt * (2 + 4 * (P.swirl - 1) / 5));
          m.p.x += (tx - m.p.x) * k; m.p.y += (ty - m.p.y) * k; m.p.z += (tz - m.p.z) * k;
        }
        const tw = 0.65 + 0.35 * Math.sin(T * 3 + m.ph);
        c.add(m.p.x, m.p.y, m.p.z, m.size, 0.75 * tw * this.cloudAlpha);
      }
      c.end();
    }

    tapCenter() {
      return this.group.localToWorld(new THREE.Vector3(0, this.B.y * this.size, this.B.z * this.size));
    }
  }
  SporePuff.DURATIONS = { appear: 1.4, attack: 1.3, block: 1.0, hit: 0.7, death: 1.9 };
  SporePuff.prototype.tapRadius = 0.32;

  M.register({
    id: 'puff', name: 'Spore Puff', biome: 'mushroom', group: [1, 3], cls: SporePuff,
    eyes: { color: '#e8ff9a', r: 0.034, gap: 0.1, low: 0.3, high: 0.6, round: true },
  });
})(typeof window !== 'undefined' ? window : globalThis);
