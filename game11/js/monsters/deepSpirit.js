/* Rogue Dice Caves — Deep Spirit (GDD 8.2, 14.3 monster 10), the second elite.
 * The old soul of the cave: a pale mask under crystal antlers, a cloak that
 * holds a slow night sky, two great hands that float free of the body, and a
 * turning halo of signs behind its head. It takes the colours of the biome.
 * Main challenge: to be the most impressive monster of all. Everything moves
 * on its own slow rhythm, and each action gathers light before it lets go. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const SIDES = [-1, 1];
  const HOVER = 0.98;                        // cloak centre above the floor
  const CRACK_CHANCE = 0.2;                  // per attack: the second ball cracks the screen
  const FLIGHT = 0.5, GLASS = 0.35;          // ball flight in seconds; the "glass" is this far from the camera

  // Halo of signs: rings, moon phases, ticks and an eight-pointed star.
  let haloTex = null;
  function haloTexture() {
    if (haloTex) return haloTex;
    const S = 512, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.translate(S / 2, S / 2);
    g.strokeStyle = g.fillStyle = '#ffffff';
    g.lineCap = 'round';
    const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
    ring(240, 6); ring(196, 3); ring(150, 5); ring(138, 2);
    for (let i = 0; i < 8; i++) {
      g.save(); g.rotate(i / 8 * Math.PI * 2); g.translate(218, 0);
      g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, 13, 0, Math.PI * 2); g.stroke();
      const p = Math.cos(i / 8 * Math.PI * 2);
      g.beginPath(); g.arc(0, 0, 13, -Math.PI / 2, Math.PI / 2); g.ellipse(0, 0, Math.abs(p) * 13, 13, 0, Math.PI / 2, -Math.PI / 2, p > 0); g.fill();
      g.restore();
    }
    for (let i = 0; i < 48; i++) {
      if (i % 6 === 0) continue;
      g.save(); g.rotate(i / 48 * Math.PI * 2); g.lineWidth = 3;
      g.beginPath(); g.moveTo(i % 3 ? 210 : 204, 0); g.lineTo(i % 3 ? 224 : 232, 0); g.stroke();
      g.restore();
    }
    g.lineWidth = 3;
    for (const o of [0, Math.PI / 4]) { g.save(); g.rotate(o); g.strokeRect(-106, -106, 212, 212); g.restore(); }
    for (let i = 0; i < 24; i++) {
      g.save(); g.rotate(i / 24 * Math.PI * 2); g.translate(172, 0); g.lineWidth = 2.5; g.beginPath();
      if (i % 4 === 0) { g.moveTo(-9, 0); g.lineTo(9, 0); g.moveTo(0, -9); g.lineTo(0, 9); }
      else if (i % 4 === 1) { g.arc(0, 0, 7, 0, Math.PI * 1.4); }
      else if (i % 4 === 2) { g.moveTo(-8, -7); g.lineTo(8, 0); g.lineTo(-8, 7); }
      else { g.moveTo(-8, -6); g.lineTo(8, -6); g.moveTo(-8, 6); g.lineTo(8, 6); }
      g.stroke(); g.restore();
    }
    haloTex = new THREE.CanvasTexture(c);
    haloTex.anisotropy = 4;
    return haloTex;
  }

  class DeepSpirit extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const theme = opts.theme || { crystal: ['#7fd8ff', '#5aa0ff', '#d8f4ff'], glow: '#5ab0ff', accent: '#c9a2ff' };
      const white = new THREE.Color('#ffffff');
      const cA = new THREE.Color(theme.crystal[0]), cGlow = new THREE.Color(theme.glow), cAcc = new THREE.Color(theme.accent);
      this.size = 1.04;

      this.rig = new THREE.Group();
      this.rig.scale.setScalar(this.size);
      this.group.add(this.rig);
      this.float = new THREE.Group();
      this.rig.add(this.float);

      const sph = this.own(new THREE.SphereGeometry(1, 20, 16));
      const oct = this.own(new THREE.OctahedronGeometry(1, 0));
      const cone = this.own(new THREE.ConeGeometry(1, 1, 6));
      const put = (parent, geom, mat, x, y, z, sx, sy, sz, rx, ry, rz) => {
        const m = new THREE.Mesh(geom, mat);
        m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx || 0, ry || 0, rz || 0);
        parent.add(m);
        return m;
      };
      this.crystalMat = this.own(new THREE.MeshStandardMaterial({ color: cA, emissive: cA, emissiveIntensity: 0.9, roughness: 0.15, flatShading: true }));
      this.lightBase = cA.clone().lerp(white, 0.4).multiplyScalar(1.9);
      this.lightMat = this.own(new THREE.MeshBasicMaterial({ color: this.lightBase.clone() }));

      // Cloak: a bell of night sky with stars drifting inside and a torn hem.
      const prof = new THREE.SplineCurve([[0.40, -0.86], [0.37, -0.66], [0.31, -0.42], [0.25, -0.16], [0.235, 0.06], [0.265, 0.2], [0.24, 0.3], [0.13, 0.38], [0.06, 0.42]]
        .map(([x, y]) => new THREE.Vector2(x, y))).getPoints(44);
      this.cloakMat = this.own(new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uGlow: { value: 1 }, uFlash: { value: 0 }, uWave: { value: 1 }, uCut: { value: -2 }, uGlitch: { value: 0 },
          uDeep: { value: cGlow.clone().multiplyScalar(0.05).lerp(new THREE.Color('#05040f'), 0.55) }, uNeb: { value: cGlow.clone() }, uAcc: { value: cAcc }, uStar: { value: cA.clone().lerp(white, 0.6) } },
        vertexShader: `
          uniform float uTime, uWave, uGlitch; varying vec3 vN, vV, vP;
          void main() {
            vec3 p = position; float low = clamp((0.25 - p.y) / 1.1, 0.0, 1.0), a = atan(p.z, p.x);
            float folds = sin(a * 7.0 + 0.8 * sin(uTime * 0.7 + p.y * 3.0));
            p.xz *= 1.0 + folds * 0.085 * low + uWave * 0.09 * low * sin(a * 2.0 - uTime * 1.3 + p.y * 4.0);
            p.x += uWave * 0.08 * low * low * sin(uTime * 1.1 + p.y * 3.5) + uGlitch * 0.06 * sin(p.y * 60.0 + uTime * 50.0);
            p.z += uWave * 0.05 * low * low * cos(uTime * 0.9 + p.y * 3.0);
            vP = position; vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vN = normalize(normalMatrix * normalize(normal + vec3(cos(a), 0.0, sin(a)) * 0.0 + vec3(-sin(a), 0.0, cos(a)) * cos(a * 7.0) * -0.45 * low));
            vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform float uTime, uGlow, uFlash, uCut; uniform vec3 uDeep, uNeb, uAcc, uStar; varying vec3 vN, vV, vP;
          float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float stars(vec2 q, float s) {
            vec2 c = floor(q * s), f = fract(q * s) - 0.5; float r = h1(c);
            vec2 o = (vec2(h1(c + 3.1), h1(c + 7.7)) - 0.5) * 0.6;
            return step(0.72, r) * smoothstep(0.16, 0.0, length(f - o)) * (0.55 + 0.45 * sin(uTime * (1.0 + 3.0 * r) + r * 40.0));
          }
          void main() {
            float a = atan(vP.z, vP.x);
            float hem = -0.8 + 0.07 * sin(a * 6.0 + 1.0) + 0.05 * sin(a * 13.0 + uTime * 0.6) + 0.03 * sin(a * 23.0);
            float cut = uCut + 0.06 * sin(a * 9.0 + uTime * 3.0) + 0.04 * sin(a * 21.0);
            if (vP.y < hem || vP.y < cut) discard;
            float f = pow(max(0.0, 1.0 - abs(dot(normalize(vN), normalize(vV)))), 2.2);
            vec2 q = vec2(a * 0.55 + uTime * 0.015, vP.y + uTime * 0.02);
            float neb = 0.5 + 0.5 * sin(q.x * 6.0 + 2.0 * sin(q.y * 5.0 + uTime * 0.25) + 1.3 * sin(q.x * 11.0 - q.y * 7.0));
            float neb2 = 0.5 + 0.5 * sin(q.y * 9.0 - q.x * 4.0 + 1.7 * sin(q.x * 9.0 + uTime * 0.2));
            vec3 c = uDeep + uNeb * 0.2 * neb * neb * uGlow + uAcc * 0.13 * neb2 * neb2 * uGlow;
            c += uStar * (1.5 * stars(q, 9.0) + 1.0 * stars(q + 4.3, 17.0)) * uGlow;
            c += uNeb * f * 1.0 * uGlow;
            c += uStar * 0.9 * smoothstep(0.1, 0.0, vP.y - max(hem, cut)) * uGlow;
            gl_FragColor = vec4(c + vec3(0.9) * uFlash, 1.0);
            #include <colorspace_fragment>
          }`,
        side: THREE.DoubleSide,
      }));
      this.cloak = new THREE.Mesh(this.own(new THREE.LatheGeometry(prof, 56)), this.cloakMat);
      this.cloak.frustumCulled = false;
      this.float.add(this.cloak);

      // Heart of light in the chest, and a collar of crystals.
      this.core = put(this.float, oct, this.lightMat, 0, 0.12, 0.255, 0.035, 0.06, 0.02);
      this.coreGlow = M.glowSprite(this, cGlow, 0.7, 0.5);
      this.coreGlow.position.set(0, 0.12, 0.3);
      this.float.add(this.coreGlow);
      this.collar = [];
      for (let i = 0; i < 11; i++) {
        const a = i / 11 * Math.PI * 2 + Math.PI / 2 + Math.PI / 11, back = 0.5 - 0.5 * Math.sin(a), h = 0.15 + 0.17 * back;
        const m = put(this.float, oct, this.crystalMat, Math.cos(a) * 0.235, 0.29 + 0.05 * back, Math.sin(a) * 0.2, h * 0.17, h * 0.5, h * 0.12);
        m.quaternion.setFromUnitVectors(V(0, 1, 0), V(Math.cos(a) * 0.95, 0.9 + 0.5 * back, Math.sin(a) * 0.8).normalize());
        this.collar.push({ m, h });
      }

      // Head: hood, mask, eyes, third eye, antlers.
      this.head = new THREE.Group();
      this.head.position.set(0, 0.52, 0.06);
      this.float.add(this.head);
      this.hoodMat = M.rimMaterial(this, { color: new THREE.Color('#0b0a18'), roughness: 0.7, rim: cGlow.clone().multiplyScalar(0.5), rimPow: 3.2, key: 'spirit' });
      put(this.head, sph, this.hoodMat, 0, 0.02, -0.055, 0.165, 0.2, 0.15);
      const mg = this.own(new THREE.SphereGeometry(1, 28, 22)), mp = mg.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        let x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i);
        const d = K.clamp(-y, 0, 1);
        x *= 1 - 0.55 * d * d; if (y < 0) y *= 1 + 0.25 * d;                      // a long pointed chin
        z += 0.22 * Math.exp(-14 * x * x) * K.clamp(0.7 - Math.abs(y + 0.1), 0, 1) * (z > 0 ? 1 : 0);  // the ridge of the nose
        mp.setXYZ(i, x, y, z);
      }
      mg.computeVertexNormals();
      this.maskMat = M.rimMaterial(this, { color: new THREE.Color('#d9d5e4').lerp(cA, 0.1), roughness: 0.45, rim: cGlow.clone().multiplyScalar(0.35), rimPow: 2.0, key: 'spirit' });
      put(this.head, mg, this.maskMat, 0, 0, 0.045, 0.118, 0.165, 0.072);
      this.maskMat.emissive.set('#b9b2cc'); this.maskMat.emissiveIntensity = 0.32;   // stays pale in every cave light
      const hollow = this.own(new THREE.MeshBasicMaterial({ color: '#05040c' }));
      this.eyeBase = cA.clone().lerp(white, 0.5).multiplyScalar(2.6);
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() }));
      this.eyes = SIDES.map((s) => {
        put(this.head, sph, hollow, s * 0.051, 0.02, 0.1, 0.046, 0.031, 0.016, 0, s * 0.4, s * 0.38);
        return put(this.head, sph, this.eyeMat, s * 0.053, 0.02, 0.112, 0.027, 0.012, 0.009, 0, s * 0.4, s * 0.38);
      });
      this.gem = put(this.head, oct, this.lightMat, 0, 0.098, 0.105, 0.016, 0.03, 0.012);
      for (const s of SIDES) for (let i = 0; i < 4; i++) put(this.head, sph, this.lightMat, s * (0.055 - i * 0.009), -0.03 - i * 0.026, 0.108 - i * 0.004, 0.005, 0.009, 0.004);
      this.eyeGlow = M.glowSprite(this, cGlow, 0.5, 0.4);
      this.eyeGlow.position.set(0, 0.03, 0.16);
      this.head.add(this.eyeGlow);

      this.tips = [];
      const seg = this.own(new THREE.CylinderGeometry(0.72, 1, 1, 6));
      seg.translate(0, 0.5, 0);
      const antler = (parent, s, len, r, n, depth) => {
        let g = parent;
        for (let i = 0; i < n; i++) {
          const m = new THREE.Mesh(seg, this.crystalMat);
          m.scale.set(r, len, r);
          g.add(m);
          if (depth > 0 && i > 0) {
            const br = new THREE.Group();
            br.position.y = len * 0.75; br.rotation.set(0.5, 0, s * (0.55 + 0.1 * i));
            g.add(br);
            antler(br, s, len * 0.62, r * 0.62, 2, 0);
          }
          const nx = new THREE.Group();
          nx.position.y = len; nx.rotation.set(-0.06, 0, s * (i === 0 ? -0.3 : 0.26));
          g.add(nx);
          g = nx; r *= 0.74; len *= 0.92;
        }
        const tip = new THREE.Mesh(oct, this.lightMat);
        tip.scale.set(r * 1.5, 0.032, r * 1.5); tip.position.y = 0.02;
        g.add(tip);
        this.tips.push(tip);
      };
      this.antlers = SIDES.map((s) => {
        const g = new THREE.Group();
        g.position.set(s * 0.07, 0.15, 0.0); g.rotation.set(-0.2, 0, -s * 0.75);
        this.head.add(g);
        antler(g, s, 0.105, 0.017, 4, 1);
        return g;
      });

      // Halo behind the head; the same signs open on the floor.
      const sign = () => this.own(new THREE.MeshBasicMaterial({ map: haloTexture(), color: cA, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.8 }));
      this.halo = new THREE.Mesh(this.own(new THREE.PlaneGeometry(1, 1)), sign());
      this.halo.renderOrder = 7;
      this.rig.add(this.halo);
      this.circle = this.onFloor(new THREE.Mesh(this.own(new THREE.PlaneGeometry(1, 1, 20, 20)), sign()));
      this.circle.rotation.x = -Math.PI / 2; this.circle.position.y = 0.016; this.circle.renderOrder = 9;
      this.group.add(this.circle);

      // Great hands, floating free.
      const palm = M.lump(this, this.phase, 0.1, 2);
      this.hands = SIDES.map((s) => {
        const g = new THREE.Group();
        g.rotation.order = 'YXZ';
        put(g, palm, this.hoodMat, 0, 0.0, 0, 0.078, 0.085, 0.034);
        put(g, oct, this.lightMat, 0, 0.0, 0.034, 0.018, 0.026, 0.008);
        const fingers = [];
        for (let i = 0; i < 5; i++) {
          const thumb = i === 4, f = new THREE.Group(), k = new THREE.Group();
          const l = thumb ? 0.055 : 0.075 - 0.007 * Math.abs(i - 1.4);
          if (thumb) { f.position.set(-s * 0.068, -0.02, 0.012); f.rotation.z = s * 0.95; } else { f.position.set((i - 1.5) * 0.041, 0.07, 0); f.rotation.z = -(i - 1.5) * 0.13; }
          put(f, sph, this.hoodMat, 0, l * 0.5, 0, 0.0165, l * 0.62, 0.0165);
          k.position.y = l;
          put(k, sph, this.hoodMat, 0, l * 0.42, 0, 0.0135, l * 0.55, 0.0135);
          put(k, cone, this.crystalMat, 0, l * 1.05, 0, 0.0115, 0.055, 0.0115);
          f.add(k); g.add(f);
          fingers.push({ f, k });
        }
        const glow = M.glowSprite(this, cGlow, 0.42, 0.3);
        g.add(glow);
        this.rig.add(g);
        return { g, fingers, glow };
      });

      // Crystals circling it, the orb it gathers, and the two bolts it throws.
      this.moons = [];
      for (let i = 0; i < 7; i++) {
        const h = 0.08 + 0.05 * K.hash(i * 3.3);
        this.moons.push({ m: put(this.rig, oct, this.crystalMat, 0, 0, 0, h * 0.28, h * 0.6, h * 0.28), a: i / 7 * Math.PI * 2, y: 0.55 + 0.6 * K.hash(i * 5.1), p: V(0, 0, 0), init: false });
      }
      this.orb = put(this.rig, sph, this.lightMat, 0, 0, 0, 0.05, 0.05, 0.05);
      this.orbGlow = M.glowSprite(this, cA, 1, 0.9);
      this.rig.add(this.orbGlow);
      const arc = this.own(new THREE.TorusGeometry(0.3, 0.02, 6, 30, Math.PI * 0.85));
      this.bolts = SIDES.map((s) => {
        const g = new THREE.Group();
        put(g, sph, this.lightMat, 0, 0, 0, 0.055, 0.055, 0.055);
        const cr = put(g, arc, this.lightMat, 0, 0, 0, 1, 1, 0.6); cr.rotation.z = s * 0.7 + 0.24;
        const gl = M.glowSprite(this, cA, 0.8, 0.9); g.add(gl);
        g.visible = false;
        this.rig.add(g);
        return { g, cr, t: -1, from: V(0, 0, 0), s, nx: 0, ny: 0 };
      });
      this.boltColor = cA;
      this.to = V(0, 0, 0); this.fwd = V(0, 0, 0);

      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 1.35 * this.size);
      this.puddle = M.floorDecal(this, 'glow', cGlow, 2.1 * this.size);
      this.dust = new M.Sparks(this, cA, 220, { buoy: 0.25, drag: 1.3, flicker: 0.4, parent: this.rig });
      this.chips = new M.Droplets(this, cA, 40, true);
      this.spirit = new M.SpiritBurst(this, cA, 240);
      this.ring = new M.Ring(this, cA);
      this.fx.push(this.dust, this.chips, this.spirit, this.ring);

      this.B = { x: 0, y: HOVER, z: 0, tilt: 0, roll: 0, yaw: 0, hx: 0, hy: 0, hz: 0, halo: 1, front: 0 };
      for (const i of [0, 1]) Object.assign(this.B, { ['px' + i]: 0.5, ['py' + i]: 0.95, ['pz' + i]: 0.28, ['rx' + i]: 0.2, ['ry' + i]: 0, ['rz' + i]: 0.2, ['cu' + i]: 0.3 });
      this.P = {}; this.fired = {}; this.spin = 0; this.tmp = V(0, 0, 0);
      this.play('idle');
      this.update(0);
    }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = this.circle.visible = alive;
      this.show(true);
      for (const b of this.bolts) { b.t = -1; b.g.visible = false; }
      if (name === 'attack') {
        const chance = this.opts.crackChance;
        this.cracks = Math.random() < (chance === undefined ? CRACK_CHANCE : chance);
      }
      if (name === 'hit') { this.dust.burst(V(0, 1.2, 0.3), 34, 1.4, V(0, 0, -0.3), 0.9, 4.5); this.chips.burst(this.at(0, 1.45, 0.25), 7, 1.4); }
      if (name === 'block') this.ring.start(this.at(0, 1.15, 0.6), 2.0 * this.size, 0.6, false);
    }

    show(on) {
      this.float.visible = this.halo.visible = on;
      for (const h of this.hands) h.g.visible = on;
      for (const m of this.moons) m.m.visible = on;
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, P = this.P, B = this.B;
      P.flash = 0; P.glow = 1; P.eye = 1; P.wave = 1; P.cut = -2; P.spin = 1; P.orb = 0; P.circle = 0.16; P.glitch = 0; P.grow = 1; P.haloA = 0.7; P.orbit = 1; P.horn = 1; P.hands = 1;
      // At rest: drifts, slowly conducts something only it can hear.
      const b = { x: 0.05 * Math.sin(T * 0.5), y: HOVER + 0.045 * Math.sin(T * 0.95), z: 0.03 * Math.sin(T * 0.37), tilt: 0.04 + 0.025 * Math.sin(T * 0.7), roll: 0.035 * Math.sin(T * 0.5 + 1), yaw: 0.1 * Math.sin(T * 0.31),
        hx: 0.05 + 0.05 * Math.sin(T * 0.6), hy: 0.16 * Math.sin(T * 0.37), hz: 0.07 * Math.sin(T * 0.43), halo: 1, front: 0 };
      for (const i of [0, 1]) {
        const o = i * 2.2;
        b['px' + i] = 0.5 + 0.03 * Math.sin(T * 0.8 + o); b['py' + i] = 0.95 + 0.07 * Math.sin(T * 0.9 + o); b['pz' + i] = 0.28 + 0.04 * Math.cos(T * 0.8 + o);
        b['rx' + i] = 0.25 + 0.15 * Math.sin(T * 0.9 + o + 0.6); b['ry' + i] = 0.3; b['rz' + i] = 0.28 + 0.1 * Math.sin(T * 0.7 + o); b['cu' + i] = 0.35 + 0.2 * Math.sin(T * 1.0 + o);
      }
      const both = (o, w) => { for (const i of [0, 1]) for (const k in o) b[k + i] = K.lerp(b[k + i], o[k], w); };
      let ease = 5;

      if (name === 'appear') {
        // The signs open on the floor, light streams up, the cloak pours itself
        // upward out of them, the hands arrive, and last of all the eyes open.
        const k = K.smooth(K.seg(t, 0.5, 1.6));
        P.circle = K.seg(t, 0, 0.45) * (1 - 0.84 * K.seg(t, 2.0, 2.6)); P.spin = 5 - 4 * K.seg(t, 1.2, 2.4);
        P.grow = Math.max(0.03, k); b.y = K.lerp(0.1, HOVER, K.easeOut(K.seg(t, 0.5, 1.7))); b.x = b.z = 0; b.yaw = 5 * (1 - K.easeOut(K.seg(t, 0.5, 1.8)));
        b.hx = 0.6 * (1 - K.smooth(K.seg(t, 1.6, 2.1))); P.hands = K.smooth(K.seg(t, 1.3, 1.75));
        P.eye = K.seg(t, 2.05, 2.2) * (1 + 1.5 * (1 - K.seg(t, 2.2, 2.6))); P.horn = 0.15 + 0.85 * K.seg(t, 1.5, 2.1); b.halo = K.easeOutBack(K.seg(t, 1.7, 2.2)); P.haloA = 0.7 * K.seg(t, 1.7, 1.9);
        P.glow = 0.6 + 0.9 * K.seg(t, 1.4, 2.1) - 0.5 * K.seg(t, 2.3, 2.7); P.orbit = K.seg(t, 1.5, 2.2);
        both({ px: 0.62, py: 1.3, rz: 0.6, cu: 0 }, K.smooth(K.seg(t, 1.4, 1.8)) * (1 - K.smooth(K.seg(t, 2.2, 2.7))));
        ease = 0;
        if (t < 1.7) for (let i = 0; i < 2; i++) { const a = Math.random() * 6.3, r = 0.5 * Math.sqrt(Math.random()); this.dust.emit(V(Math.cos(a) * r, 0.03, Math.sin(a) * r), V(-Math.sin(a) * 0.3, 1.1 + Math.random(), Math.cos(a) * 0.3), 1.0, 4); }
        if (t > 2.05) this.once('wake', () => { this.ring.start(this.at(0, 1.45, 0.2), 2.3 * this.size, 0.7, false); this.dust.burst(V(0, 1.4, 0.1), 45, 1.6, null, 1.1, 4.5); });
      } else if (name === 'attack') {
        // Gathers an orb between its palms, then hurls the same strike twice, one hand after
        // the other, out of the scene and into the player's screen.
        const g = K.smooth(K.seg(t, 0, 0.75)), done = K.smooth(K.seg(t, 1.55, 2.1)), hold = g * (1 - done);
        b.x = 0; b.yaw = 0; b.y = HOVER + 0.1 * hold; b.z = -0.1 * g * (1 - K.seg(t, 0.8, 0.95)); b.hx = -0.12 * hold; b.hy = b.hz = 0; b.halo = 1 + 0.3 * hold;
        both({ px: 0.15, py: 1.02, pz: 0.52, rx: 0.1, ry: -1.25, rz: 0.05, cu: 0.45 }, g * (1 - done));
        P.orb = g * (t < 0.9 ? 1 : t < 1.25 ? 0.6 : 0); P.spin = 1 + 7 * hold; P.glow = 1 + 1.1 * hold; P.circle = 0.16 + 0.8 * hold; P.horn = 1 + 1.2 * hold; P.orbit = 1 - 0.45 * hold;
        ease = 12;
        [0.9, 1.25].forEach((at, i) => {
          // Wind the hand back, then sweep it at the player.
          const w = K.smooth(K.seg(t, at - 0.2, at - 0.04)) * (1 - K.seg(t, at - 0.04, at + 0.04)), out = K.seg(t, at - 0.04, at + 0.04) * (1 - K.smooth(K.seg(t, at + 0.18, at + 0.45)));
          const mixH = (o, q) => { for (const k in o) b[k + i] = K.lerp(b[k + i], o[k], q); };
          mixH({ px: 0.6, py: 1.4, pz: 0.12, rx: -0.7, ry: 0, rz: 0.5, cu: 0.1 }, w);
          mixH({ px: 0.16, py: 1.2, pz: 0.85, rx: 0.35, ry: -0.1, rz: -0.1, cu: 0 }, out);
          b.yaw += SIDES[i] * -0.25 * out + SIDES[i] * 0.2 * w; b.tilt += 0.18 * out; b.z += 0.16 * out;
          if (w > 0 || out > 0) ease = 26;
          if (t > at) this.once('bolt' + i, () => {
            const q = this.bolts[i];
            q.t = 0; q.from.set(SIDES[i] * 0.18, 1.2, 0.95);
            q.nx = SIDES[i] * (0.18 + 0.22 * Math.random()); q.ny = 0.05 + 0.25 * Math.random();   // where it hits, -1..1
            this.dust.burst(q.from, 18, 1.2, null, 0.6, 5);
          });
        });
      } else if (name === 'block') {
        // The halo swings forward and becomes a shield; the hands hold it.
        const k = K.smooth(K.seg(t, 0, 0.2)) * (1 - K.smooth(K.seg(t, 1.0, 1.3)));
        b.front = k; b.halo = 1 + 0.25 * k; b.x *= 1 - k; b.z = -0.08 * k; b.yaw *= 1 - k; b.hx = 0.16 * k;
        both({ px: 0.4, py: 1.12, pz: 0.52, rx: -0.12, ry: -0.15, rz: 0.15, cu: 0.05 }, k);
        P.haloA = 0.7 + 0.3 * k; P.spin = 1 + 4 * k; P.glow = 1 + 0.6 * k; P.circle = 0.16 + 0.35 * k; P.wave = 1 + k;
        ease = 18;
      } else if (name === 'hit') {
        // The whole figure flickers, as if the blow struck a reflection in water.
        const d = Math.exp(-4.5 * t);
        b.z = -0.2 * d; b.tilt = -0.22 * d; b.hx = -0.4 * d; b.hz = 0.35 * K.jiggle(t, 13, 4.5);
        both({ px: 0.72, py: 1.2, cu: 0 }, d);
        P.flash = 0.55 * Math.exp(-9 * t); P.glitch = d; P.wave = 1 + 2.5 * d; P.eye = 1 - 0.8 * d * (0.5 + 0.5 * Math.sin(t * 60)); P.spin = 1 - 3 * d; P.haloA = 0.7 * (1 - 0.6 * d);
        ease = 22;
      } else if (name === 'death') {
        // The halo breaks, the hands reach up and go out, the night sky burns
        // away from the hem to the crown, and the mask falls and shatters.
        const k = K.seg(t, 0.5, 1.7);
        P.flash = 0.5 * Math.exp(-7 * t); P.glitch = 0.6 * (1 - K.seg(t, 0.2, 0.7)); P.spin = 1 + 9 * K.seg(t, 0, 0.5);
        P.cut = K.lerp(-1.0, 0.55, k); P.glow = 1 + 1.4 * K.seg(t, 0.3, 1.2) - 1.2 * K.seg(t, 1.5, 1.9); P.haloA = 0.9 * (1 - K.seg(t, 0.4, 0.6)); b.halo = 1 + 0.9 * K.easeIn(K.seg(t, 0.2, 0.6));
        P.circle = 0.7 * (1 - K.seg(t, 1.4, 2.2)); P.orbit = 1 + 2 * K.seg(t, 0.2, 1.0); P.hands = 1 - K.smooth(K.seg(t, 0.7, 1.25)); P.eye = 1 - K.seg(t, 1.35, 1.7); P.horn = 1 + K.seg(t, 0.4, 1) - 1.8 * K.seg(t, 1.3, 1.8);
        b.x = 0; b.yaw = 0; b.hx = -0.45 * K.smooth(K.seg(t, 0.2, 0.7)) + 0.9 * K.smooth(K.seg(t, 1.4, 1.9)); b.y = HOVER + 0.18 * K.smooth(K.seg(t, 0.1, 0.9)) - 1.45 * K.easeIn(K.seg(t, 1.65, 2.05));
        both({ px: 0.4, py: 1.65, rz: 0.2, rx: -0.3, cu: 0 }, K.smooth(K.seg(t, 0.1, 0.7)));
        ease = t > 1.6 ? 60 : 9;
        if (t > 0.5) this.once('halo', () => { this.ring.start(this.at(0, 1.4, 0), 3.0 * this.size, 0.7, false); this.dust.burst(V(0, 1.45, -0.15), 50, 1.9, null, 1.2, 5); this.chips.burst(this.at(0, 1.4, -0.1), 14, 1.8); });
        if (k > 0 && k < 1 && dt > 0) for (let i = 0; i < 3; i++) { const a = Math.random() * 6.3; this.dust.emit(V(Math.cos(a) * 0.3, B.y + P.cut, Math.sin(a) * 0.3), V(Math.cos(a) * 0.2, 0.4 + Math.random() * 0.5, Math.sin(a) * 0.2), 1.1, 5); }
        if (t > 2.07) this.once('mask', () => {
          this.show(false);
          this.chips.burst(this.at(0, 0.15, 0.1), 32, 1.9);
          this.dust.burst(V(0, 0.15, 0.1), 60, 1.6, null, 1.5, 5);
          this.ring.start(this.at(0, 0.03, 0.05), 2.6 * this.size, 0.8, true);
          this.spirit.start(this.at(0, 0.1, 0), 0.65 * this.size);
        });
      }

      const e = ease ? 1 - Math.exp(-dt * ease) : 1;
      for (const key in B) B[key] += (b[key] - B[key]) * e;
      this.apply(T, dt);
    }

    // Where a ball flies, in the rig's units: a point on the player's screen. Seen
    // from the side or behind (lab only), it flies to where the player would stand.
    aim(q) {
      const cam = this.opts.camera, to = this.to;
      if (cam) {
        cam.updateMatrixWorld();
        this.rig.updateWorldMatrix(true, false);
        to.set(q.nx, q.ny, 0.5).unproject(cam).sub(cam.position);
        to.multiplyScalar(GLASS / to.dot(cam.getWorldDirection(this.fwd))).add(cam.position);
        this.rig.worldToLocal(to);
        if (to.z > 1.1 && Math.abs(to.x) < to.z) return true;
      }
      to.set(q.s * 0.15, 1.35, 3.6);
      return false;
    }

    apply(T, dt) {
      const B = this.B, P = this.P, pulse = 0.88 + 0.12 * Math.sin(T * 1.7);
      this.float.position.set(B.x, B.y, B.z);
      this.float.rotation.set(B.tilt, B.yaw, B.roll);
      this.float.scale.set(0.35 + 0.65 * P.grow, P.grow, 0.35 + 0.65 * P.grow);
      this.head.rotation.set(B.hx, B.hy, B.hz);
      const u = this.cloakMat.uniforms;
      u.uTime.value = T; u.uGlow.value = P.glow * pulse; u.uFlash.value = P.flash; u.uWave.value = P.wave; u.uCut.value = P.cut; u.uGlitch.value = P.glitch;
      const bare = P.cut > 0.25 ? 0 : 1;                  // the collar burns away with the cloak
      for (const c of this.collar) c.m.visible = !!bare;
      this.core.visible = P.cut < 0.1; this.core.rotation.y = T;
      this.coreGlow.material.opacity = this.core.visible ? K.clamp(0.4 * P.glow * pulse, 0, 1) : 0;
      for (const m of [this.hoodMat, this.maskMat]) m.userData.u.uFlash.value.setScalar(P.flash);
      this.lightMat.color.copy(this.lightBase).multiplyScalar(K.clamp(0.4 + 0.6 * P.glow * pulse, 0.05, 2));
      this.crystalMat.emissiveIntensity = 0.75 * Math.max(0.05, P.horn) * pulse;
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(Math.max(0.01, P.eye));
      this.eyeGlow.material.opacity = K.clamp(0.14 * P.eye, 0, 1);

      // Halo: behind the head, or in front as a shield.
      this.spin += dt * 0.22 * P.spin;
      const hs = 1.05 * Math.max(0.001, B.halo);
      this.halo.position.set(B.x, B.y + K.lerp(0.55, 0.15, B.front), B.z + K.lerp(-0.2, 0.62, B.front));
      this.halo.scale.set(hs, hs, 1);
      this.halo.rotation.z = this.spin;
      this.halo.material.opacity = K.clamp(P.haloA * pulse, 0, 1);
      this.circle.scale.setScalar(this.size * 1.9 * (0.85 + 0.15 * Math.min(1, P.circle * 2)));
      this.circle.rotation.z = -this.spin * 0.8;
      this.circle.visible = P.circle > 0.01 && this.anim !== 'dead';
      this.circle.material.opacity = K.clamp(P.circle * pulse, 0, 1);

      this.hands.forEach((h, i) => {
        const s = SIDES[i];
        h.g.position.set(B.x * 0.7 + s * B['px' + i], B['py' + i] + (B.y - HOVER) * 0.5, B.z + B['pz' + i]);
        h.g.rotation.set(B['rx' + i], s * B['ry' + i], -s * B['rz' + i]);
        h.g.scale.setScalar(Math.max(0.001, 1.15 * P.hands));
        h.glow.material.opacity = 0.28 * P.hands * P.glow;
        h.fingers.forEach((f, j) => {
          const c = B['cu' + i] * (0.85 + 0.3 * Math.sin(T * 1.4 + j * 0.7 + i));
          f.f.rotation.x = 0.9 * c; f.k.rotation.x = 1.25 * c;
        });
      });

      const tgt = this.tmp;
      this.moons.forEach((m, i) => {
        m.a += dt * (0.35 + 0.05 * i) * P.spin;
        const r = 0.68 * P.orbit;
        tgt.set(B.x + Math.cos(m.a) * r, m.y + 0.05 * Math.sin(T + i * 1.7) + (B.y - HOVER), B.z + Math.sin(m.a) * r * 0.8);
        if (!m.init) { m.p.copy(tgt); m.init = true; }
        m.p.lerp(tgt, 1 - Math.exp(-dt * 8));
        m.m.position.copy(m.p);
        m.m.rotation.set(0.3, T * 0.7 + i, 0.2);
      });

      // Orb between the palms; motes stream into it.
      const o = P.orb;
      this.orb.visible = this.orbGlow.visible = o > 0.02;
      if (this.orb.visible) {
        this.orb.position.set(0, 1.1 + (B.y - HOVER) * 0.5, 0.55 + B.z);
        this.orb.scale.setScalar(0.065 * o * (1 + 0.1 * Math.sin(T * 30)));
        this.orbGlow.position.copy(this.orb.position); this.orbGlow.scale.setScalar(0.75 * o);
        if (dt > 0) for (let i = 0; i < 2; i++) {
          const d = V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
          this.dust.emit(this.orb.position.clone().addScaledVector(d, 0.45), d.multiplyScalar(-1.3), 0.38, 3.5);
        }
      }
      for (const q of this.bolts) {
        if (q.t < 0) continue;
        q.t += dt / FLIGHT;
        const k = Math.min(1, q.t), screen = this.aim(q), to = this.to;
        // It grows on the screen at an even pace instead of jumping up in the last frame.
        const D = q.from.distanceTo(to), near = GLASS / this.size, left = 1 / K.lerp(1 / (D + near), 1 / near, k * k * k);
        const f = K.clamp((D + near - left) / D, 0, 1), arc = Math.sin(Math.PI * f);
        q.g.visible = true;
        q.g.position.lerpVectors(q.from, to, f);
        q.g.position.x += q.s * 0.3 * arc; q.g.position.y += 0.12 * arc;
        q.g.scale.setScalar(K.lerp(1.15, screen ? 0.42 : 1.15, f));
        q.cr.rotation.z += dt * 9 * q.s;
        if (dt > 0 && left > 1.3) for (let i = 0; i < 3; i++) this.dust.emit(q.g.position, V((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7, -0.4), 0.5, 4.5);
        if (q.t >= 1) {
          if (screen && this.opts.onScreenHit) {
            this.opts.onScreenHit({ x: q.nx * 0.5 + 0.5, y: q.ny * 0.5 + 0.5, color: this.boltColor, power: 1, crack: this.cracks && q.s > 0 });
          } else {
            this.ring.start(to.clone().multiplyScalar(this.size), 1.7 * this.size, 0.45, false);
            this.dust.burst(to, 42, 2.1, null, 0.8, 5.5);
          }
          q.t = -1; q.g.visible = false;
        }
      }

      if (this.float.visible && dt > 0 && Math.random() < dt * 22) {
        const a = Math.random() * 6.3;
        this.dust.emit(V(B.x + Math.cos(a) * 0.36 * P.grow, B.y - 0.75 * P.grow, B.z + Math.sin(a) * 0.36 * P.grow), V(Math.cos(a) * 0.08, 0.05, Math.sin(a) * 0.08), 1.6, 3);
      }
      const here = this.float.visible ? P.grow : 0;
      this.shadow.position.set(B.x * this.size, 0.008, B.z * this.size);
      this.shadow.material.opacity = 0.6 * here * (P.cut > -0.9 ? 0.5 : 1);
      this.puddle.material.opacity = K.clamp(0.16 * P.glow + 0.25 * P.circle, 0, 0.7) * Math.max(here, P.circle);
    }

    tapCenter() { return this.group.localToWorld(this.at(this.B.x, 1.1, this.B.z)); }
  }
  DeepSpirit.DURATIONS = { appear: 2.8, attack: 2.2, block: 1.4, hit: 0.9, death: 3.3 };
  DeepSpirit.prototype.tapRadius = 0.62;

  M.register({
    id: 'spirit', name: 'Deep Spirit', biome: 'crystal', elite: true, group: [1, 1], cls: DeepSpirit,
    eyes: { color: '#d9b8ff', r: 0.06, gap: 0.19 },
  });
})(typeof window !== 'undefined' ? window : globalThis);
