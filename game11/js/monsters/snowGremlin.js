/* Rogue Dice Caves — Snow Gremlin (GDD 8.1, 14.3 monster 14).
 * A little furry thing with a head too big, eyes too round, a smile too wide and hands that nearly touch the floor.
 * Sweet from afar; then it tilts its head and grins. It fights with snowballs, and giggles about it.
 * Main challenge: real-looking fur on a phone (thin shells of it, see furGeometry in monsterKit.js) and a face
 * that can be cute and wrong at once: the smile is drawn anew every frame, tooth by tooth. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const SIDES = [-1, 1], UP = V(0, 1, 0), TAU = Math.PI * 2;
  const R = { x: 0.205, y: 0.178, z: 0.182 };   // the head
  const HIP = 0.17, LET_GO = 0.76, FLY = 0.2;   // height of the hips; when the snowball leaves the hand, how long it flies
  const TOP = 11, LOW = 9, LIPS = 21;           // teeth and points of the smile

  // Blue fur with frosted tips; a bare slate face with dark rings around the eyes.
  const FUR = `
    void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
      float n = rdcNoise(p * 14.0), n2 = rdcNoise(p * 5.0 + 4.0);
      vec3 deep = col * vec3(0.42, 0.45, 0.62), tip = mix(col, vec3(0.86, 0.93, 1.0), 0.72);
      vec3 fur = mix(deep, tip, vLayer * vLayer * (0.65 + 0.5 * n2)) * (0.85 + 0.3 * n);
      vec3 face = vec3(0.30, 0.37, 0.56) * (0.85 + 0.3 * n);
      float ring = smoothstep(0.105, 0.06, length(vec2(abs(p.x) - 0.078, p.y - 0.022)));
      face = mix(face, vec3(0.09, 0.09, 0.2), ring * 0.8);
      face = mix(face, vec3(0.62, 0.36, 0.55), 0.55 * smoothstep(0.05, 0.015, length(vec2(abs(p.x) - 0.135, p.y + 0.05))));   // rosy cheeks
      col = mix(fur, face, s.x); rough = mix(0.85, 0.5, s.x);
      glow = col * 0.10;
    }`;
  const SKIN = `
    void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
      float n = rdcNoise(p * 40.0); h = 0.0015 * n; col *= 0.8 + 0.35 * n; rough = 0.55; glow = col * 0.10;
    }`;
  const EAR = `
    void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
      float inner = smoothstep(-0.25, -0.6, sin(s.y)) * smoothstep(1.0, 0.8, s.z), n = rdcNoise(p * 40.0), vein = pow(0.5 + 0.5 * sin(s.z * 26.0 + abs(cos(s.y)) * 9.0), 6.0);
      col = mix(col * (0.75 + 0.4 * n), vec3(0.62, 0.38, 0.60) * (1.0 - 0.25 * vein), inner); rough = 0.6; glow = col * mix(0.10, 0.22, inner);
      col = mix(col, vec3(0.80, 0.90, 1.0), smoothstep(0.75, 1.0, s.z) * 0.6);
    }`;
  const SNOW = `
    void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
      float n = rdcNoise(p * 4.0), g = rdcNoise(p * 38.0); h = 0.0045 * n + 0.0007 * g; rough = 0.9;
      col *= 0.82 + 0.25 * n; float sp = step(0.93, h3(floor(p * 90.0))); glow = vec3(0.10, 0.16, 0.24) * (0.7 + 0.5 * n) + sp * vec3(0.5) * (0.5 + 0.5 * sin(uTime * 3.0 + 40.0 * g));
    }`;

  class SnowGremlin extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const white = new THREE.Color('#ffffff'), ice = this.ice = new THREE.Color('#d6ecff'), n = K.hash(this.phase * 2.3);
      this.size = 1.12 + 0.14 * n;
      this.rig = new THREE.Group(); this.rig.scale.setScalar(this.size); this.group.add(this.rig);
      this.body = new THREE.Group(); this.body.rotation.order = 'YXZ'; this.rig.add(this.body);

      // Every gremlin has its own shade between blue and lilac.
      const furC = new THREE.Color().setHSL(0.615 + 0.075 * n, 0.52, 0.56), skinC = new THREE.Color('#4c5f90'), rim = new THREE.Color('#9fc8ff').multiplyScalar(0.32);
      const mat = (key, glsl, o) => M.skinMaterial(this, Object.assign({ color: furC, roughness: 0.8, rim, envMap: opts.envMap, env: 0.3, key, glsl }, o));
      const layers = { low: 5, medium: 7 }[opts.quality] || 11;
      this.furMat = mat('gremfur', FUR, { fur: { len: 0.05, layers, freq: 105 } });
      this.skinMat = mat('gremskin', SKIN, { color: skinC }); this.earMat = mat('gremear', EAR); this.snowMat = mat('gremsnow', SNOW, { color: '#eef6ff', rim: new THREE.Color('#bfe0ff').multiplyScalar(0.25) });
      this.mats = [this.furMat, this.skinMat, this.earMat];
      const sph = this.own(new THREE.SphereGeometry(1, 16, 11)), cone = this.own(new THREE.ConeGeometry(1, 1, 7)); cone.translate(0, 0.5, 0);
      const plain = this.own(M.addSkin(new THREE.SphereGeometry(1, 10, 8), () => [0, 0, 0]));
      const put = (parent, geom, m, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(geom, m); o.position.set(x, y, z); o.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz); parent.add(o); return o; };
      const furry = (parent, geom, skin, few) => { const o = new THREE.Mesh(M.furGeometry(this, this.own(M.addSkin(geom, skin)), few ? layers >> 1 : layers), this.furMat); o.frustumCulled = false; parent.add(o); return o; };

      // A pear of a body.
      const tg = new THREE.SphereGeometry(1, 18, 12), tp = tg.attributes.position;
      for (let i = 0; i < tp.count; i++) { const y = tp.getY(i), w = 1 - 0.28 * y; tp.setXYZ(i, tp.getX(i) * 0.128 * w, y * 0.148, tp.getZ(i) * 0.115 * w); }
      tg.computeVertexNormals();
      this.torso = furry(this.body, tg, () => [0, 0, 1]); this.torso.position.y = 0.12;

      // The head: short fur around a bare face, long fur at the back and on top.
      this.head = new THREE.Group(); this.head.rotation.order = 'YXZ'; this.body.add(this.head);
      const hg = new THREE.SphereGeometry(1, 28, 20), hp = hg.attributes.position;
      for (let i = 0; i < hp.count; i++) hp.setXYZ(i, hp.getX(i) * R.x, hp.getY(i) * R.y, hp.getZ(i) * R.z);
      hg.computeVertexNormals();
      furry(this.head, hg, (x, y, z) => {
        const d = Math.hypot(x / 0.172, (y + 0.018) / (y > -0.018 ? 0.115 : 0.135)), face = z > 0 ? 1 - K.smooth(K.seg(d, 0.82, 1.08)) : 0;
        return [face, 0, (1 - face) * (0.55 + 0.45 * K.smooth(K.seg(d, 1.0, 1.7))) * (z < 0 ? 1.1 : 1)];
      });
      // Tufts: on top, and one on each cheek.
      for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.3; const c = put(this.head, plain, this.earMat, Math.sin(a) * 0.05, R.y * 0.98 - 0.02 * Math.abs(i - 3) * 0.4, -0.01 - 0.012 * (i % 2), 0.011, 0.075 - 0.008 * Math.abs(i - 3), 0.011); c.quaternion.setFromUnitVectors(UP, V(Math.sin(a) * 1.3, 1, i % 2 ? -0.55 : 0.1).normalize()); }

      // Ears: long, pointed, thin enough to let light through.
      this.ears = SIDES.map(s => {
        const g = new THREE.Group(); g.position.set(s * R.x * 0.84, 0.045, -0.02); this.head.add(g);
        const t = new M.Tube(this, this.earMat, 18, 14, g, 1), tip = new M.Tube(this, this.earMat, 2, 3, g, 1); tip.mesh.visible = false;
        return { s, g, t, a: 0, v: 0, pts: [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)] };
      });
      this.earSize = [[0.03, 0.014], [0.064, 0.013], [0.066, 0.01], [0.038, 0.007], [0.002, 0.002]];
      // Two stubs of ice for horns.
      const cg = M.crystalGeometry(this), cm = this.iceMat = M.crystalMaterial(this, new THREE.Color('#7cc4ff'), white, opts.envMap);
      for (const s of SIDES) { const h = put(this.head, cg, cm, s * 0.088, R.y * 0.8, 0.045, 0.019, 0.085, 0.019); h.quaternion.setFromUnitVectors(UP, V(s * 0.45, 1, 0.12).normalize()); }

      // Eyes: far too big, wet, with a light in them.
      this.eyeBase = new THREE.Color('#ffd34d').lerp(white, 0.08).multiplyScalar(1.5);
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() }));
      const orange = this.irisMat = this.own(new THREE.MeshBasicMaterial({ color: '#e06a10' })), dark = this.own(new THREE.MeshBasicMaterial({ color: '#0a0714' })), shine = this.own(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      const lidG = this.own(M.addSkin(new THREE.SphereGeometry(1, 18, 9, 0, TAU, 0, Math.PI / 2), () => [0, 0, 0]));
      this.eyes = SIDES.map(s => {
        const e = new THREE.Group(); e.position.set(s * 0.078, 0.022, 0.132); e.rotation.set(-0.06, s * 0.3, 0); this.head.add(e);
        put(e, sph, this.eyeMat, 0, 0, 0, 0.06, 0.063, 0.05);
        const look = new THREE.Group(); e.add(look);
        const iris = put(look, sph, orange, 0, 0, 0.0365, 0.034, 0.036, 0.016), pupil = put(look, sph, dark, 0, 0, 0.046, 0.017, 0.022, 0.0085);
        put(look, sph, shine, 0.014, 0.018, 0.0495, 0.0075, 0.0085, 0.004); put(look, sph, shine, -0.012, -0.014, 0.051, 0.0035, 0.004, 0.002);
        const lids = new THREE.Group(); lids.scale.set(0.0645, 0.0675, 0.0595); e.add(lids);   // turned first, flattened after: so they never cut into the eye
        const up = put(lids, lidG, this.skinMat, 0, 0, 0, 1), dn = put(lids, lidG, this.skinMat, 0, 0, 0, 0.99);
        return { s, e, look, iris, pupil, up, dn };
      });
      this.eyeGlow = M.glowSprite(this, new THREE.Color('#ffc850'), 0.42, 0.16); this.eyeGlow.position.set(0, 0.02, 0.2); this.head.add(this.eyeGlow);
      put(this.head, plain, this.skinMat, 0, -0.022, 0.183, 0.014, 0.01, 0.012);   // a button of a nose
      for (const s of SIDES) put(this.head, sph, dark, s * 0.0055, -0.024, 0.193, 0.0026, 0.003, 0.002);

      // The smile: a dark gap between two curves, and teeth like needles of ice.
      const mg = this.own(new THREE.BufferGeometry()), mi = [];
      this.lips = new THREE.BufferAttribute(new Float32Array(LIPS * 9), 3).setUsage(THREE.DynamicDrawUsage); mg.setAttribute('position', this.lips);
      for (let i = 1; i < LIPS; i++) for (let r = 0; r < 2; r++) { const a = i * 3 - 3 + r, b = i * 3 + r; mi.push(a, a + 1, b, b, a + 1, b + 1); }
      mg.setIndex(mi);
      const mouth = new THREE.Mesh(mg, this.own(new THREE.MeshBasicMaterial({ color: '#1c0a24', side: THREE.DoubleSide }))); mouth.frustumCulled = false; this.head.add(mouth);
      const tooth = this.own(new THREE.MeshStandardMaterial({ color: '#f2faff', emissive: '#a8c8f0', emissiveIntensity: 0.4, roughness: 0.2 }));
      this.teeth = new THREE.InstancedMesh(cone, tooth, TOP + LOW); this.teeth.frustumCulled = false; this.head.add(this.teeth); this.fx.push({ update() {}, dispose: () => this.teeth.dispose() });
      this.one = new THREE.Object3D();

      // Arms: thin, long, with big clawed hands. Legs: short, on flat feet.
      const claw = this.own(new THREE.MeshStandardMaterial({ color: '#dff0ff', emissive: '#6a90c8', emissiveIntensity: 0.3, roughness: 0.2 }));
      this.arms = SIDES.map(s => {
        const hand = new THREE.Group(); this.rig.add(hand);
        put(hand, plain, this.skinMat, 0, -0.012, 0, 0.03, 0.034, 0.02);
        const fingers = [-1.1, -0.35, 0.3, 0.95].map((a, i) => { const g = new THREE.Group(); g.position.set(Math.sin(a) * 0.022, -0.026, 0); g.rotation.z = a * 0.55; hand.add(g);
          put(g, plain, this.skinMat, 0, -0.02, 0, 0.0095, 0.028, 0.0095); const j = new THREE.Group(); j.position.y = -0.042; g.add(j); put(j, plain, this.skinMat, 0, -0.014, 0, 0.0085, 0.02, 0.0085); const c = put(j, cone, claw, 0, -0.028, 0, 0.0065, 0.034, 0.0065); c.rotation.x = Math.PI - 0.25; return { g, j, i }; });
        return { s, hand, fingers, t: new M.Tube(this, this.skinMat, 16, 9, this.rig, 0.4), sh: V(0, 0, 0), el: V(0, 0, 0), h: V(0, 0, 0), pts: [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)], cuff: furry(this.rig, new THREE.SphereGeometry(0.032, 10, 8), () => [0, 0, 0.75], true) };
      });
      this.legs = SIDES.map(s => {
        const foot = new THREE.Group(); this.rig.add(foot);
        put(foot, plain, this.skinMat, 0, 0.022, 0.022, 0.042, 0.026, 0.066);
        for (let i = -1; i < 2; i++) { put(foot, plain, this.skinMat, i * 0.024, 0.018, 0.078, 0.016, 0.016, 0.022); const c = put(foot, cone, claw, i * 0.026, 0.015, 0.094, 0.007, 0.028, 0.007); c.rotation.x = Math.PI / 2 + 0.2; }
        return { s, foot, leg: furry(this.rig, new THREE.SphereGeometry(0.052, 12, 9), () => [0, 0, 0.7], true) };
      });
      this.walker = new M.Walker(this, SIDES.map((s, i) => ({ x: s * 0.075, z: 0.01, pair: i })), { reach: 0.07, time: 0.15, lift: 0.05 });

      // Snow: the ball in its hand, the one in the air, the wall it hides behind.
      const lump = this.own(M.addSkin(new THREE.SphereGeometry(1, 22, 15), () => [0, 0, 0]));
      this.ball = put(this.rig, lump, this.snowMat, 0, 0, 0, 0.07); this.ball.visible = false;
      this.shot = { on: false, t: 0, from: V(0, 0, 0), to: V(0, 0, 0), nx: (K.hash(this.phase * 5) - 0.5) * 0.3, ny: 0.02 };
      this.wall = new THREE.Group(); this.rig.add(this.wall);
      [[-0.23, 0.05, 0.1], [0.0, 0.06, 0.13], [0.22, 0.05, 0.11], [-0.115, 0.17, 0.095], [0.11, 0.175, 0.1], [0, 0.265, 0.075], [-0.33, 0.03, 0.06], [0.32, 0.03, 0.065]].forEach(([x, y, r], i) => { const b = put(this.wall, lump, this.snowMat, x, y, 0.02 * (i % 3), r * 1.1, r * 0.95, r * 0.85); b.rotation.set(i, i * 2, i * 3); b.userData.y = y; });
      this.mound = put(this.rig, lump, this.snowMat, 0, 0, 0.02, 0.3, 0.16, 0.26);

      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 0.72 * this.size);
      this.flakes = new M.Sparks(this, ice.clone().multiplyScalar(0.75), 170, { buoy: -0.55, drag: 1.5, flicker: 0.2, parent: this.rig });
      this.chunks = new M.Droplets(this, new THREE.Color('#dcecff'), 70, true);
      this.spirit = new M.SpiritBurst(this, ice, 140);
      this.ring = new M.Ring(this, ice);
      this.fx.push(this.flakes, this.chunks, this.spirit, this.ring);

      this.B = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, squash: 0, hx: 0, hy: 0, hz: 0, grin: 0.5, gape: 0.2, ear: 0,
        lx: -0.2, ly: 0.1, lz: 0.06, rx: 0.2, ry: 0.1, rz: 0.06, curl: 0.3, wide: 0, wall: 0, mound: 0 };
      this.P = {}; this.fired = {}; this.tmp = V(0, 0, 0); this.tmp2 = V(0, 0, 0); this.q = new THREE.Quaternion();
      this.blinkAt = 1 + 3 * K.hash(this.phase); this.quirkAt = this.phase % 3; this.quirk = 0;
      this.play('idle');
      this.update(0);
      this.walker.place(0, 0, 0);
      this.update(0);
    }

    show(on) {
      this.body.visible = on;
      for (const a of this.arms) a.hand.visible = a.t.mesh.visible = a.cuff.visible = on;
      for (const l of this.legs) l.foot.visible = l.leg.visible = on;
    }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = alive;
      this.show(true);
      this.shot.on = false; this.ball.visible = false; this.P.hold = 0;
      if (name === 'appear') { Object.assign(this.B, { y: -0.75, mound: 0, wall: 0 }); this.walker.place(0, 0, 0); }
      if (name === 'hit') { this.chunks.burst(this.at(0, 0.4, 0.12), 12, 1.4, V(0, 0.2, 0.2)); this.flakes.burst(V(0, 0.45, 0.15), 30, 1.2, null, 0.9, 4); }
      if (name === 'block') this.flakes.burst(V(0, 0.08, 0.35), 40, 1.3, V(0, 0.8, 0), 0.9, 4.5);
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, P = this.P, B = this.B, br = Math.sin(T * 2.3);
      // From time to time it cocks its head in one sudden move, and the smile grows.
      if (this.time > this.quirkAt) { this.quirkAt = this.time + 1.6 + 2.6 * Math.random(); this.quirk = this.quirk ? 0 : (Math.random() < 0.5 ? -1 : 1); }
      const q = this.quirk, fid = Math.sin(T * 5.1) * Math.max(0, Math.sin(T * 0.7));
      P.flash = 0; P.eye = 1; P.squint = 0; P.pupil = 1; P.look = true; P.hold = 0; P.blue = 0; P.ruffle = 0.12 * Math.sin(T * 1.7);
      const b = { x: 0.02 * Math.sin(T * 0.8), y: 0.008 * br, z: 0, yaw: 0.1 * Math.sin(T * 0.5), pitch: 0.12, roll: 0.05 * Math.sin(T * 0.8), squash: 0.03 * br, hx: -0.14 + 0.03 * br, hy: 0.12 * Math.sin(T * 0.43), hz: 0.42 * q, grin: 0.55 + 0.45 * Math.abs(q), gape: 0.22 + 0.25 * Math.abs(q), ear: 0.08 * Math.sin(T * 1.1) + 0.12 * q,
        lx: -0.2, ly: 0.115 + 0.01 * br, lz: 0.1 + 0.03 * fid, rx: 0.2, ry: 0.115 - 0.01 * br, rz: 0.1 - 0.03 * fid, curl: 0.35 + 0.25 * fid, wide: 0.25 * Math.abs(q), wall: 0, mound: 0 };
      let ease = 13;
      if (name === 'appear') {
        // A heap of snow grows and trembles; two eyes open in it; out it jumps and shakes itself like a wet dog.
        const j = K.seg(t, 0.72, 1.12), sh = K.seg(t, 1.2, 1.28) * (1 - K.seg(t, 1.62, 1.78));
        b.mound = K.easeOutBack(K.seg(t, 0, 0.35)) * (1 - K.seg(t, 0.72, 0.8)); b.y = t < 0.72 ? -0.42 + 0.15 * K.smooth(K.seg(t, 0.38, 0.55)) : -0.27 * (1 - K.seg(j, 0, 0.2)) + 0.42 * Math.sin(Math.PI * j);
        b.squash = -0.2 * Math.sin(Math.PI * j) + 0.3 * K.seg(t, 1.08, 1.13) * (1 - K.seg(t, 1.13, 1.3)); b.hz = 0.38 * Math.sin(t * 42) * sh; b.yaw = 0.2 * Math.sin(t * 42 + 1) * sh; b.ear = 0.7 * Math.sin(t * 42 - 1) * sh + (j > 0 && j < 1 ? 0.6 : 0);
        b.lx = -0.2 - 0.12 * Math.sin(Math.PI * j); b.rx = -b.lx; b.ly = b.ry = 0.115 + 0.45 * Math.sin(Math.PI * j) + (t < 0.72 ? 0.1 : 0); b.grin = K.seg(t, 1.0, 1.2); b.gape = 0.9 * Math.sin(Math.PI * j) + 0.25; b.wide = 1 - K.seg(t, 1.5, 1.8);
        P.eye = K.seg(t, 0.42, 0.5); P.squint = sh; P.ruffle = 0.9 * Math.sin(t * 42) * sh;
        ease = 40;
        if (t < 0.72 && t > 0.1) this.once('m' + Math.floor(t / 0.09), () => { this.chunks.burst(this.at((Math.random() - 0.5) * 0.35, 0.1, 0.1), 1, 0.8); this.flakes.burst(V((Math.random() - 0.5) * 0.4, 0.12, 0.1), 5, 0.5, V(0, 0.4, 0), 0.7, 4); });
        if (t > 0.73) this.once('pop', () => { this.chunks.burst(this.at(0, 0.15, 0.05), 20, 1.9, V(0, 0.8, 0)); this.flakes.burst(V(0, 0.2, 0.05), 45, 1.7, V(0, 0.8, 0), 1.0, 4.5); });
        if (sh > 0.5) this.once('k' + Math.floor(t / 0.05), () => this.flakes.burst(V(0, 0.45, 0), 9, 1.5, null, 0.7, 3.5));
      } else if (name === 'attack') {
        // Scoops up snow, pats it into a ball, winds up with one leg in the air, and lets go.
        const down = K.smooth(K.seg(t, 0, 0.16)) * (1 - K.smooth(K.seg(t, 0.2, 0.36))), pat = K.seg(t, 0.28, 0.36) * (1 - K.smooth(K.seg(t, 0.5, 0.58))), wind = K.smooth(K.seg(t, 0.5, 0.7)) * (1 - K.seg(t, 0.7, LET_GO)), go = K.seg(t, 0.7, LET_GO), end = K.smooth(K.seg(t, 0.95, 1.3)), f = go * (1 - end), calm = 1 - K.seg(t, 0, 0.1) * (1 - end);
        const tap = Math.abs(Math.sin((t - 0.3) * 26)) * 0.035, mix = (k, v, w) => { b[k] = K.lerp(b[k], v, w); };
        for (const k of ['hy', 'hz', 'yaw', 'roll']) b[k] *= calm;
        b.y += -0.09 * down + 0.03 * wind; b.pitch += 0.55 * down - 0.4 * wind + 0.42 * f; b.yaw += -0.75 * wind + 0.5 * f; b.hx += -0.35 * down + 0.1 * wind - 0.4 * f; b.hy += 0.65 * wind - 0.45 * f; b.z = -0.05 * wind + 0.09 * f; b.squash += 0.14 * down - 0.1 * wind + 0.12 * f;
        mix('lx', -0.05, down); mix('ly', 0.02, down); mix('lz', 0.24, down); mix('rx', 0.07, down); mix('ry', 0.02, down); mix('rz', 0.24, down);
        mix('lx', -0.035 - tap, pat); mix('ly', 0.27, pat); mix('lz', 0.2, pat); mix('rx', 0.045 + tap, pat); mix('ry', 0.27, pat); mix('rz', 0.2, pat);
        mix('rx', 0.3, wind); mix('ry', 0.5, wind); mix('rz', -0.17, wind); mix('lx', -0.2, wind); mix('ly', 0.36, wind); mix('lz', 0.22, wind);
        mix('rx', 0.02, f); mix('ry', 0.2, f); mix('rz', 0.34, f); mix('lx', -0.3, f); mix('ly', 0.26, f); mix('lz', -0.12, f);
        b.curl = K.lerp(0.35, f > 0.3 ? 0.0 : 0.75, Math.max(down, pat, wind, f)); b.grin = 1; b.gape = 0.3 + 0.3 * pat + 0.8 * f + 0.35 * end * Math.abs(Math.sin(t * 22)) * (1 - K.seg(t, 1.4, 1.6)); b.wide = 0.3 + 0.6 * wind; b.ear += -0.45 * wind + 0.5 * f;
        P.squint = 0.2 * Math.max(pat, wind); P.pupil = 1 - 0.4 * wind; P.hold = t < LET_GO ? K.seg(t, 0.18, 0.5) : 0; P.lift = wind;
        ease = 32;
        if (t > 0.17) this.once('scoop', () => { this.flakes.burst(V(0, 0.05, 0.28), 20, 0.9, V(0, 0.8, 0), 0.7, 4); this.chunks.burst(this.at(0, 0.05, 0.28), 5, 1.0); });
        if (pat > 0.6) this.once('pat' + Math.floor(t / 0.06), () => this.flakes.burst(this.ball.position, 4, 0.5, null, 0.5, 3.5));
        if (t >= LET_GO) this.once('throw', () => { const s = this.shot; s.on = true; s.t = 0; s.from.copy(this.ball.position); this.flakes.burst(s.from, 10, 0.9, V(0, 0, 0.6), 0.6, 4); });
        b.y += 0.03 * Math.abs(Math.sin(t * 11)) * end * (1 - K.seg(t, 1.4, 1.6));   // hops with joy
      } else if (name === 'block') {
        // Snow shoots up into a wall; it ducks behind it and peeks over the top.
        const k = K.smooth(K.seg(t, 0, 0.12)) * (1 - K.smooth(K.seg(t, 0.9, 1.15))), peek = K.seg(t, 0.5, 0.6) * (1 - K.seg(t, 0.85, 0.95));
        b.wall = k; b.y -= 0.1 * k - 0.09 * peek; b.squash += 0.16 * k; b.z = -0.1 * k; b.ear -= 0.75 * k - 0.6 * peek; b.lx = K.lerp(b.lx, -0.13, k); b.rx = K.lerp(b.rx, 0.13, k); b.ly = b.ry = K.lerp(0.115, 0.36, k); b.lz = b.rz = K.lerp(0.1, 0.17, k); b.curl = 0.35 + 0.4 * k; b.wide = 0.8 * peek; b.grin *= 1 - 0.6 * k; b.hz *= 1 - k; b.hz += 0.2 * peek;
        P.squint = 0.7 * k * (1 - peek);
        ease = 30;
        if (t > 0.95) this.once('fall', () => { this.chunks.burst(this.at(0, 0.18, 0.3), 14, 1.0); this.flakes.burst(V(0, 0.15, 0.3), 26, 0.9, null, 0.8, 4); });
      } else if (name === 'hit') {
        const d = Math.exp(-4.6 * t), s = this.side || (this.side = 1);
        b.z = -0.2 * d; b.pitch = 0.12 - 0.85 * d; b.roll = 0.5 * s * d * Math.cos(t * 7); b.y = 0.12 * Math.sin(Math.PI * K.seg(t, 0, 0.3)); b.hz = 0.7 * K.jiggle(t, 14, 4); b.hx = -0.5 * d; b.ear = 1.0 * K.jiggle(t, 13, 3.5); b.lx = -0.2 - 0.14 * d; b.rx = 0.2 + 0.14 * d; b.ly = 0.115 + 0.4 * d; b.ry = 0.115 + 0.32 * d; b.grin = 0.55 - 1.4 * d; b.gape = 0.2 + 0.8 * d; b.curl = 0; b.wide = 0;
        P.flash = Math.exp(-9 * t); P.squint = K.seg(d, 0.15, 0.5); P.ruffle = d;
        ease = 28;
      } else if (name === 'death') {
        // Its smile turns over; frost climbs over the fur; it stands there frozen for a moment and falls apart into snow.
        const k = K.smooth(K.seg(t, 0.15, 0.6)), sh = K.seg(t, 0.75, 0.9) * (1 - K.seg(t, 1.25, 1.3));
        b.grin = 0.5 - 1.5 * k; b.gape = 0.25 + 0.3 * k; b.hx = -0.25 * k; b.hz = 0.25 * k; b.ear = -0.8 * k; b.wide = 1; b.pitch = 0.12 - 0.25 * k; b.lx = -0.26; b.rx = 0.26; b.ly = 0.115 + 0.3 * k; b.ry = 0.115 + 0.24 * k; b.lz = b.rz = 0.2; b.curl = 0.5; b.x = 0.012 * Math.sin(t * 70) * sh; b.yaw = 0; b.roll = 0; b.y = 0;
        P.flash = Math.exp(-8 * t); P.blue = K.smooth(K.seg(t, 0.35, 1.0)); P.pupil = 1 - 0.55 * k; P.eye = 1 - 0.75 * K.seg(t, 0.7, 1.1); P.look = false;
        ease = K.lerp(16, 3, K.seg(t, 0.5, 0.9)) + 30 * sh;
        if (t > 0.35 && t < 1.2) this.once('f' + Math.floor(t / 0.06), () => { const a = Math.random() * TAU; this.flakes.burst(V(Math.cos(a) * 0.2, 0.7 * K.seg(t, 0.35, 1.1), Math.sin(a) * 0.2), 4, 0.4, null, 0.8, 4); });
        if (t > 1.3) this.once('gone', () => {
          this.show(false);
          for (const [y, m] of [[0.12, 16], [0.3, 16], [0.52, 24]]) this.chunks.burst(this.at(0, y, 0.02), m, 1.3);
          this.flakes.burst(V(0, 0.35, 0), 90, 1.4, null, 1.4, 5);
          this.spirit.start(this.at(0, 0.08, 0), 0.4 * this.size); this.ring.start(this.at(0, 0.03, 0), 1.2 * this.size, 0.55, true);
        });
        if (t > 1.3) b.mound = 0.62 * K.seg(t, 1.3, 1.36) * (1 - K.smooth(K.seg(t, 1.9, 2.4)));
        if (t > 1.3) ease = 24;
      }
      const e = 1 - Math.exp(-dt * ease);
      for (const key in B) B[key] += (b[key] - B[key]) * e;
      this.apply(T, dt);
    }

    apply(T, dt) {
      const B = this.B, P = this.P, body = this.body;
      const sq = B.squash;
      body.position.set(B.x, HIP + B.y - 0.05 * Math.max(0, sq), B.z); body.rotation.set(B.pitch, B.yaw, B.roll);
      this.torso.scale.set(1 + 0.5 * sq, 1 - 0.8 * sq, 1 + 0.5 * sq);
      this.head.position.set(0, 0.36 - 0.14 * sq, 0.045);
      this.head.rotation.set(B.hx, B.hy - B.yaw * 0.6, B.hz - B.roll * 0.6);
      body.updateMatrix();

      // Ears lag behind the head a little.
      for (const e of this.ears) {
        const a = 0.42 + e.s * 0.6 * B.ear + (e.s > 0 ? 0.05 : -0.03) * Math.sin(T * 3.1 + e.s) + 0.25 * Math.min(0, B.ear) - e.s * B.hz * 0.25, L = 0.074;
        e.pts.forEach((p, i) => { const w = a - 0.12 * i + 0.05 * Math.sin(T * 2.2 - i) * i * 0.3; if (!i) p.set(0, 0, 0); else p.copy(e.pts[i - 1]).add(this.tmp.set(e.s * Math.cos(w) * L, Math.sin(w) * L, -0.018)); });
        e.t.through(e.pts, this.earSize, this.tmp.set(e.s * 0.25, 0.25, -1));
      }

      // The smile on the ball of the head: x across, y up; grin below zero turns it upside down.
      const lp = this.lips.array, W = 0.098 + 0.026 * Math.max(0, B.grin), bow = 0.052 * B.grin, gap = 0.012 + 0.058 * Math.max(0, B.gape), on = (x, y, out, v) => v.set(x, y, R.z * Math.sqrt(Math.max(0.02, 1 - (x * x) / (R.x * R.x) - (y * y) / (R.y * R.y))) + out);
      const mid = (u) => -0.082 + bow * (u * u - 0.35), half = (u) => gap * 0.5 * Math.pow(Math.max(0, 1 - u * u), 0.55);
      for (let i = 0; i < LIPS; i++) {
        const u = i / (LIPS - 1) * 2 - 1, m = mid(u), h = half(u);
        on(u * W, m + h * 0.7, 0.0035, this.tmp).toArray(lp, i * 9); on(u * W, m - h * 0.3, 0.0045, this.tmp).toArray(lp, i * 9 + 3); on(u * W, m - h * 1.3, 0.0035, this.tmp).toArray(lp, i * 9 + 6);
      }
      this.lips.needsUpdate = true;
      for (let i = 0; i < TOP + LOW; i++) {
        const c = this.one, top = i < TOP, n = top ? TOP : LOW, k = top ? i : i - TOP, u = ((k + 0.5) / n * 2 - 1) * 0.93, m = mid(u), h = half(u), len = Math.min(h * 1.9, (top ? 0.024 : 0.019) * (0.75 + 0.5 * K.hash(i * 2.7))) + 0.002;
        on(u * W, top ? m + h * 0.72 : m - h * 1.32, 0.005, c.position); c.scale.set(W / n * 0.8, len, 0.005); c.rotation.set(0, u * 0.5, top ? Math.PI + u * 0.25 : -u * 0.25);
        c.updateMatrix(); this.teeth.setMatrixAt(i, c.matrix);
      }
      this.teeth.instanceMatrix.needsUpdate = true;

      // Eyes: they never leave the player.
      let open = 1;
      const bt = this.time - this.blinkAt;
      if (bt > 0) { open = bt < 0.16 ? Math.abs(Math.cos(bt / 0.16 * Math.PI)) : 1; if (bt > 0.16) this.blinkAt = this.time + (Math.random() < 0.3 ? 0.15 : 2.2 + Math.random() * 3.5); }
      open = Math.min(open, 1 - P.squint) * Math.min(1, P.eye * 4);
      for (const e of this.eyes) {
        e.up.rotation.x = K.lerp(1.5, -0.62 - 0.5 * B.wide, open); e.up.rotation.z = -e.s * 0.16 * (1 - B.wide); e.dn.rotation.x = Math.PI - K.lerp(1.35, -0.72 - 0.35 * B.wide, open);
        const s = (1 + 0.1 * B.wide); e.e.scale.set(s, s, s);
        const pu = P.pupil * (1 - 0.3 * B.wide + 0.06 * Math.sin(T * 1.3)); e.pupil.scale.set(0.017 * pu, 0.022 * pu, 0.0085);
        e.look.rotation.set(P.look ? K.clamp(-B.hx * 0.35 + 0.08, -0.25, 0.25) : 0, P.look ? K.clamp(-B.hy * 0.6 - e.s * 0.12, -0.35, 0.35) : -e.s * 0.1, -B.hz * 0.4);
      }
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(0.12 + 0.88 * P.eye); this.irisMat.color.setRGB(0.85, 0.19, 0.01).multiplyScalar(0.15 + 0.85 * P.eye);
      this.eyeGlow.material.opacity = 0.09 * P.eye * open;

      // Feet, legs, arms.
      this.walker.update(dt, B.x, B.z, B.yaw * 0.4);
      const air = Math.max(0, B.y - 0.05) + Math.min(0, B.y + 0.13);
      this.legs.forEach((l, i) => {
        const f = this.walker.feet[i]; l.foot.position.copy(f.p); l.foot.position.y += air; l.foot.rotation.set(0, B.yaw * 0.4 + l.s * 0.32, 0);
        if (P.lift && l.s < 0) { l.foot.position.y += 0.11 * P.lift; l.foot.position.z += 0.08 * P.lift; l.foot.rotation.x = -0.5 * P.lift; }
        this.tmp.set(l.s * 0.06, 0.02, 0).applyMatrix4(body.matrix); l.leg.position.copy(this.tmp).lerp(l.foot.position, 0.45); l.leg.position.y += 0.012;
        this.tmp2.subVectors(this.tmp, l.foot.position); l.leg.scale.set(1, Math.max(0.8, this.tmp2.length() / 0.1), 1); l.leg.quaternion.setFromUnitVectors(UP, this.tmp2.normalize());
      });
      this.arms.forEach((a, i) => {
        a.sh.set(a.s * 0.088, 0.2, 0.012).applyMatrix4(body.matrix);
        a.h.set(i ? B.rx : B.lx, (i ? B.ry : B.ly) + Math.min(0, B.y) + Math.max(0, B.y - 0.05), i ? B.rz : B.lz);
        this.tmp.copy(a.h); this.tmp.y = 0; this.tmp.applyAxisAngle(UP, B.yaw * 0.35); a.h.x = this.tmp.x + B.x; a.h.z = this.tmp.z + B.z;
        M.knee(a.el, a.sh, a.h, 0.17, 0.17, this.tmp.set(a.s * 1.0, -0.1, -0.7));
        a.pts[0].copy(a.sh); a.pts[1].copy(a.el); a.pts[2].copy(a.h);
        a.t.through(a.pts, [0.024, 0.0165, 0.0145], this.tmp.set(0, 0.2, 1));
        a.cuff.position.copy(a.sh).lerp(a.el, 0.12);
        a.hand.position.copy(a.h);
        this.tmp2.subVectors(a.el, a.h).normalize(); a.hand.quaternion.setFromUnitVectors(UP, this.tmp2).multiply(this.q.setFromAxisAngle(UP, a.s * -0.5));
        a.fingers.forEach((f, k) => { const c = B.curl + 0.12 * Math.sin(T * 3.3 + k * 1.1 + i * 2); f.g.rotation.x = -c * 0.9; f.j.rotation.x = -c * 1.1; });
      });

      // The snowball: in the right hand, then in the air.
      const s = this.shot, ball = this.ball, r = this.arms[1];
      ball.visible = P.hold > 0.02 || s.on;
      if (s.on) {
        s.t += dt;
        const k = Math.min(1, s.t / FLY), screen = this.aimScreen(s.nx, s.ny, s.to, s.nx * 0.5, 0.42, 1.35), d = this.tmp.subVectors(s.to, s.from), D = d.length(), g = screen ? this.screenPace(D, k) : k;
        ball.position.copy(s.from).addScaledVector(d.divideScalar(D), D * g); ball.position.y += 0.1 * Math.sin(Math.PI * k) * (1 - k);
        ball.scale.setScalar(screen ? K.lerp(0.075, 0.05, k) : 0.075); ball.rotation.set(s.t * 17, s.t * 9, 0);
        if (dt > 0) for (let i = 0; i < 3; i++) this.flakes.emit(ball.position, V((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, -0.2), 0.6, 4);
        if (k >= 1) {
          s.on = false; ball.visible = false;
          if (screen && this.opts.onScreenHit) this.opts.onScreenHit({ x: s.nx * 0.5 + 0.5, y: s.ny * 0.5 + 0.5, color: this.ice, power: 0.75, crack: false });
          else { const p = s.to.clone().multiplyScalar(this.size); this.chunks.burst(p, 16, 1.7); this.ring.start(p, 0.7 * this.size, 0.35, false); this.flakes.burst(s.to, 34, 1.6, null, 0.8, 4.5); }
        }
      } else if (ball.visible) {
        ball.scale.setScalar(0.075 * (0.35 + 0.65 * P.hold));
        ball.position.copy(r.h).add(this.tmp.set(-0.02, 0.0, 0.0).addScaledVector(this.tmp2.subVectors(r.h, r.el).normalize(), 0.07));
      }
      this.wall.visible = B.wall > 0.02; this.wall.position.set(B.x, 0, 0.3);
      if (this.wall.visible) this.wall.children.forEach((c, i) => { c.position.y = c.userData.y * K.easeOutBack(K.clamp(B.wall * 1.3 - i * 0.03, 0, 1)) - 0.14 * (1 - B.wall); });
      this.mound.visible = B.mound > 0.02; this.mound.scale.set(0.3 * (0.5 + 0.5 * B.mound), 0.26 * B.mound, 0.27 * (0.5 + 0.5 * B.mound)); if (this.anim === 'appear') this.mound.rotation.z = 0.05 * Math.sin(T * 40);

      const u = this.furMat.userData.u.uFur.value; u.z = 0.35 * P.ruffle - 0.5 * B.roll; u.w = -0.25 * B.pitch;
      for (const m of this.mats) { m.userData.u.uFlash.value.setRGB(0.55 * P.flash, 0.7 * P.flash, P.flash).addScalar(0.0); m.userData.u.uFlash.value.r += 0.22 * P.blue; m.userData.u.uFlash.value.g += 0.36 * P.blue; m.userData.u.uFlash.value.b += 0.52 * P.blue; }
      if (dt > 0 && body.visible && Math.random() < dt * 5) this.flakes.emit(this.tmp.set((Math.random() - 0.5) * 0.35, 0.35 + 0.3 * Math.random(), 0.05 + 0.15 * Math.random()), V((Math.random() - 0.5) * 0.1, 0, 0), 1.4, 3);
      const here = body.visible ? K.clamp(1 + (B.y + 0.1) * 2, 0, 1) : 0;
      this.shadow.position.set(B.x * this.size, 0.008, B.z * this.size); this.shadow.material.opacity = 0.75 * here * (1 - 0.8 * K.clamp(B.y, 0, 1)); this.shadow.visible = this.rig.visible;
    }

    tapCenter() { return this.group.localToWorld(this.at(this.B.x, 0.4 + this.B.y, this.B.z)); }
  }
  SnowGremlin.DURATIONS = { appear: 2.0, attack: 1.75, block: 1.25, hit: 0.85, death: 2.5 };
  SnowGremlin.prototype.tapRadius = 0.42;

  M.register({
    id: 'gremlin', name: 'Snow Gremlin', biome: 'frozen', group: [1, 3], cls: SnowGremlin,
    eyes: { color: '#ffd34d', r: 0.05, gap: 0.17, low: 0.5, high: 0.66, round: true },
  });
})(typeof window !== 'undefined' ? window : globalThis);
