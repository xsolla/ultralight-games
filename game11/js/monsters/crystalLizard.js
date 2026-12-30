/* Rogue Dice Caves — Crystal Lizard (GDD 8.1, 14.3 monster 11).
 * A sail-backed beast like a Dimetrodon: a low scaly body on sprawled legs, a heavy
 * toothy head, and instead of a sail a fan of tall crystals with a veil of light between them.
 * Main challenge: a smooth body that bends as one piece, and the sail as a weapon. The crystals
 * leave the back one by one, turn their points at the player and fly; new ones grow after them. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const SIDES = [-1, 1], UP = V(0, 1, 0);
  const HEIGHT = 0.275, SAIL = 13;
  const SHOTS = [6, 4, 8, 5, 7], LIFT = 0.3, FIRE = 0.86, GAP = 0.13, FLY = 0.24;   // the volley: which crystals, and when

  // Scales in rows around the body, dark stripes from the back down, a pale belly and glowing spots along the sides.
  const SKIN = `
    void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
      float back = sin(s.y), row = s.x * 24.0, around = s.y * 3.0;
      float fine = smoothstep(0.75, 0.3, fwidth(row));   // from afar the scales melt together instead of flickering
      vec2 q = vec2(around + 0.5 * mod(floor(row), 2.0), row), c = fract(q) - vec2(0.5, 0.35);
      float scale = 1.0 - smoothstep(0.2, 0.62, length(c * vec2(1.0, 0.85))), dim = smoothstep(1.0, 0.93, s.z);
      h = 0.009 * scale * dim * fine;
      float stripe = smoothstep(0.1, 0.5, sin(s.x * 17.0 + 1.3 * rdcNoise(p * 6.0)) * 0.6 + 0.5 * back);
      col = mix(col, col * vec3(0.32, 0.3, 0.45), stripe);
      col = mix(vec3(0.42, 0.5, 0.66), col, smoothstep(-0.75, -0.2, back + 0.12 * rdcNoise(p * 9.0)));
      col *= mix(0.9, 0.5 + 0.65 * scale, fine);
      rough = mix(0.5, mix(0.62, 0.34, scale), fine);
      vec2 sp = vec2(fract(s.x * 7.5) - 0.5, (back - 0.18) * 1.7);
      float side = smoothstep(0.24, 0.1, length(sp)) * step(0.1, s.z) * step(s.z, 0.86);
      glow = uHot * uHeat * side * (0.55 + 0.45 * sin(uTime * 2.2 - s.x * 7.0)) * (0.4 + 0.6 * scale);
    }`;

  class CrystalLizard extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const home = opts.biome && opts.biome.id === 'crystal' && opts.theme;
      const cA = new THREE.Color(home ? opts.theme.crystal[0] : '#5fc0ff'), cB = new THREE.Color(home ? opts.theme.accent : '#b78bff');
      const cL = new THREE.Color(home ? opts.theme.crystal[2] : '#a8e6ff'), white = new THREE.Color('#ffffff');
      this.cA = cA;
      this.size = 1.22 + 0.08 * K.hash(this.phase * 1.7);
      this.turn = opts.index === 1 ? -0.86 : 0.86;   // stands side-on: the sail is what you see first

      this.rig = new THREE.Group();
      this.rig.scale.setScalar(this.size);
      this.group.add(this.rig);
      this.body = new THREE.Group();
      this.body.rotation.order = 'YXZ';
      this.rig.add(this.body);

      const rim = cA.clone().lerp(cB, 0.3).multiplyScalar(0.42), hot = cL.clone().multiplyScalar(1.5);
      const skin = (key, glsl, o) => M.skinMaterial(this, Object.assign({ color: '#4a3f8c', roughness: 0.5, metalness: 0.1, rim, hot, envMap: opts.envMap, env: 0.45, key, glsl }, o));
      this.skinMat = skin('lizard', SKIN);
      this.headMat = skin('lizardhead', `
        void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
          vec3 q = p * 60.0; float fine = smoothstep(0.9, 0.35, fwidth(q.x) + fwidth(q.y)); float c = rdcNoise(q), back = sin(s.y);
          h = 0.006 * fine * smoothstep(0.35, 0.65, c) + 0.004 * rdcNoise(p * 17.0);
          col = mix(vec3(0.42, 0.5, 0.66), col * mix(1.0, 0.5, smoothstep(0.55, 0.95, back)), smoothstep(-0.6, 0.05, back));
          col *= 0.65 + 0.5 * c; rough = 0.42;
        }`);
      this.crystalMats = [M.crystalMaterial(this, cA, cL.clone().lerp(white, 0.4), opts.envMap), M.crystalMaterial(this, cB, cB.clone().lerp(white, 0.6), opts.envMap)];
      const cg = M.crystalGeometry(this), sph = this.own(new THREE.SphereGeometry(1, 18, 14)), cone = this.own(new THREE.ConeGeometry(1, 1, 6));
      cone.translate(0, 0.5, 0);
      const put = (parent, geom, mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz); parent.add(m); return m; };

      // One body from the tip of the tail to the neck.
      this.trunk = new M.Tube(this, this.skinMat, 58, 18, this.body, 1.62);
      this.spine = Array.from({ length: 12 }, () => V(0, 0, 0));
      this.girth = [[0.004, 0.004], [0.017, 0.018], [0.032, 0.034], [0.05, 0.054], [0.076, 0.082], [0.108, 0.11], [0.144, 0.132], [0.16, 0.144], [0.146, 0.138], [0.118, 0.122], [0.1, 0.106], [0.088, 0.094]];

      // The sail: tall crystals along the spine, highest in the middle, and short ones beside them.
      this.sail = [];
      for (let i = 0; i < SAIL; i++) {
        const u = i / (SAIL - 1), z = K.lerp(-0.4, 0.3, u), arch = Math.pow(Math.sin(Math.PI * (0.1 + 0.82 * u)), 0.85);
        const h = 0.1 + 0.52 * arch * (0.93 + 0.14 * K.hash(i + this.phase)), r = 0.019 + 0.021 * arch;
        const m = put(this.body, cg, this.crystalMats[i % 3 === 1 ? 1 : 0], 0, 0, 0, r * 0.8, h, r * 1.25);
        this.sail.push({ m, u, z, h, r, y: 0.122 - 0.09 * Math.pow(Math.abs(z + 0.02) / 0.42, 2), d: V((i % 2 ? 1 : -1) * 0.05, 1, (u - 0.48) * 1.05).normalize(), grow: 1, away: false });
      }
      this.small = [];
      for (let i = 0; i < 22; i++) {
        const s = i % 2 ? 1 : -1, u = (i >> 1) / 10, z = K.lerp(-0.5, 0.34, u) + 0.02 * s, arch = Math.sin(Math.PI * (0.12 + 0.76 * u)), h = 0.05 + 0.12 * arch * (0.6 + 0.8 * K.hash(i * 3.1 + this.phase));
        const m = put(this.body, cg, this.crystalMats[(i >> 1) % 2], s * (0.028 + 0.03 * arch), 0.095 - 0.12 * Math.pow(Math.abs(z + 0.02) / 0.5, 2), z, 0.016 + 0.006 * arch, h);
        m.quaternion.setFromUnitVectors(UP, V(s * (0.45 + 0.35 * K.hash(i * 1.7)), 1, (u - 0.5) * 0.9).normalize());
        this.small.push({ m, h, x: m.position.x, y: m.position.y, z });
      }
      // The veil of light between the crystals.
      const veil = this.own(new THREE.BufferGeometry()), vp = new Float32Array(SAIL * 6), vu = new Float32Array(SAIL * 4), vi = [];
      for (let i = 0; i < SAIL; i++) { vu.set([i / (SAIL - 1), 0, i / (SAIL - 1), 1], i * 4); if (i) vi.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); }
      this.veilPos = new THREE.BufferAttribute(vp, 3); veil.setAttribute('position', this.veilPos); veil.setAttribute('uv', new THREE.BufferAttribute(vu, 2)); veil.setIndex(vi);
      this.veilMat = this.own(new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uA: { value: 1 }, uC: { value: cA.clone() }, uD: { value: cB.clone() } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float uTime, uA; uniform vec3 uC, uD; varying vec2 vUv;
          void main() {
            float w = sin(vUv.x * 9.0 - uTime * 1.3) * 0.5 + 0.5, v = pow(abs(sin(vUv.x * 37.7)), 14.0);
            float flow = pow(0.5 + 0.5 * sin(vUv.y * 11.0 - uTime * 2.6 + 3.0 * sin(vUv.x * 7.0)), 5.0);
            float a = (0.26 + 0.2 * w + 0.3 * flow + 0.25 * v) * (1.0 - 0.75 * vUv.y * vUv.y) * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
            gl_FragColor = vec4(mix(uC, uD, clamp(vUv.y * 0.9 + 0.25 * w - 0.1, 0.0, 1.0)) * 1.1, a * uA);
            #include <colorspace_fragment>
          }`,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      this.veil = new THREE.Mesh(veil, this.veilMat);
      this.veil.renderOrder = 9; this.veil.frustumCulled = false;
      this.body.add(this.veil);
      this.halo = M.glowSprite(this, cA, 1.25, 0.25);
      this.halo.position.set(0, 0.38, -0.04);
      this.body.add(this.halo);

      // Head: a deep skull, a long jaw with uneven teeth, slit eyes under heavy brows.
      this.head = new THREE.Group();
      this.head.rotation.order = 'YXZ';
      this.body.add(this.head);
      const skull = new M.Tube(this, this.headMat, 24, 18, this.head, 0.4);
      skull.through([V(0, 0, -0.07), V(0, 0.012, 0), V(0, 0.026, 0.07), V(0, 0.014, 0.15), V(0, 0.002, 0.23), V(0, -0.006, 0.285), V(0, -0.012, 0.302)],
        [[0.07, 0.075], [0.092, 0.088], [0.09, 0.08], [0.066, 0.06], [0.054, 0.046], [0.036, 0.03], [0.002, 0.002]], UP);
      this.jaw = new THREE.Group();
      this.jaw.position.set(0, -0.032, 0.0);
      this.head.add(this.jaw);
      new M.Tube(this, this.headMat, 16, 14, this.jaw, 0.4).through([V(0, -0.012, -0.04), V(0, -0.02, 0.04), V(0, -0.018, 0.14), V(0, -0.012, 0.23), V(0, -0.008, 0.272)], [[0.06, 0.04], [0.074, 0.036], [0.054, 0.026], [0.038, 0.018], [0.002, 0.002]], UP);
      const mouth = this.own(new THREE.MeshBasicMaterial({ color: '#2a1140' })), tooth = this.own(new THREE.MeshStandardMaterial({ color: '#eaf4ff', emissive: cL, emissiveIntensity: 0.25, roughness: 0.3 }));
      put(this.head, sph, mouth, 0, -0.028, 0.12, 0.05, 0.02, 0.12);
      const tongue = put(this.jaw, sph, this.own(new THREE.MeshStandardMaterial({ color: '#8a4fc0', emissive: '#3a1460', roughness: 0.35 })), 0, 0.004, 0.13, 0.027, 0.01, 0.09);
      this.tongue = tongue;
      for (const s of SIDES) {
        for (const [x, z, h] of [[0.056, 0.13, 0.026], [0.056, 0.165, 0.036], [0.051, 0.2, 0.05], [0.042, 0.235, 0.032], [0.028, 0.268, 0.042]]) { const f = put(this.head, cone, tooth, s * x, -0.026, z, 0.0075, h, 0.0075); f.rotation.set(Math.PI - 0.1, 0, -s * 0.12); }
        for (const [x, z, h] of [[0.047, 0.11, 0.02], [0.044, 0.15, 0.024], [0.038, 0.19, 0.02], [0.028, 0.24, 0.032]]) { const f = put(this.jaw, cone, tooth, s * x, 0.004, z, 0.0065, h, 0.0065); f.rotation.z = s * 0.15; }
        put(this.head, sph, mouth, s * 0.017, 0.014, 0.283, 0.007, 0.005, 0.007);
        // Small crystals behind the brows, like a crown of horns.
        for (let i = 0; i < 3; i++) { const c = put(this.head, cg, this.crystalMats[i % 2], s * (0.05 + 0.018 * i), 0.07 - 0.026 * i, -0.02 - 0.012 * i, 0.012, 0.095 - 0.018 * i); c.quaternion.setFromUnitVectors(UP, V(s * (0.35 + 0.35 * i), 0.8 - 0.3 * i, -1).normalize()); }
      }
      this.eyeBase = cL.clone().lerp(white, 0.35).multiplyScalar(2.1);
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() }));
      const lidMat = this.own(new THREE.MeshStandardMaterial({ color: '#4a4790', roughness: 0.45, emissive: rim, emissiveIntensity: 0.25 }));
      const pupil = this.own(new THREE.MeshBasicMaterial({ color: '#080418' })), dome = this.own(M.addSkin(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), () => [0, 1.2, 0.5]));
      this.lids = [];
      for (const s of SIDES) {
        const e = new THREE.Group();
        e.position.set(s * 0.066, 0.056, 0.075); e.rotation.set(-0.12, s * 0.72, 0);
        put(e, sph, this.eyeMat, 0, 0, 0, 0.032);
        put(e, sph, pupil, 0, 0, 0.0265, 0.0065, 0.024, 0.0085);
        const lid = put(e, dome, lidMat, 0, 0, 0, 0.037);
        const brow = put(e, this.own(M.addSkin(new THREE.SphereGeometry(1, 12, 8), () => [0, 1.4, 0.5])), lidMat, 0, 0.032, 0.002, 0.043, 0.013, 0.037); brow.rotation.z = s * 0.28;
        this.head.add(e);
        this.lids.push(lid);
      }
      this.eyeGlow = M.glowSprite(this, cL, 0.3, 0.25); this.eyeGlow.position.set(0, 0.05, 0.14); this.head.add(this.eyeGlow);

      // Sprawled legs: hip, knee held high, foot flat with claws.
      const homes = [];
      this.legs = [];
      for (const front of [true, false]) for (const s of SIDES) {
        homes.push({ x: s * (front ? 0.27 : 0.29), z: front ? 0.27 : -0.34, pair: front === (s > 0) ? 0 : 1 });
        const foot = new THREE.Group();
        put(foot, this.own(M.addSkin(new THREE.SphereGeometry(1, 12, 8), () => [0.1, 1, 0.5])), this.skinMat, 0, 0.018, 0.012, 0.042, 0.022, 0.05);
        for (let c = 0; c < 4; c++) {
          const a = (c - 1.5) * 0.42 + s * 0.25, toe = new M.Tube(this, this.skinMat, 5, 7, foot, 0.1);
          toe.through([V(Math.sin(a) * 0.02, 0.022, Math.cos(a) * 0.02), V(Math.sin(a) * 0.06, 0.026, Math.cos(a) * 0.06), V(Math.sin(a) * 0.092, 0.01, Math.cos(a) * 0.092)], [0.017, 0.013, 0.009], UP);
          const cl = put(foot, cone, this.crystalMats[0].userData.claw || (this.crystalMats[0].userData.claw = tooth), Math.sin(a) * 0.09, 0.012, Math.cos(a) * 0.09, 0.008, 0.035, 0.008); cl.rotation.set(Math.PI / 2 + 0.25, a, 0, 'YXZ');
        }
        this.rig.add(foot);
        const tube = new M.Tube(this, this.skinMat, 14, 11, this.rig, 0.45);
        this.legs.push({ front, s, foot, tube, hip: V(s * 0.085, front ? -0.02 : -0.03, front ? 0.21 : -0.27), pts: [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)], c: V(0, 0, 0), pole: V(s * 0.9, 1, front ? -0.45 : 0.35) });
      }
      this.legSize = [0.07, 0.068, 0.05, 0.042, 0.035];
      this.walker = new M.Walker(this, homes, { reach: 0.09, time: 0.2, lift: 0.06 });

      // Crystals in flight.
      this.shots = SHOTS.map((n, i) => { const m = put(this.rig, cg, this.sail[n].m.material, 0, 0, 0, 1); m.visible = false; const g = M.glowSprite(this, cA, 0.4, 0.7); this.rig.add(g); g.visible = false; return { n, i, m, g, on: false, done: false, from: V(0, 0, 0), d0: V(0, 1, 0), hover: V(0, 0, 0), to: V(0, 0, 0), p: V(0, 0, 0), dir: V(0, 1, 0), nx: [0, -0.34, 0.36, -0.14, 0.2][i], ny: [-0.02, 0.12, 0.06, -0.2, 0.24][i] }; });

      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 1.35 * this.size);
      this.puddle = M.floorDecal(this, 'glow', cA, 1.6 * this.size);
      this.dust = new M.Sparks(this, cL, 170, { buoy: 0.1, drag: 1.7, flicker: 0.5, parent: this.rig });
      this.chips = new M.Droplets(this, cA, 60, true);
      this.spirit = new M.SpiritBurst(this, cL, 150);
      this.ring = new M.Ring(this, cA);
      this.fx.push(this.dust, this.chips, this.spirit, this.ring);

      this.B = { x: 0, z: 0, y: HEIGHT, pitch: 0, roll: 0, yaw: this.turn, bend: 0, hx: 0, hy: 0, hz: 0, jaw: 0, tail: 0, sail: 0, splay: 0, limp: 0 };
      this.P = {}; this.fired = {}; this.tmp = V(0, 0, 0); this.tmp2 = V(0, 0, 0); this.q = new THREE.Quaternion();
      this.blinkAt = 2 + 3 * K.hash(this.phase);
      this.play('idle');
      this.update(0);
      this.walker.place(0, 0, this.turn);
      this.update(0);
    }

    show(on) { this.body.visible = on; for (const l of this.legs) l.foot.visible = l.tube.mesh.visible = on; }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      this.show(true);
      for (const q of this.shots) { if (q.on) { q.on = false; q.m.visible = q.g.visible = false; } q.done = false; }
      for (const c of this.sail) { c.away = false; if (name === 'appear') c.grow = 1; }
      if (name === 'appear') { this.walker.place(0, 0, this.turn); this.B.limp = 0; this.B.roll = 0; }
      if (name === 'hit') { this.chips.burst(this.at(0, 0.62, 0), 14, 1.5, V(0, 0.2, 0.2)); this.dust.burst(V(0, 0.55, 0), 24, 1.2, null, 0.8, 5); }
      if (name === 'block') { this.ring.start(this.at(0, 0.5, 0.35), 1.5 * this.size, 0.5, false); this.dust.burst(V(0, 0.6, 0.1), 26, 1.0, null, 0.8, 5); }
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, P = this.P, B = this.B, br = Math.sin(T * 1.6), side = Math.sign(this.turn) || 1;
      P.flash = 0; P.heat = 1; P.wave = -1; P.eye = 1; P.emerge = 0; P.squint = 0; P.veil = 1; P.dead = 0; P.lick = Math.max(0, Math.sin(T * 0.55) - 0.8) * 5;
      const b = { x: 0.015 * Math.sin(T * 0.5), z: 0, y: HEIGHT + 0.007 * br, pitch: 0.012 * Math.sin(T * 0.7), roll: 0.02 * Math.sin(T * 0.6), yaw: this.turn + 0.06 * Math.sin(T * 0.31),
        bend: 0.12 * Math.sin(T * 0.45), hx: 0.05 * Math.sin(T * 0.8) - 0.03, hy: 0, hz: 0.07 * Math.sin(T * 0.37), jaw: 0.1 + 0.08 * br + 0.2 * P.lick, tail: Math.sin(T * 0.9), sail: 0.03 * br, splay: 0, limp: 0 };
      let ease = 7;

      if (name === 'appear') {
        // First only the sail cuts through the floor like a fin, then the beast heaves itself up and shakes.
        const k = K.easeOut(K.seg(t, 0.75, 1.25)), sh = K.seg(t, 1.2, 1.32) * (1 - K.seg(t, 1.6, 1.85));
        P.emerge = -0.98 + 0.42 * K.smooth(K.seg(t, 0, 0.35)) + 0.56 * k + 0.05 * Math.sin(Math.PI * K.seg(t, 0.95, 1.35));
        b.x = -side * 0.35 * (1 - K.smooth(K.seg(t, 0.1, 0.8))); b.pitch = -0.22 * (1 - k) * K.seg(t, 0.6, 0.8); b.roll = 0.16 * Math.sin(t * 34) * sh; b.jaw = 0.75 * K.seg(t, 1.1, 1.3) * (1 - K.seg(t, 1.6, 1.85)); b.hx = -0.35 * b.jaw;
        P.heat = 2.6 - 1.6 * K.seg(t, 0.9, 1.9); P.eye = K.seg(t, 0.95, 1.15); P.wave = K.seg(t, 1.1, 1.7);
        ease = 26;
        if (t < 1.1) this.once('e' + Math.floor(t / 0.08), () => { const x = b.x + (Math.random() - 0.5) * 0.7; this.chips.burst(this.at(x, 0.03, 0.05), 2, 1.0); this.dust.burst(V(x, 0.04, 0.05), 6, 0.7, V(0, 0.4, 0), 0.9, 4); });
        if (t > 1.15) this.once('up', () => { this.ring.start(this.at(0, 0.03, 0), 2.0 * this.size, 0.55, true); this.dust.burst(V(0, 0.4, 0), 40, 1.5, null, 1.0, 5); });
      } else if (name === 'attack') {
        // A wave of light runs up the sail; five crystals lift off, take aim and fly.
        const up = K.smooth(K.seg(t, 0, 0.3)), back = K.smooth(K.seg(t, 1.75, 2.25)), a = up * (1 - back);
        b.yaw = K.lerp(this.turn, side * 0.5, a) + 0.03 * Math.sin(T); b.y = HEIGHT - 0.05 * a; b.pitch = 0.1 * a; b.hx = 0.12 * a; b.jaw = 0.15 + 0.1 * a; b.tail = K.lerp(b.tail, 0.4 * Math.sin(t * 20), a * 0.6); b.sail = 0.12 * a; b.splay = 0.4 * a;
        for (let i = 0; i < SHOTS.length; i++) {
          const j = t - (FIRE + i * GAP);
          if (t > LIFT + i * 0.05) this.once('l' + i, () => this.launch(i));
          if (j > 0) { const d = Math.exp(-11 * j); b.pitch -= 0.13 * d; b.y -= 0.025 * d; b.jaw += 0.5 * d; b.hx -= 0.3 * d; b.z -= 0.05 * d; }
        }
        P.wave = K.seg(t, 0.02, 0.5); P.heat = 1 + 1.5 * a * (1 - 0.6 * K.seg(t, 1.2, 1.6)); P.veil = 1 + 0.9 * K.seg(t, 0, 0.3) - 1.7 * K.seg(t, 0.35, 0.7) + 0.8 * K.seg(t, 1.8, 2.3);
        ease = 20;
      } else if (name === 'block') {
        // Swings its side round: the sail flares up into a wall of crystal, the head hides behind it.
        const k = K.smooth(K.seg(t, 0, 0.15)) * (1 - K.smooth(K.seg(t, 0.85, 1.15)));
        b.yaw = K.lerp(b.yaw, side * 1.5, k); b.y -= 0.07 * k; b.sail = 0.42 * k; b.bend = side * 0.55 * k; b.hx = 0.3 * k; b.roll = side * 0.16 * k; b.jaw *= 1 - k; b.splay = k; b.tail = side * -1.2 * k + b.tail * (1 - k); b.z = 0.06 * k;
        P.heat = 1 + 2 * k; P.veil = 1 + 2.2 * k; P.squint = 0.7 * k; P.wave = K.seg(t, 0, 0.4);
        ease = 20;
      } else if (name === 'hit') {
        const d = Math.exp(-5 * t);
        b.z = -0.15 * d; b.roll = -side * 0.3 * d + 0.12 * K.jiggle(t, 19, 5); b.pitch = -0.14 * d; b.hx = -0.55 * d; b.hz = 0.5 * K.jiggle(t, 13, 5); b.jaw = 0.95 * d; b.bend = 0.5 * K.jiggle(t, 11, 4); b.sail = 0.2 * K.jiggle(t, 28, 6); b.tail = 1.6 * K.jiggle(t, 12, 3) + b.tail * (1 - d);
        P.flash = Math.exp(-9 * t); P.heat = 1 + 1.3 * d; P.squint = d; P.veil = 1 - 0.7 * d;
        ease = 28;
      } else if (name === 'death') {
        // Its light flickers, the crystals burst one after another from tail to head, then the body follows.
        const k = K.smooth(K.seg(t, 0.25, 0.85));
        b.y = K.lerp(HEIGHT, 0.13, k); b.splay = 1.2 * k; b.roll = side * 0.24 * k; b.hx = 0.35 * k - 0.5 * K.seg(t, 0, 0.15) * (1 - K.seg(t, 0.2, 0.5)); b.jaw = 0.8 * (1 - K.seg(t, 0.4, 0.9)); b.hz = side * 0.3 * k; b.tail = side * 0.6; b.limp = k; b.bend = side * 0.25 * k;
        P.flash = Math.exp(-8 * t); P.squint = K.seg(t, 0.6, 1.0); P.eye = 1 - K.seg(t, 0.8, 1.2); P.veil = 1 - K.seg(t, 0.2, 0.5); P.dead = K.seg(t, 0.8, 1.6); P.heat = (1 + 1.5 * Math.max(0, Math.sin(t * 40)) * (1 - K.seg(t, 0.3, 0.8))) * (1 - 0.8 * P.dead);
        ease = 15;
        for (let i = 0; i < SAIL; i++) if (t > 0.65 + i * 0.06) this.once('c' + i, () => {
          const c = this.sail[i]; c.away = true; c.grow = 0;
          this.body.updateMatrix();
          const p = this.tmp.copy(c.m.position).addScaledVector(c.d, c.h * 0.5).applyMatrix4(this.body.matrix);
          this.chips.burst(p.clone().multiplyScalar(this.size), 4, 1.3); this.dust.burst(p, 8, 0.9, null, 0.8, 5);
        });
        if (t > 1.75) this.once('gone', () => {
          this.show(false);
          for (const z of [-0.35, 0, 0.35]) this.chips.burst(this.at(z * Math.sin(this.B.yaw), 0.12, z * Math.cos(this.B.yaw)), 16, 1.5);
          this.dust.burst(V(0, 0.15, 0), 60, 1.4, null, 1.2, 5);
          this.ring.start(this.at(0, 0.03, 0), 1.7 * this.size, 0.6, true);
          this.spirit.start(this.at(0, 0.05, 0), 0.5 * this.size);
        });
      }
      // The eyes stay on the player wherever the body points.
      b.hy = -b.yaw * (name === 'block' ? 0.55 : 0.8) + (name === 'idle' ? 0.12 * Math.sin(T * 0.42) : 0);
      const e = 1 - Math.exp(-dt * ease);
      for (const key in B) B[key] += (b[key] - B[key]) * e;
      this.apply(T, dt);
    }

    launch(i) {
      const q = this.shots[i], c = this.sail[q.n];
      this.body.updateMatrix();
      q.from.copy(c.m.position).applyMatrix4(this.body.matrix);
      q.d0.copy(c.d).applyEuler(this.body.rotation);
      q.hover.set((i - 2) * 0.17 * (i % 2 ? 1 : 1), 0.98 + 0.1 * Math.cos((i - 2) * 0.9), 0.12);
      q.on = true; q.t = 0; q.wait = FIRE + i * GAP - (LIFT + i * 0.05);
      q.m.scale.copy(c.m.scale); q.len = c.h * 0.8; q.r = c.r * 1.05;
      c.away = true; c.grow = 0;
      this.dust.burst(q.from, 8, 0.7, V(0, 0.6, 0), 0.6, 4);
    }

    flyShots(T, dt) {
      for (const q of this.shots) {
        q.m.visible = q.g.visible = q.on;
        if (!q.on) continue;
        q.t += dt;
        const lift = K.easeOutBack(K.seg(q.t, 0, q.wait * 0.6)), k = K.seg(q.t, q.wait, q.wait + FLY);
        const screen = this.aimScreen(q.nx, q.ny, q.to, q.nx * 0.5, 0.45 + q.ny, 1.35);
        q.p.lerpVectors(q.from, q.hover, lift); q.p.y += 0.012 * Math.sin(T * 9 + q.i);
        const aim = K.smooth(K.seg(q.t, q.wait * 0.3, q.wait * 0.9)), d = this.tmp2.subVectors(q.to, q.p), D = d.length();
        q.dir.copy(q.d0).lerp(d.divideScalar(D), aim).normalize();
        // Drawn back a little before it is let go.
        const pull = 0.1 * K.smooth(K.seg(q.t, q.wait * 0.75, q.wait));
        q.p.addScaledVector(d, k > 0 ? -0.1 * (1 - k) + D * (screen ? this.screenPace(D, k) : k * k) : -pull);
        q.m.quaternion.setFromUnitVectors(UP, q.dir);
        const s = screen ? K.lerp(1, 0.4, k) : 1;
        q.m.scale.set(q.r * s, q.len * s * (1 + 0.5 * Math.sin(Math.PI * k)), q.r * s);
        q.m.position.copy(q.p).addScaledVector(q.dir, -q.len * s * 0.5);
        q.m.rotateY(q.t * (2 + 20 * aim));
        q.g.position.copy(q.p); q.g.scale.setScalar(0.42 * s * (0.6 + 0.5 * aim)); q.g.material.opacity = 0.55 * lift;
        if (dt > 0 && k > 0 && k < 0.85) for (let i = 0; i < 3; i++) this.dust.emit(q.p, V((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, -0.3), 0.45, 4.5);
        if (k >= 1) {
          q.on = false; q.m.visible = q.g.visible = false;
          if (screen && this.opts.onScreenHit) this.opts.onScreenHit({ x: q.nx * 0.5 + 0.5, y: q.ny * 0.5 + 0.5, color: this.cA, power: 0.45, crack: false });
          else { const p = q.to.clone().multiplyScalar(this.size); this.chips.burst(p, 9, 1.6); this.ring.start(p, 0.8 * this.size, 0.35, false); this.dust.burst(q.to, 14, 1.4, null, 0.6, 5); }
        }
      }
    }

    apply(T, dt) {
      const B = this.B, P = this.P;
      this.rig.position.y = P.emerge * this.size;
      this.body.position.set(B.x, B.y, B.z);
      this.body.rotation.set(B.pitch, B.yaw, B.roll);

      // Spine: the tail swings behind, the middle bends, the neck turns with the head.
      const S = this.spine, bend = B.bend;
      let x = 0.03 * bend, y = -0.01, z = -0.3, a = 0.35 * bend;
      S[6].set(0.0, 0.0, -0.13); S[5].set(x, y, z);
      for (let i = 4; i >= 0; i--) {
        const n = 4 - i;
        a += 0.13 * B.tail * Math.sin(1.1 + n * 0.75) + 0.09 * Math.sin(T * 1.3 - n * 0.9) + 0.16 * bend;
        x -= Math.sin(a) * 0.17; z -= Math.cos(a) * 0.17; y -= [0.045, 0.075, 0.075, 0.045, 0.012][n] * (1 - 0.6 * B.limp) - (n > 2 ? 0.02 * Math.sin(T * 1.1 + n) : 0);
        S[i].set(x, y, z);
      }
      S[7].set(-0.05 * bend, 0.006, 0.05); S[8].set(-0.03 * bend, 0.004, 0.2); S[9].set(0.0, 0.018, 0.31);
      const ny = B.hy * 0.5, hx = B.hx;
      S[10].set(Math.sin(ny) * 0.07, 0.045 - 0.02 * hx, 0.31 + Math.cos(ny) * 0.075);
      S[11].set(Math.sin(ny) * 0.07 + Math.sin(B.hy) * 0.06, 0.075 - 0.05 * hx, 0.385 + Math.cos(B.hy) * 0.06);
      this.trunk.through(S, this.girth, UP);
      this.head.position.copy(S[11]);
      this.head.rotation.set(hx + 0.08, B.hy, B.hz);
      this.jaw.rotation.x = 0.62 * Math.max(0, B.jaw);
      this.tongue.position.z = 0.13 + 0.09 * P.lick; this.tongue.position.y = 0.004 + 0.012 * P.lick;

      // Sail: the crystals follow the bend of the back; a wave of light can run along it.
      const vp = this.veilPos.array;
      this.sail.forEach((c, i) => {
        if (!c.away || this.anim !== 'death') { if (c.grow < 1 && !this.shots.some(q => q.n === i && q.on) && this.anim !== 'death') { c.away = false; c.grow = Math.min(1, c.grow + dt * 1.9); } }
        const g = K.easeOutBack(c.grow), w = P.wave >= 0 && P.wave < 1 ? Math.exp(-Math.pow((c.u - P.wave * 1.3 + 0.15) * 6, 2)) : 0, h = c.h * g * (1 + B.sail * (0.7 + 0.5 * Math.sin(c.u * Math.PI)) + 0.16 * w);
        const bx = -0.05 * bend * Math.cos(c.z * 5);
        c.m.visible = g > 0.02;
        c.m.position.set(bx, c.y - 0.02, c.z);
        this.tmp.copy(c.d); this.tmp.x += 0.12 * Math.sin(T * 0.8 + i * 0.4) * 0.3 - B.roll * 0.4; this.tmp.z *= 1 + 0.5 * B.sail;
        c.m.quaternion.setFromUnitVectors(UP, this.tmp.normalize());
        c.m.scale.set(c.r * 0.8 * Math.min(1, 0.3 + g), Math.max(0.001, h), c.r * 1.25 * Math.min(1, 0.3 + g));
        const o = i * 6, top = c.h * (1 + B.sail) * 0.84 * (0.35 + 0.65 * Math.min(1, g));
        vp[o] = bx; vp[o + 1] = c.y; vp[o + 2] = c.z; vp[o + 3] = bx + this.tmp.x * top; vp[o + 4] = c.y + this.tmp.y * top; vp[o + 5] = c.z + this.tmp.z * top;
      });
      this.veilPos.needsUpdate = true;
      for (const s of this.small) { s.m.scale.y = s.h * (1 + 1.2 * B.sail) * (1 - 0.95 * K.seg(P.dead, s.z + 0.3, s.z + 0.6)); s.m.position.x = s.x - 0.05 * bend * Math.cos(s.z * 5); }

      this.walker.update(dt, B.x, B.z, B.yaw);
      this.body.updateMatrix();
      this.legs.forEach((l, i) => {
        const f = this.walker.feet[i], p = l.pts;
        p[0].copy(l.hip).multiplyScalar(0.5); p[0].y = l.hip.y + 0.01; p[0].z = l.hip.z; p[0].applyMatrix4(this.body.matrix);
        p[1].copy(l.hip).applyMatrix4(this.body.matrix);
        l.c.copy(f.p); const out = 0.1 * B.splay; l.c.x += (l.s * Math.cos(B.yaw)) * out; l.c.z -= l.s * Math.sin(B.yaw) * out;
        l.foot.position.copy(l.c); l.foot.rotation.y = B.yaw + l.s * (0.35 + 0.3 * B.splay);
        p[4].copy(l.c); p[4].y += 0.022;
        const pole = this.tmp.copy(l.pole).applyAxisAngle(UP, B.yaw);
        M.knee(p[2], p[1], p[4], 0.2, 0.2, pole);
        p[3].lerpVectors(p[2], p[4], 0.6); p[3].addScaledVector(pole.normalize(), 0.012);
        l.tube.through(p, this.legSize, this.tmp2.set(Math.sin(B.yaw), 0.3, Math.cos(B.yaw)));
      });

      this.flyShots(T, dt);

      let open = 1;
      const bt = this.time - this.blinkAt;
      if (bt > 0) { open = bt < 0.2 ? Math.abs(Math.cos(bt / 0.2 * Math.PI)) : 1; if (bt > 0.2) this.blinkAt = this.time + 2.5 + Math.random() * 4; }
      open = Math.min(open, 1 - 0.75 * P.squint);
      for (const l of this.lids) l.rotation.x = K.lerp(1.45, -0.5, open);
      const pulse = 0.88 + 0.12 * Math.sin(T * 1.9);
      this.crystalMats.forEach((m, i) => { m.userData.u.uHeat.value = P.heat * (0.9 + 0.1 * Math.sin(T * 2.3 + i * 2)); m.userData.u.uFlash.value.setScalar(0.5 * P.flash); });
      this.skinMat.userData.u.uHeat.value = P.heat * pulse * (1 - P.dead);
      for (const m of [this.skinMat, this.headMat]) m.userData.u.uFlash.value.setRGB(0.7 * P.flash, 0.8 * P.flash, P.flash);
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(Math.max(0.02, P.eye));
      this.eyeGlow.material.opacity = 0.22 * P.eye * open;
      this.veilMat.uniforms.uTime.value = T; this.veilMat.uniforms.uA.value = Math.max(0, 0.62 * P.veil * pulse);
      this.halo.material.opacity = K.clamp(0.16 * P.heat * Math.min(1.2, P.veil + 0.3) * pulse, 0, 0.6);
      if (dt > 0 && this.body.visible && Math.random() < dt * 12 * P.heat) {
        const c = this.sail[Math.floor(Math.random() * SAIL)];
        if (c.grow > 0.8) this.dust.emit(this.tmp.copy(c.m.position).addScaledVector(c.d, c.h * (0.3 + 0.7 * Math.random())).applyMatrix4(this.body.matrix), V((Math.random() - 0.5) * 0.1, 0.12, (Math.random() - 0.5) * 0.1), 1.2, 3);
      }
      const here = this.body.visible ? K.clamp(1 + P.emerge * 1.2, 0, 1) : 0;
      this.shadow.position.set(B.x * this.size, 0.008, B.z * this.size); this.shadow.material.opacity = 0.8 * here;
      this.puddle.position.set(B.x * this.size, 0.012, B.z * this.size); this.puddle.material.opacity = K.clamp(0.13 * P.heat, 0, 0.5) * (this.body.visible ? 1 : 0);
    }

    tapCenter() { return this.group.localToWorld(this.at(this.B.x, this.B.y + 0.12, this.B.z)); }
  }
  CrystalLizard.DURATIONS = { appear: 2.0, attack: 2.4, block: 1.25, hit: 0.8, death: 2.6 };
  CrystalLizard.prototype.tapRadius = 0.5;

  M.register({
    id: 'lizard', name: 'Crystal Lizard', biome: 'crystal', group: [1, 2], cls: CrystalLizard,
    eyes: { color: '#a8e0ff', r: 0.034, gap: 0.16, low: 0.42, high: 0.6 },
  });
})(typeof window !== 'undefined' ? window : globalThis);
