/* Rogue Dice Caves — Mushroom Shaman (GDD 8.1, 14.3 monster 5).
 * A little mushroom elder: a pale stem body, a wide spotted cap with glowing
 * gills that light its face, a beard of hanging root fibres, twig arms and a
 * gnarled staff topped by a glowing orb.
 * Main challenge: gestures and magic. The free hand keeps drawing small
 * circles; attacks draw a sigil in the air and throw a bolt from the staff;
 * blocks raise a glowing shell over a rune circle on the floor. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;
  const SIDES = [-1, 1];
  const Z = new THREE.Vector3(0, 0, 1);

  // Rune circle texture shared by every shaman: rings, ticks and a star.
  let runeTex = null;
  function runeTexture() {
    if (runeTex) return runeTex;
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.translate(S / 2, S / 2);
    g.strokeStyle = '#ffffff';
    g.lineCap = 'round';
    const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
    ring(118, 5); ring(100, 2.5); ring(56, 3);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      g.save(); g.rotate(a);
      g.lineWidth = 3;
      g.beginPath();
      if (i % 3 === 0) { g.moveTo(104, -6); g.lineTo(114, 0); g.lineTo(104, 6); }
      else if (i % 3 === 1) { g.moveTo(103, 0); g.lineTo(115, 0); g.moveTo(109, -5); g.lineTo(109, 5); }
      else { g.arc(109, 0, 5, 0, Math.PI * 2); }
      g.stroke();
      g.restore();
    }
    g.lineWidth = 2.5;
    g.beginPath();
    for (let i = 0; i <= 5; i++) { const a = i * 2 / 5 * Math.PI * 2 - Math.PI / 2; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 98, Math.sin(a) * 98); }
    g.stroke();
    runeTex = new THREE.CanvasTexture(c);
    return runeTex;
  }

  class MushroomShaman extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const home = opts.biome && opts.biome.id === 'mushroom' && opts.theme;
      const cA = new THREE.Color(home ? opts.theme.crystal[0] : '#2ff0c0');
      const cL = new THREE.Color(home ? opts.theme.crystal[2] : '#c8ff7a');
      const cMagic = new THREE.Color(home ? opts.theme.accent : '#ffc24a');
      this.cMagic = cMagic;
      this.size = 1.22 + 0.1 * K.hash(this.phase * 3.7);

      this.rig = new THREE.Group();
      this.rig.scale.setScalar(this.size);
      this.group.add(this.rig);
      this.melt = new THREE.Group();   // squashed down when it wilts on death
      this.rig.add(this.melt);

      const stemCol = new THREE.Color('#e4d8bc');
      this.stemMat = M.rimMaterial(this, { color: stemCol, roughness: 0.8, rim: cA.clone().multiplyScalar(0.35), key: 'shaman' });
      this.twigMat = M.rimMaterial(this, { color: new THREE.Color('#6a5640'), roughness: 0.9, rim: cA.clone().multiplyScalar(0.25), key: 'shaman' });
      const capCol = new THREE.Color('#d8662e').lerp(cMagic, 0.12);
      this.capMat = M.rimMaterial(this, { color: capCol, roughness: 0.55, side: THREE.DoubleSide, rim: cMagic.clone().multiplyScalar(0.4), key: 'shaman' });
      const sph = this.own(new THREE.SphereGeometry(1, 16, 12));
      const cone = this.own(new THREE.ConeGeometry(1, 1, 6));
      cone.translate(0, -0.5, 0);

      // Root feet splayed on the floor.
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2 + 0.3;
        const r = new THREE.Mesh(cone, this.twigMat);
        r.scale.set(0.022, 0.1, 0.022);
        r.position.set(Math.cos(a) * 0.12, 0.03, Math.sin(a) * 0.12);
        r.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25);
        this.melt.add(r);
      }

      // Stem body: wide at the base like a robe.
      this.torso = new THREE.Group();
      this.torso.position.y = 0.04;
      this.melt.add(this.torso);
      const prof = [[0, -0.04], [0.15, -0.04], [0.165, -0.01], [0.135, 0.05], [0.112, 0.14], [0.097, 0.24], [0.087, 0.33], [0.08, 0.4], [0, 0.41]]
        .map(([x, y]) => new THREE.Vector2(x, y));
      this.stem = new THREE.Mesh(this.own(new THREE.LatheGeometry(prof, 20)), this.stemMat);
      this.torso.add(this.stem);

      // Cap with spots on top and glowing gills underneath.
      this.cap = new THREE.Group();
      this.cap.position.y = 0.38;
      this.torso.add(this.cap);
      const capProf = [[0, 0.14], [0.1, 0.13], [0.18, 0.095], [0.24, 0.04], [0.275, -0.02], [0.265, -0.04], [0.21, -0.012], [0.1, 0.0], [0, 0.002]]
        .map(([x, y]) => new THREE.Vector2(x, y));
      this.capMesh = new THREE.Mesh(this.own(new THREE.LatheGeometry(capProf, 28)), this.capMat);
      this.capMesh.rotation.y = this.phase;
      this.cap.add(this.capMesh);
      this.gillMat = this.own(new THREE.MeshBasicMaterial({ color: cA.clone().multiplyScalar(1.3), side: THREE.DoubleSide }));
      this.gillBase = this.gillMat.color.clone();
      const gills = new THREE.Mesh(this.own(new THREE.RingGeometry(0.07, 0.25, 28, 1)), this.gillMat);
      gills.rotation.x = Math.PI / 2;
      gills.position.y = -0.012;
      this.cap.add(gills);
      this.gillGlow = M.glowSprite(this, cA, 0.55, 0.35);
      this.gillGlow.position.set(0, -0.06, 0.05);
      this.cap.add(this.gillGlow);
      const spotMat = this.own(new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4cc').multiplyScalar(1.2) }));
      const spotAt = (r, y, a, s) => {
        const n = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
        const m = new THREE.Mesh(sph, spotMat);
        m.position.copy(n);
        const nn = new THREE.Vector3(Math.cos(a) * r * 1.6, 0.25, Math.sin(a) * r * 1.6).normalize();
        m.quaternion.setFromUnitVectors(Z, nn);
        m.scale.set(s, s, s * 0.3);
        this.cap.add(m);
      };
      spotAt(0.0, 0.14, 0, 0.026);
      for (let i = 0; i < 4; i++) spotAt(0.155, 0.105, i * 1.57 + 0.4, 0.024);
      for (let i = 0; i < 6; i++) spotAt(0.225, 0.055, i * 1.047 + 0.1, 0.018);

      // Face under the cap: two glowing eyes and a hanging root beard.
      this.eyeBase = cL.clone().lerp(new THREE.Color('#ffffff'), 0.35).multiplyScalar(2.0);
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() }));
      this.eyes = SIDES.map((s) => {
        const e = new THREE.Mesh(sph, this.eyeMat);
        e.position.set(s * 0.036, 0.33, 0.082);
        e.scale.set(0.022, 0.017, 0.01);
        e.rotation.z = s * 0.25;
        this.torso.add(e);
        return e;
      });
      this.beard = [];
      for (let i = 0; i < 7; i++) {
        const a = (i - 3) * 0.32;
        const g = new THREE.Group();
        g.position.set(Math.sin(a) * 0.085, 0.29, Math.cos(a) * 0.085);
        const f = new THREE.Mesh(cone, this.stemMat);
        const len = 0.1 + 0.07 * (1 - Math.abs(i - 3) / 3);
        f.scale.set(0.011, len, 0.011);
        g.add(f);
        this.torso.add(g);
        this.beard.push(g);
      }

      // Twig arms with three-fingered hands.
      const armGeom = this.own(new THREE.CylinderGeometry(0.009, 0.013, 1, 6));
      armGeom.translate(0, -0.5, 0);
      this.uppers = []; this.elbows = []; this.hands = [];
      for (const s of SIDES) {
        const sh = new THREE.Group();
        sh.position.set(s * 0.085, 0.27, 0.015);
        this.torso.add(sh);
        const up = new THREE.Group();
        sh.add(up);
        const a1 = new THREE.Mesh(armGeom, this.twigMat); a1.scale.set(1, 0.12, 1); up.add(a1);
        const el = new THREE.Group(); el.position.y = -0.12; up.add(el);
        const a2 = new THREE.Mesh(armGeom, this.twigMat); a2.scale.set(0.85, 0.11, 0.85); el.add(a2);
        const hand = new THREE.Group(); hand.position.y = -0.11; el.add(hand);
        for (let f = 0; f < 3; f++) {
          const fi = new THREE.Mesh(cone, this.twigMat);
          fi.scale.set(0.006, 0.04, 0.006);
          fi.rotation.set(0.25, 0, (f - 1) * 0.5);
          hand.add(fi);
        }
        this.uppers.push(up); this.elbows.push(el); this.hands.push(hand);
      }

      // Staff in the right hand: its length runs along the hand's +z.
      this.staff = new THREE.Group();
      this.staff.rotation.x = Math.PI / 2;
      this.hands[1].add(this.staff);
      const stick = this.own(new THREE.CylinderGeometry(0.011, 0.014, 1, 6));
      const s1 = new THREE.Mesh(stick, this.twigMat); s1.scale.set(1, 0.42, 1); s1.position.y = -0.1; s1.rotation.z = 0.05;
      const s2 = new THREE.Mesh(stick, this.twigMat); s2.scale.set(0.9, 0.34, 0.9); s2.position.set(0.008, 0.27, 0); s2.rotation.z = -0.08;
      const curl = new THREE.Mesh(this.own(new THREE.TorusGeometry(0.035, 0.009, 6, 14, Math.PI * 1.5)), this.twigMat);
      curl.position.set(0.0, 0.46, 0); curl.rotation.z = -0.6;
      this.staff.add(s1, s2, curl);
      this.orbBase = cMagic.clone().lerp(new THREE.Color('#ffffff'), 0.3).multiplyScalar(2.0);
      this.orbMat = this.own(new THREE.MeshBasicMaterial({ color: this.orbBase.clone() }));
      this.orb = new THREE.Mesh(sph, this.orbMat);
      this.orb.scale.setScalar(0.03);
      this.orb.position.y = 0.47;
      this.staff.add(this.orb);
      this.orbGlow = M.glowSprite(this, cMagic, 0.45, 0.6);
      this.orbGlow.position.y = 0.47;
      this.staff.add(this.orbGlow);
      this.shards = [];
      const oct = this.own(new THREE.OctahedronGeometry(1, 0));
      for (let i = 0; i < 3; i++) {
        const sh = new THREE.Mesh(oct, this.orbMat);
        sh.scale.set(0.008, 0.016, 0.008);
        this.staff.add(sh);
        this.shards.push(sh);
      }

      // Magic: a rune circle on the floor, a sigil in the air, a shield shell, a bolt.
      const runeMat = () => this.own(new THREE.MeshBasicMaterial({ map: runeTexture(), color: cMagic, transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide }));
      const plane = this.own(new THREE.PlaneGeometry(1, 1));
      this.floorRunes = this.onFloor(new THREE.Mesh(this.own(new THREE.PlaneGeometry(1, 1, 14, 14)), runeMat()));
      this.floorRunes.rotation.x = -Math.PI / 2;
      this.floorRunes.position.y = 0.014;
      this.floorRunes.renderOrder = 9;
      this.group.add(this.floorRunes);
      this.sigil = new THREE.Mesh(plane, runeMat());
      this.sigil.renderOrder = 12;
      this.group.add(this.sigil);
      this.shieldMat = this.own(new THREE.ShaderMaterial({
        uniforms: { uColor: { value: cMagic.clone() }, uA: { value: 0 } },
        vertexShader: `varying vec3 vN; varying vec3 vV;
          void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform vec3 uColor; uniform float uA; varying vec3 vN; varying vec3 vV;
          void main() { float f = pow(max(0.0, 1.0 - abs(dot(vN, vV))), 2.4); gl_FragColor = vec4(uColor * (0.4 + 1.8 * f), (0.06 + 0.85 * f) * uA);
          #include <colorspace_fragment>
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      this.shield = new THREE.Mesh(this.own(new THREE.SphereGeometry(1, 28, 18)), this.shieldMat);
      this.shield.renderOrder = 14;
      this.shield.visible = false;
      this.group.add(this.shield);
      this.bolt = new THREE.Mesh(sph, this.orbMat);
      this.bolt.visible = false;
      this.boltGlow = M.glowSprite(this, cMagic, 0.5, 0.9);
      this.bolt.add(this.boltGlow);
      this.boltGlow.scale.set(12, 12, 1);
      this.group.add(this.bolt);

      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 0.75 * this.size);
      this.puddle = M.floorDecal(this, 'glow', cA, 1.0 * this.size);
      this.sparks = new M.Sparks(this, cMagic, 120, { buoy: 0.3, drag: 1.6 });
      this.spores = new M.Sparks(this, cL, 60, { buoy: 0.15, drag: 1.2, flicker: 0.3 });
      this.spirit = new M.SpiritBurst(this, cL, 120);
      this.ring = new M.Ring(this, cMagic);
      this.fx.push(this.sparks, this.spores, this.spirit, this.ring);

      this.J = {}; this.tgt = {};
      this.restPose(this.J, this.phase);
      this.P = {};
      this.fired = {};
      this.tmp = new THREE.Vector3();
      this.play('idle');
      this.update(0);
    }

    once(key, fn) { if (!this.fired[key]) { this.fired[key] = true; fn(); } }
    at(x, y, z) { return new THREE.Vector3(x * this.size, y * this.size, z * this.size); }

    // Orb position in the monster's own space (where sparks live).
    orbPos(out) {
      this.orb.updateWorldMatrix(true, false);
      this.orb.getWorldPosition(out);
      return this.group.worldToLocal(out);
    }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      this.staff.visible = true;
      this.bolt.visible = false;
      if (name === 'hit') {
        for (let i = 0; i < 10; i++) {
          const a = Math.random() * 6.3;
          this.spores.emit(this.at(Math.cos(a) * 0.2, 0.46, Math.sin(a) * 0.2),
            new THREE.Vector3(Math.cos(a) * 0.4, 0.2 + Math.random() * 0.3, Math.sin(a) * 0.4 - 0.2), 1.3, 3.5);
        }
      }
      if (name === 'block') this.ring.start(this.at(0, 0.03, 0), 1.3 * this.size, 0.5, true);
    }

    // At rest: breathing, a swaying cap, the free hand drawing slow circles.
    restPose(J, T) {
      const br = Math.sin(T * 1.8);
      J.lean = 0.04 + 0.03 * Math.sin(T * 0.6); J.roll = 0.04 * Math.sin(T * 0.45); J.twist = 0.2 * Math.sin(T * 0.3);
      J.breath = br; J.capX = -0.3 + 0.05 * Math.sin(T * 0.9 + 1); J.capZ = 0.06 * Math.sin(T * 0.7);
      // Right arm holds the staff upright.
      J.ux1 = -0.25 + 0.04 * br; J.uz1 = 0.28; J.ex1 = -1.32 - 0.04 * br; J.fall = 0;
      // Left hand circles in front of the chest.
      const g = T * 1.1;
      J.ux0 = -0.55 + 0.25 * Math.sin(g); J.uz0 = 0.3 + 0.12 * Math.cos(g); J.ex0 = -1.15 + 0.3 * Math.sin(g + 0.8);
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, J = this.tgt, P = this.P;
      this.restPose(J, T);
      P.flash = 0; P.orb = 1; P.gill = 1; P.eye = 1; P.runes = 0; P.sigil = 0; P.shield = 0; P.grow = 1; P.cap = 1;
      P.melt = 0; P.swirl = 1;
      let rate = 10;
      const mix = (key, v, w) => { J[key] += (v - J[key]) * w; };

      if (name === 'appear') {
        // Grows out of the floor, unfurls its cap, then lights the staff.
        P.grow = Math.max(0.03, K.easeOutBack(K.seg(t, 0, 0.75)));
        P.cap = K.lerp(0.45, 1, K.easeOutBack(K.seg(t, 0.5, 1.05)));
        mix('capX', 0.5 * (1 - K.seg(t, 0.5, 1.05)), 1);
        P.eye = K.seg(t, 0.95, 1.15);
        P.orb = K.seg(t, 1.05, 1.25) * (1 + 1.5 * (1 - K.seg(t, 1.25, 1.6)));
        P.runes = K.seg(t, 1.05, 1.2) * (1 - K.seg(t, 1.3, 1.6));
        rate = 30;
        if (t > 0.3) this.once('dust', () => this.spores.burst(this.at(0, 0.05, 0), 14, 0.5, null, 1.2, 3));
        if (t > 1.1) this.once('light', () => {
          this.sparks.burst(this.orbPos(this.tmp), 18, 0.9, null, 0.8, 4);
          this.ring.start(this.at(0, 0.03, 0), 1.2 * this.size, 0.5, true);
        });
      } else if (name === 'attack') {
        // Raises the staff and draws a sigil, then thrusts the hand and throws a bolt.
        rate = 16;
        if (t < 0.7) {
          const k = K.smooth(K.seg(t, 0, 0.4));
          mix('ux1', -1.85, k); mix('uz1', 0.2, k); mix('ex1', 0.2, k);
          const g = t * 9;
          mix('ux0', -1.2 + 0.35 * Math.sin(g), k); mix('uz0', 0.25 + 0.25 * Math.cos(g), k); mix('ex0', -0.6, k);
          mix('lean', -0.1, k); mix('twist', 0.15, k);
          P.sigil = K.seg(t, 0.15, 0.55); P.runes = K.seg(t, 0, 0.4); P.orb = 1 + 1.5 * k; P.swirl = 1 + 4 * k;
          rate = 18;
        } else if (t < 0.95) {
          const k = K.easeOut(K.seg(t, 0.7, 0.82));
          mix('ux1', K.lerp(-1.85, -1.1, k), 1); mix('ex1', K.lerp(0.2, -0.4, k), 1);
          mix('ux0', -1.5, k); mix('uz0', 0.05, k); mix('ex0', -0.05, k);
          mix('lean', 0.28, k); mix('capX', 0.25, k);
          P.sigil = 1 - K.seg(t, 0.78, 0.95); P.runes = 1; P.orb = 2.5 - 1.5 * k;
          rate = 60;
          if (t > 0.74) this.once('cast', () => {
            this.boltFrom = this.orbPos(new THREE.Vector3());
            this.boltT = 0;
            this.sparks.burst(this.boltFrom, 14, 0.8, null, 0.6, 4);
          });
        } else {
          const k = K.smooth(K.seg(t, 1.05, 1.6));
          mix('ux0', -1.5, 1 - k); mix('uz0', 0.05, 1 - k); mix('ex0', -0.05, 1 - k);
          mix('lean', 0.28, 1 - k); mix('ux1', -1.1, 1 - k); mix('ex1', -0.4, 1 - k);
          P.runes = 1 - K.seg(t, 0.95, 1.4);
          rate = 12;
        }
      } else if (name === 'block') {
        // Plants the staff, lifts a hand, and a glowing shell closes around it.
        const k = K.smooth(K.seg(t, 0, 0.16)) * (1 - K.smooth(K.seg(t, 0.8, 1.1)));
        mix('ux1', -0.65, k); mix('ex1', -0.95, k);
        mix('ux0', -1.45, k); mix('uz0', 0.45, k); mix('ex0', -0.55, k);
        mix('lean', -0.08, k); mix('capX', 0.15, k);
        P.shield = k; P.runes = k; P.orb = 1 + 1.2 * k; P.grow = 1 - 0.06 * k; P.swirl = 1 + 3 * k;
        rate = 22;
      } else if (name === 'hit') {
        const j = K.jiggle(t, 16, 6);
        mix('lean', -0.35 * j, 1); mix('capX', -0.5 * K.jiggle(t, 13, 5), 1); mix('capZ', 0.3 * K.jiggle(t, 11, 5), 1);
        mix('roll', 0.2 * K.jiggle(t, 14, 6), 1);
        P.flash = Math.exp(-9 * t); P.eye = 1 - 0.8 * Math.exp(-5 * t);
        rate = 60;
      } else if (name === 'death') {
        // Drops the staff, wilts, and melts into the floor in a cloud of spores.
        P.flash = Math.exp(-7 * t);
        const w = K.smooth(K.seg(t, 0.3, 1.2));
        mix('lean', 0.75, w); mix('capX', 0.6, w); mix('ux0', 0.1, w); mix('ex0', -0.1, w); mix('ux1', 0.05, w); mix('ex1', -0.2, w);
        J.fall = 1.7 * K.easeIn(K.seg(t, 0.25, 0.75));
        P.orb = 1 - K.seg(t, 0.4, 0.8); P.eye = 1 - K.seg(t, 0.5, 1.0); P.gill = 1 - 0.7 * K.seg(t, 0.6, 1.4);
        P.melt = K.easeIn(K.seg(t, 0.9, 1.6));
        rate = 14;
        if (t > 0.78) this.once('staff', () => {
          this.sparks.burst(this.orbPos(this.tmp), 20, 0.8, null, 0.8, 4);
          this.staff.visible = false;
        });
        if (t > 1.1) this.once('spirit', () => {
          this.spirit.start(this.at(0, 0.2, 0), 0.32 * this.size);
          this.spores.burst(this.at(0, 0.3, 0), 30, 0.7, null, 1.4, 4);
        });
      }

      const k = rate >= 60 ? 1 : 1 - Math.exp(-dt * rate);
      for (const key in J) this.J[key] = this.J[key] === undefined ? J[key] : this.J[key] + (J[key] - this.J[key]) * k;
      this.apply(P, T, dt, name);
    }

    apply(P, T, dt, name) {
      const J = this.J;
      // Body.
      const g = P.grow;
      this.rig.scale.set(this.size * Math.min(1, 0.6 + 0.4 * g), this.size * g, this.size * Math.min(1, 0.6 + 0.4 * g));
      this.melt.scale.set(1 + 0.3 * P.melt, Math.max(0.02, 1 - 0.85 * P.melt), 1 + 0.3 * P.melt);
      this.torso.rotation.set(J.lean, J.twist, J.roll);
      this.torso.scale.set(1 - 0.015 * J.breath, 1 + 0.02 * J.breath, 1 - 0.015 * J.breath);
      this.cap.rotation.set(J.capX, 0, J.capZ);
      this.cap.scale.set(0.78 * P.cap, 0.78 * (0.8 + 0.2 * P.cap), 0.78 * P.cap);
      for (let i = 0; i < this.beard.length; i++) {
        const b = this.beard[i];
        b.rotation.x = 0.15 * Math.sin(T * 1.6 + i) - J.lean * 0.6;
        b.rotation.z = 0.12 * Math.sin(T * 1.3 + i * 1.7);
      }
      for (let i = 0; i < 2; i++) {
        this.uppers[i].rotation.set(J['ux' + i], 0, SIDES[i] * J['uz' + i]);
        this.elbows[i].rotation.x = J['ex' + i];
        this.hands[i].rotation.set(0, 0, -SIDES[i] * J['uz' + i]);
      }
      this.staff.rotation.set(Math.PI / 2, 0, -J.fall);

      // Glow and colour.
      this.stemMat.userData.u.uFlash.value.setRGB(1.0 * P.flash, 0.85 * P.flash, 0.6 * P.flash);
      this.capMat.userData.u.uFlash.value.setRGB(1.0 * P.flash, 0.7 * P.flash, 0.5 * P.flash);
      const pulse = 0.85 + 0.15 * Math.sin(T * 3.1);
      this.orbMat.color.copy(this.orbBase).multiplyScalar(Math.max(0.05, P.orb * pulse));
      this.orbGlow.material.opacity = K.clamp(0.55 * P.orb * pulse, 0, 1);
      this.orbGlow.scale.setScalar(0.45 * (0.8 + 0.25 * P.orb));
      this.gillMat.color.copy(this.gillBase).multiplyScalar(Math.max(0.05, P.gill * (0.9 + 0.1 * Math.sin(T * 1.7))));
      this.gillGlow.material.opacity = 0.35 * P.gill;
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(Math.max(0.03, P.eye));
      this.shards.forEach((s, i) => {
        const a = T * 2.2 * P.swirl + i * 2.09, r = 0.055 / Math.max(1, P.swirl * 0.5);
        s.position.set(Math.cos(a) * r, 0.47 + 0.02 * Math.sin(T * 3 + i), Math.sin(a) * r);
        s.rotation.y += dt * 4;
      });

      // Rune circle under the feet and the sigil in the air.
      this.floorRunes.material.opacity = 0.85 * P.runes;
      this.floorRunes.visible = P.runes > 0.01;
      this.floorRunes.scale.setScalar(this.size * (0.75 + 0.15 * P.runes));
      this.floorRunes.rotation.z = T * 0.6;
      this.sigil.visible = P.sigil > 0.01;
      this.sigil.material.opacity = 0.95 * P.sigil;
      this.sigil.position.copy(this.at(0.02, 0.42, 0.32));
      this.sigil.scale.setScalar(this.size * 0.34 * (0.3 + 0.7 * K.easeOutBack(P.sigil)));
      this.sigil.rotation.z = -T * 2.5;
      this.shield.visible = P.shield > 0.01;
      this.shieldMat.uniforms.uA.value = P.shield;
      this.shield.position.copy(this.at(0, 0.34, 0.02));
      this.shield.scale.set(0.38 * this.size * (0.7 + 0.3 * P.shield), 0.44 * this.size * (0.7 + 0.3 * P.shield), 0.38 * this.size * (0.7 + 0.3 * P.shield));

      // Motes swirl round the orb all the time.
      if (Math.random() < dt * 10 * P.swirl && P.orb > 0.2) {
        const o = this.orbPos(this.tmp), a = Math.random() * 6.3;
        this.sparks.emit(o.clone().add(new THREE.Vector3(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05)),
          new THREE.Vector3(Math.cos(a) * 0.12, 0.12 + Math.random() * 0.1, Math.sin(a) * 0.12), 0.9, 2.5);
      }

      this.updateBolt(dt);

      this.shadow.material.opacity = 0.65 * Math.min(1, g) * (1 - 0.5 * P.melt);
      this.puddle.material.opacity = 0.16 * P.gill + 0.2 * P.runes;
    }

    // The bolt flies from the orb toward the player, leaving a trail.
    updateBolt(dt) {
      if (this.boltT === undefined || this.boltT < 0) { this.bolt.visible = false; return; }
      this.boltT += dt / 0.32;
      const k = this.boltT;
      if (k >= 1) {
        const hit = this.at(0, 0.35, 1.25);
        this.sparks.burst(hit, 26, 1.3, null, 0.7, 5);
        this.ring.start(hit, 0.9 * this.size, 0.4, false);
        this.boltT = -1; this.bolt.visible = false;
        return;
      }
      const to = this.at(0, 0.35, 1.25);
      const p = this.bolt.position.lerpVectors(this.boltFrom, to, K.easeIn(k) * 0.4 + k * 0.6);
      p.y += Math.sin(k * Math.PI) * 0.08 * this.size;
      this.bolt.visible = true;
      this.bolt.scale.setScalar(0.04 * this.size);
      for (let i = 0; i < 3; i++) {
        this.sparks.emit(p, new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, -0.3), 0.45, 3.5);
      }
    }

    tapCenter() { return this.group.localToWorld(this.at(0, 0.32, 0)); }
  }
  MushroomShaman.DURATIONS = { appear: 1.7, attack: 1.6, block: 1.1, hit: 0.7, death: 2.0 };
  MushroomShaman.prototype.tapRadius = 0.44;

  M.register({
    id: 'shaman', name: 'Mushroom Shaman', biome: 'mushroom', group: [1, 2], cls: MushroomShaman,
    eyes: { color: '#b8ffd8', r: 0.024, gap: 0.075, low: 0.45, high: 0.7 },
  });
})(typeof window !== 'undefined' ? window : globalThis);
