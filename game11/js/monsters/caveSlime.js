/* Rogue Dice Caves — Cave Slime (GDD 8.1, 14.3 monster 1).
 * A soft, see-through jelly with a glowing heart, two big glossy eyes and a
 * small mouth. The body is a deformed droplet: squash and stretch keep its
 * volume, and a running wobble makes it look soft. Slow and weak in battle,
 * so it reads as friendly but still a little cheeky. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;

  const COLORS = { body: '#3fe6c0', deep: '#0b5a5c', glow: '#86ffdc', eye: '#061614', mouth: '#062a24' };
  const UNIT = 0.38;   // metres per model unit: about 0.76 m wide, 0.62 m tall
  const HB = 1.64;     // model height in units

  // A droplet: flat base, round body, a soft tip on top. Base at y = 0.
  function bodyGeometry() {
    const g = new THREE.SphereGeometry(1, 44, 30);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y < 0) y *= 0.42;
      y += 0.22 * Math.pow(Math.max(y, 0), 5);
      p.setXYZ(i, x, y + 0.42, z * 0.92);
    }
    g.computeVertexNormals();
    return g;
  }

  // Shared look of the jelly: glowing rim, a flash on hits, a hard shine on block.
  function jellyMaterial(opts) {
    const m = new THREE.MeshStandardMaterial({
      color: opts.color, roughness: 0.12, metalness: 0, transparent: true, opacity: opts.opacity,
      depthWrite: false, side: opts.side, envMapIntensity: 1.3,
    });
    const u = {
      uGlowCol: { value: new THREE.Color(opts.glow) }, uGlowK: { value: opts.glowK },
      uFlash: { value: new THREE.Color(0, 0, 0) }, uHarden: { value: 0 }, uFade: { value: 1 },
    };
    m.userData.u = u;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uGlowCol;\nuniform float uGlowK;\nuniform vec3 uFlash;\nuniform float uHarden;\nuniform float uFade;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float rdcRim = pow(max(0.0, 1.0 - abs(dot(normalize(vViewPosition), normal))), 2.0);\n' +
          'totalEmissiveRadiance += uGlowCol * (0.16 + 1.1 * rdcRim) * uGlowK + uFlash\n' +
          '  + vec3(0.55, 0.8, 1.0) * uHarden * (0.04 + 0.8 * rdcRim);')
        .replace('#include <opaque_fragment>', 'diffuseColor.a = mix(diffuseColor.a, 0.9, uHarden * 0.45) * uFade;\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'rdc-slime-' + (opts.side === THREE.BackSide ? 'b' : 'f');
    return m;
  }

  class CaveSlime extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const v = K.hash(this.phase * 1.7);
      this.size = 0.93 + 0.13 * v;
      const body = new THREE.Color(COLORS.body).offsetHSL((v - 0.5) * 0.04, 0, 0);
      const glow = new THREE.Color(COLORS.glow);
      this.glowColor = glow;

      // The rig holds everything that moves with the body and is scaled to metres.
      this.rig = new THREE.Group();
      this.rig.scale.setScalar(UNIT * this.size);
      this.group.add(this.rig);

      this.geom = this.own(bodyGeometry());
      const pos = this.geom.attributes.position;
      this.base = Float32Array.from(pos.array);
      this.ang = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) this.ang[i] = Math.atan2(this.base[i * 3], this.base[i * 3 + 2]);

      this.matBack = this.own(jellyMaterial({ color: COLORS.deep, glow, glowK: 0.35, opacity: 0.6, side: THREE.BackSide }));
      this.matFront = this.own(jellyMaterial({ color: body, glow, glowK: 1.0, opacity: 0.58, side: THREE.FrontSide }));
      if (opts.envMap) { this.matFront.envMap = opts.envMap; this.matBack.envMap = opts.envMap; }
      this.back = new THREE.Mesh(this.geom, this.matBack);
      this.front = new THREE.Mesh(this.geom, this.matFront);
      this.back.renderOrder = 10; this.front.renderOrder = 11;
      this.back.frustumCulled = this.front.frustumCulled = false;

      // Glowing heart and a soft halo inside the jelly.
      this.core = new THREE.Mesh(this.own(new THREE.SphereGeometry(0.26, 18, 12)),
        this.own(new THREE.MeshBasicMaterial({ color: glow.clone().multiplyScalar(1.7), transparent: true })));
      this.core.renderOrder = 9;
      this.halo = M.glowSprite(this, glow, 2.3, 0.4);
      this.halo.renderOrder = 9;

      // A swallowed crystal shard and a few bubbles drifting up inside.
      this.shard = new THREE.Mesh(this.own(new THREE.OctahedronGeometry(0.15, 0)),
        this.own(new THREE.MeshStandardMaterial({ color: '#c9b8ff', emissive: '#8a6cff', emissiveIntensity: 0.9,
          roughness: 0.2, flatShading: true })));
      this.shard.scale.set(0.7, 1.5, 0.7);
      this.shard.renderOrder = 9;
      const bubbleMat = this.own(new THREE.MeshBasicMaterial({ color: '#e8fff8', transparent: true, opacity: 0.55, depthWrite: false }));
      const bubbleGeom = this.own(new THREE.SphereGeometry(1, 10, 8));
      this.bubbles = [];
      for (let i = 0; i < 6; i++) {
        const b = new THREE.Mesh(bubbleGeom, bubbleMat);
        b.renderOrder = 9;
        b.userData = { s: 0.035 + K.hash(i + this.phase) * 0.05, a: K.hash(i * 3.1 + this.phase) * 6.28,
          r: 0.15 + K.hash(i * 5.7) * 0.45, speed: 0.12 + K.hash(i * 9.3) * 0.12, off: K.hash(i * 2.2) };
        this.bubbles.push(b);
        this.rig.add(b);
      }
      this.rig.add(this.back, this.core, this.halo, this.shard, this.front);

      // Eyes: glossy black with two highlights. Mouth: a smile, or an open oval.
      const eyeMat = this.own(new THREE.MeshStandardMaterial({ color: COLORS.eye, roughness: 0.15, metalness: 0 }));
      const hiMat = this.own(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      const sph = this.own(new THREE.SphereGeometry(1, 20, 14));
      this.eyes = [-1, 1].map((sx) => {
        const e = new THREE.Group();
        const ball = new THREE.Mesh(sph, eyeMat);
        ball.scale.set(0.19, 0.25, 0.1);
        const h1 = new THREE.Mesh(sph, hiMat); h1.scale.setScalar(0.055); h1.position.set(-0.06, 0.09, 0.08);
        const h2 = new THREE.Mesh(sph, hiMat); h2.scale.setScalar(0.025); h2.position.set(0.06, -0.07, 0.085);
        e.add(ball, h1, h2);
        e.userData = { sx, ball, hi: [h1, h2] };
        this.rig.add(e);
        return e;
      });
      const mouthMat = this.own(new THREE.MeshBasicMaterial({ color: COLORS.mouth }));
      this.smile = new THREE.Mesh(this.own(new THREE.TorusGeometry(0.11, 0.022, 6, 18, Math.PI)), mouthMat);
      this.smile.rotation.z = Math.PI;
      this.mouthOpen = new THREE.Mesh(this.own(new THREE.CircleGeometry(1, 20)), mouthMat);
      this.rig.add(this.smile, this.mouthOpen);

      // Floor: contact shadow, glow puddle, effects.
      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 1.15 * this.size);
      this.puddle = M.floorDecal(this, 'glow', glow, 1.9 * this.size);
      this.drops = new M.Droplets(this, body, 30);
      this.spirit = new M.SpiritBurst(this, glow, 120);
      this.ring = new M.Ring(this, glow);
      this.fx.push(this.drops, this.spirit, this.ring);

      this.P = {};
      this.fired = {};
      this.play('idle');
      this.update(0);
    }

    onStart(name) {
      this.fired = {};
      // When dead only the body hides, so the last spirit particles can finish.
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      if (name === 'appear') this.ring.start(new THREE.Vector3(0, 0.02, 0), 1.5 * this.size, 0.7, true);
      if (name === 'block') this.ring.start(new THREE.Vector3(0, 0.33, 0.42), 1.5 * this.size, 0.55, false);
      if (name === 'hit') this.drops.burst(new THREE.Vector3(0, 0.4, 0.1), 7, 1.6, new THREE.Vector3(0, 0, -0.6));
    }

    once(key, fn) { if (!this.fired[key]) { this.fired[key] = true; fn(); } }

    // Work out this frame's body parameters, then apply them.
    pose(name, t, dt) {
      const P = this.P;
      const T = this.time + this.phase;
      // Idle layer: breathing, wobble, a blink, a glance, now and then a little hop.
      P.sq = 1 + 0.035 * Math.sin(T * 2.1);
      P.spread = 0; P.wob = 0.035; P.lift = 0; P.fwd = 0;
      P.lx = 0.03 * Math.sin(T * 0.7); P.lz = 0;
      P.eyeOpen = ((T * 0.9) % 3.7) < 0.14 ? 0.08 : 1;
      P.squint = 0; P.shut = 0; P.look = 0.05 * Math.sin(T * 0.45);
      P.mouth = 0; P.harden = 0; P.fade = 1; P.scale = 1; P.flash = 0; P.glowK = 1;
      const hop = (T + 1.3) % 5.3;
      if (name === 'idle' && hop < 0.75) {
        const a = K.seg(hop, 0, 0.18), b = K.seg(hop, 0.18, 0.5), c = K.seg(hop, 0.5, 0.75);
        P.sq += -0.12 * Math.sin(a * Math.PI) + (b > 0 && b < 1 ? 0.12 : 0) - 0.14 * Math.sin(c * Math.PI);
        P.lift = Math.sin(b * Math.PI) * 0.09;
      }

      if (name === 'appear') {
        const g = K.seg(t, 0, 0.3), r = K.seg(t, 0.25, 0.68);
        P.scale = K.lerp(0.25, 1, K.easeOut(g));
        P.fade = K.smooth(g);
        P.sq = K.lerp(0.06, 1, K.easeOutBack(r));
        P.spread = 0.6 * (1 - r);
        if (t > 0.68) P.sq *= 1 - 0.16 * K.jiggle(t - 0.68, 17, 6);
        P.wob = 0.1 * (1 - K.seg(t, 0.6, 1.2)) + 0.035;
        P.eyeOpen = K.seg(t, 0.62, 0.78);
        if (t > 0.66) this.once('pop', () => this.drops.burst(new THREE.Vector3(0, 0.3, 0), 5, 1.1));
      } else if (name === 'attack') {
        const a = K.seg(t, 0, 0.32), b = K.seg(t, 0.32, 0.58), d = K.seg(t, 0.8, 1.2);
        const reach = 1.25;
        P.squint = 0.45 * K.smooth(a) * (1 - d);
        if (t < 0.32) {
          P.sq = 1 - 0.32 * K.smooth(a); P.spread = 0.18 * a; P.lz = -0.1 * a;
        } else if (t < 0.58) {
          P.fwd = reach * K.easeOut(b);
          P.lift = Math.sin(b * Math.PI) * 0.42;
          P.sq = b < 0.25 ? K.lerp(0.68, 1.38, b / 0.25) : K.lerp(1.38, 1.05, (b - 0.25) / 0.75);
          P.lz = 0.16; P.mouth = 1; P.wob = 0.06;
        } else {
          const e = t - 0.58;
          P.fwd = reach * (1 - K.smooth(d));
          P.sq = 1 - 0.45 * Math.exp(-7 * e) * Math.cos(20 * e);
          P.spread = 0.35 * Math.exp(-6 * e);
          P.lift = Math.sin(d * Math.PI) * 0.12;
          P.mouth = Math.max(0, 1 - e * 6);
          P.wob = 0.07;
          this.once('splat', () => {
            const at = new THREE.Vector3(0, 0.15, reach);
            this.drops.burst(at, 10, 1.8, new THREE.Vector3(0, 0, 0.5));
            this.ring.start(new THREE.Vector3(0, 0.02, reach), 1.4 * this.size, 0.45, true);
          });
        }
      } else if (name === 'block') {
        const k = K.smooth(K.seg(t, 0, 0.15)) * (1 - K.smooth(K.seg(t, 0.72, 1.0)));
        P.sq = 1 - 0.3 * k; P.spread = 0.28 * k; P.wob = 0.035 * (1 - k);
        P.harden = k; P.squint = 0.65 * k; P.glowK = 1 - 0.25 * k;
        P.lx += 0.012 * Math.sin(t * 70) * k;
      } else if (name === 'hit') {
        P.sq = 1 - 0.3 * Math.exp(-6 * t) * Math.cos(22 * t);
        P.fwd = -0.22 * Math.sin(Math.min(1, t / 0.22) * Math.PI / 2) * (1 - K.smooth(K.seg(t, 0.3, 0.7)));
        P.lx = 0.12 * K.jiggle(t, 17, 5);
        P.flash = Math.exp(-8 * t);
        P.shut = t < 0.4 ? 1 : 1 - K.seg(t, 0.4, 0.5);
        P.wob = 0.09;
      } else if (name === 'death') {
        const m = K.seg(t, 0.3, 1.0);
        P.flash = Math.exp(-7 * t);
        P.sq = t < 0.3 ? 1 - 0.25 * Math.exp(-6 * t) * Math.cos(22 * t) : K.lerp(1, 0.07, K.easeIn(m));
        P.spread = 0.6 * m; P.wob = 0.09;
        P.shut = 1;
        P.fade = 1 - K.seg(t, 0.95, 1.55);
        P.glowK = 1 + 0.3 * m;
        if (t > 0.9) this.once('spirit', () => this.spirit.start(new THREE.Vector3(0, 0.08, 0), 0.42 * this.size));
        if (t > 0.3) this.once('melt', () => this.drops.burst(new THREE.Vector3(0, 0.25, 0), 6, 1.0));
      }
      this.apply(P);
    }

    // Deform one point of the base shape into this frame's body.
    deform(bx, by, bz, ang, out) {
      const P = this.P, T = this.time + this.phase;
      const h = by / HB;
      // Keeps its volume when squashed, but a melted puddle may not spread across the room.
      const sx = Math.min(1.7, 1 / Math.sqrt(Math.max(0.05, P.sq)));
      const w = P.wob * (Math.sin(by * 5.0 + T * 6.3 + ang * 3) * 0.6 + Math.sin(by * 3.1 - T * 4.1 + ang * 2 + 1.3) * 0.4) * (0.25 + 0.75 * h);
      const spread = 1 + P.spread * Math.pow(1 - h, 3);
      out.x = bx * sx * (1 + w) * spread + P.lx * h * h * HB;
      out.y = by * P.sq;
      out.z = bz * sx * (1 + w) * spread + P.lz * h * h * HB;
      return out;
    }

    apply(P) {
      const pos = this.geom.attributes.position.array, base = this.base, ang = this.ang;
      const o = { x: 0, y: 0, z: 0 };
      for (let i = 0, n = ang.length; i < n; i++) {
        this.deform(base[i * 3], base[i * 3 + 1], base[i * 3 + 2], ang[i], o);
        pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
      }
      this.geom.attributes.position.needsUpdate = true;
      this.geom.computeVertexNormals();

      const s = UNIT * this.size * P.scale;
      this.rig.scale.setScalar(s);
      this.rig.position.set(0, P.lift, P.fwd);

      // Heart, shard and bubbles follow the squash.
      const T = this.time + this.phase;
      this.core.position.set(P.lx * 0.3, 0.62 * P.sq, 0);
      this.core.scale.set(1 / Math.sqrt(P.sq), P.sq * 0.9 + 0.1, 1 / Math.sqrt(P.sq));
      this.core.material.opacity = P.fade;
      this.halo.position.copy(this.core.position);
      this.halo.material.opacity = 0.4 * P.fade * (0.85 + 0.15 * Math.sin(T * 2.3)) * P.glowK;
      this.shard.position.set(0.28, 0.5 * P.sq, -0.12);
      this.shard.rotation.set(0.4, T * 0.5, 0.3);
      this.shard.visible = P.fade > 0.3;
      for (const b of this.bubbles) {
        const d = b.userData;
        const k = (T * d.speed + d.off) % 1;
        const by = 0.2 + k * 1.15;
        const r = d.r * Math.sqrt(Math.max(0, 1 - Math.pow((by - 0.85) / 0.9, 2)));
        b.position.set(Math.sin(d.a + T * 0.3) * r / Math.sqrt(P.sq), by * P.sq, Math.cos(d.a) * r * 0.7);
        b.scale.setScalar(d.s * (0.6 + 0.4 * Math.sin(k * Math.PI)));
        b.visible = P.fade > 0.5;
      }

      // Materials.
      const flash = P.flash;
      for (const m of [this.matFront, this.matBack]) {
        const u = m.userData.u;
        u.uFlash.value.setRGB(1.4 * flash, 0.55 * flash, 0.6 * flash);
        u.uHarden.value = P.harden;
        u.uFade.value = P.fade;
      }
      this.matFront.userData.u.uGlowK.value = P.glowK;

      // Eyes ride on the deformed surface.
      const p = { x: 0, y: 0, z: 0 };
      for (const e of this.eyes) {
        const d = e.userData;
        const ex = d.sx * 0.36 + P.look, ey = 0.3, ez = Math.sqrt(1 - ex * ex - ey * ey) * 0.92;
        this.deform(ex, ey + 0.42, ez, Math.atan2(ex, ez), p);
        e.position.set(p.x, p.y, p.z + 0.03);
        e.rotation.set(-0.15, d.sx * 0.32 + P.look, 0);
        let sy = Math.max(0.06, P.eyeOpen) * (1 - 0.55 * P.squint);
        let rz = d.sx * -0.18 * P.squint;
        if (P.shut > 0) { sy = K.lerp(sy, 0.16, P.shut); rz = K.lerp(rz, d.sx * 0.55, P.shut); }
        if (P.fade < 1) sy *= P.fade;
        e.scale.set(1, sy, 1);
        e.rotation.z = rz;
        for (const h of d.hi) h.visible = P.shut < 0.5 && sy > 0.3;
      }
      // Mouth: closed smile, or an open oval when it lunges.
      this.deform(0, 0.06 + 0.42, 0.92 * 0.97, 0, p);
      const open = P.mouth;
      this.smile.position.set(p.x, p.y + 0.02, p.z + 0.02);
      this.smile.scale.set(1, P.squint > 0.3 || P.harden > 0.3 ? 0.35 : 1, 1);
      this.smile.visible = open < 0.15 && P.fade > 0.4;
      this.mouthOpen.position.set(p.x, p.y, p.z + 0.03);
      this.mouthOpen.scale.set(0.1 + 0.04 * open, 0.02 + 0.11 * open, 1);
      this.mouthOpen.visible = open >= 0.15;

      // Floor decals.
      const air = K.clamp(P.lift / 0.5, 0, 1);
      const spread = 1 + P.spread * 0.7;
      this.shadow.position.set(0, 0.008, P.fwd);
      this.shadow.scale.setScalar(spread * P.scale * (1 - 0.4 * air));
      this.shadow.material.opacity = 0.75 * P.fade * (1 - 0.5 * air);
      this.puddle.position.set(0, 0.012, P.fwd);
      this.puddle.scale.setScalar(Math.min(1.35, spread) * P.scale);
      this.puddle.material.opacity = 0.42 * P.fade * Math.min(1.2, P.glowK) * (1 - 0.6 * air) / (1 + P.spread * 0.6);
    }

    tapCenter() {
      return this.group.localToWorld(new THREE.Vector3(0, 0.3 + this.P.lift, this.P.fwd));
    }
  }
  CaveSlime.DURATIONS = { appear: 1.2, attack: 1.2, block: 1.0, hit: 0.7, death: 2.0 };
  CaveSlime.prototype.tapRadius = 0.45;

  M.register({
    id: 'slime', name: 'Cave Slime', biome: 'crystal', group: [1, 3], cls: CaveSlime,
    eyes: { color: '#7affd6', r: 0.05, gap: 0.13, low: 0.22, high: 0.4, round: true },
  });
})(typeof window !== 'undefined' ? window : globalThis);
