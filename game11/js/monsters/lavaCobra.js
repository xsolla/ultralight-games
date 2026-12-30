/* Rogue Dice Caves — Lava Cobra (GDD 8.1, 14.3 monster 13).
 * Coils of black obsidian scales with melt between them, a raised neck with a wide burning hood, a flat head with
 * slit eyes, two long fangs and a flickering forked tongue.
 * Main challenge: one body that is a heap of coils at one end and a dancer at the other, and a bite that crosses
 * the whole distance to the player in a blink. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const SIDES = [-1, 1], UP = V(0, 1, 0), TAU = Math.PI * 2;
  const COIL = 18, NECK = 9, N = COIL + NECK, HOOD = 0.915, BITE = 0.72;   // points of the spine; where on it the hood is widest; when the jaws close

  const SKIN = `
    void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
      float back = sin(s.y), side = cos(s.y), hood = exp(-pow((s.z - ${HOOD}) / 0.042, 2.0));
      // Diamond scales with melt in the seams.
      float row = s.x * 22.0, around = s.y * mix(2.865, 4.775, hood), fine = smoothstep(0.75, 0.3, fwidth(row) + fwidth(around));
      vec2 q = vec2(row + around, row - around) * 0.5, c = abs(fract(q) - 0.5);
      float edge = max(c.x, c.y), scale = 1.0 - smoothstep(0.30, 0.5, edge), n = rdcNoise(p * 9.0);
      float beat = pow(0.5 + 0.5 * sin(s.x * 4.2 - uTime * 2.6), 4.0), warm = smoothstep(0.35, 0.75, n + 0.35 * beat);
      h = 0.007 * scale * fine; rough = mix(0.55, 0.22, scale);
      col *= mix(1.0, 0.6 + 0.6 * scale, fine) * (0.75 + 0.5 * n);
      vec3 melt = uHot * uHeat;
      glow = melt * (1.0 - smoothstep(0.0, 0.16, scale)) * (0.04 + 0.62 * warm) * mix(0.3, 1.0, fine) * smoothstep(-0.2, 0.3, s.z + 0.2);
      // Broad plates along the belly, hot like iron from the forge.
      float half_ = mix(0.72, 0.30, hood), plate = smoothstep(half_, half_ - 0.07, abs(side)) * step(back, 0.0);
      float bar = fract(s.x * 17.0), cut = smoothstep(0.0, 0.16, bar) * smoothstep(1.0, 0.8, bar), up = smoothstep(0.62, 0.78, s.z);
      vec3 iron = mix(vec3(0.55, 0.10, 0.02), vec3(1.0, 0.46, 0.12), 0.35 + 0.65 * bar);
      col = mix(col, iron * (0.25 + 0.5 * cut), plate * (0.35 + 0.65 * up));
      glow = mix(glow, melt * (0.06 + 0.16 * beat + 0.55 * (1.0 - cut)) * vec3(1.0, 0.8, 0.7), plate * up);
      h = mix(h, 0.008 * cut * bar, plate); rough = mix(rough, 0.42, plate);
      // The front of the hood: burning ribs and two rings that look like eyes.
      float front = hood * step(back, 0.0) * (1.0 - plate);
      vec2 e = vec2(abs(side) - 0.62, (s.z - ${HOOD} - 0.006) * 14.0);
      float d = length(e * vec2(1.0, 1.0)), ring = smoothstep(0.075, 0.03, abs(d - 0.2)) + smoothstep(0.1, 0.03, d);
      float rib = pow(0.5 + 0.5 * sin(s.z * 520.0 + abs(side) * 5.0), 6.0) * smoothstep(1.0, 0.7, abs(side));
      col = mix(col, vec3(0.20, 0.02, 0.01), front * 0.8);
      glow = mix(glow, melt * (0.05 + 0.10 * rib + 1.5 * ring + 0.25 * smoothstep(0.86, 0.98, abs(side))), front);
    }`;
  const HEAD = `
    void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
      vec3 q = p * 34.0; float n = rdcNoise(q), seam = smoothstep(0.07, 0.0, abs(n - 0.5)), back = sin(s.y);
      col *= 0.5 + 0.8 * n; h = 0.004 * smoothstep(0.0, 0.15, abs(n - 0.5)); rough = 0.28;
      glow = uHot * uHeat * seam * 0.4 * smoothstep(-0.9, -0.1, back);
      col = mix(vec3(0.75, 0.26, 0.06), col, smoothstep(-0.75, -0.25, back));
    }`;

  class LavaCobra extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const home = opts.biome && opts.biome.id === 'ember' && opts.theme;
      const cA = this.cA = new THREE.Color(home ? opts.theme.glow : '#ff5a1e'), cB = new THREE.Color('#ffb03a'), white = new THREE.Color('#ffffff');
      this.size = 1.12 + 0.07 * K.hash(this.phase * 1.3);
      this.side = opts.index === 1 ? -1 : 1;
      this.rig = new THREE.Group(); this.rig.scale.setScalar(this.size); this.group.add(this.rig);
      const rim = cA.clone().multiplyScalar(0.5), hot = cA.clone().lerp(cB, 0.45).multiplyScalar(1.7);
      const mat = (key, glsl) => M.skinMaterial(this, { color: '#231a20', roughness: 0.4, metalness: 0.2, rim, rimPow: 2.8, hot, envMap: opts.envMap, env: 0.8, key, glsl });
      this.skinMat = mat('cobra', SKIN); this.headMat = mat('cobrahead', HEAD);
      const put = (parent, geom, m, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(geom, m); o.position.set(x, y, z); o.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz); parent.add(o); return o; };
      const sph = this.own(new THREE.SphereGeometry(1, 18, 12)), cone = this.own(new THREE.ConeGeometry(1, 1, 8)); cone.translate(0, 0.5, 0);

      this.trunk = new M.Tube(this, this.skinMat, 132, 18, this.rig, 3.6);
      this.pts = Array.from({ length: N }, () => V(0, 0, 0));
      this.backs = Array.from({ length: N }, () => V(0, 1, 0));
      this.girth = Array.from({ length: N }, (_, i) => { const u = i / (COIL - 1), r = i < COIL ? 0.006 + 0.08 * K.smooth(Math.min(1, u * 1.5)) : 0.07; return [r, r * 0.94]; });

      // Head: flat and broad, a hinged jaw, fangs, and a throat full of fire.
      this.head = new THREE.Group(); this.head.rotation.order = 'YXZ'; this.head.scale.setScalar(1.5); this.rig.add(this.head);
      new M.Tube(this, this.headMat, 24, 18, this.head, 0.3).through([V(0, -0.012, -0.05), V(0, 0.004, 0), V(0, 0.018, 0.05), V(0, 0.016, 0.11), V(0, 0.008, 0.165), V(0, 0.0, 0.2), V(0, -0.004, 0.212)],
        [[0.046, 0.042], [0.064, 0.044], [0.078, 0.042], [0.066, 0.036], [0.048, 0.028], [0.03, 0.018], [0.002, 0.002]], UP);
      this.jaw = new THREE.Group(); this.jaw.position.set(0, -0.022, 0.0); this.head.add(this.jaw);
      new M.Tube(this, this.headMat, 16, 14, this.jaw, 0.3).through([V(0, -0.006, -0.02), V(0, -0.01, 0.04), V(0, -0.008, 0.1), V(0, -0.004, 0.16), V(0, -0.002, 0.195)], [[0.05, 0.02], [0.066, 0.02], [0.054, 0.015], [0.036, 0.011], [0.002, 0.002]], UP);
      this.throatMat = this.own(new THREE.MeshBasicMaterial({ color: '#ff7a20' }));
      put(this.head, sph, this.throatMat, 0, -0.018, 0.05, 0.05, 0.014, 0.075);
      this.throat = M.glowSprite(this, cB, 0.4, 0); this.throat.position.set(0, -0.03, 0.12); this.head.add(this.throat);
      const bone = this.own(new THREE.MeshStandardMaterial({ color: '#fff0d8', emissive: '#ff8a3a', emissiveIntensity: 0.35, roughness: 0.25 })), tipMat = this.own(new THREE.MeshStandardMaterial({ color: '#15101a', roughness: 0.25, metalness: 0.3, envMap: opts.envMap, envMapIntensity: 1, emissive: cA, emissiveIntensity: 0.12 }));
      this.fangs = [];
      for (const s of SIDES) {
        const f = put(this.head, cone, bone, s * 0.03, -0.012, 0.158, 0.0085, 0.075, 0.0085); this.fangs.push(f);
        for (const [x, z, h] of [[0.046, 0.11, 0.018], [0.05, 0.08, 0.016]]) { const t = put(this.head, cone, bone, s * x, -0.016, z, 0.005, h, 0.005); t.rotation.x = Math.PI; }
        for (const [x, z, h] of [[0.026, 0.165, 0.026], [0.04, 0.12, 0.016]]) put(this.jaw, cone, bone, s * x, 0.002, z, 0.0055, h, 0.0055);
        put(this.head, sph, this.throatMat, s * 0.013, 0.012, 0.196, 0.004, 0.003, 0.004);
        // Obsidian spikes sweeping back from the brows.
        [[0.05, 0.03, 0.03, 0.1], [0.066, 0.012, 0.01, 0.075], [0.03, 0.044, 0.02, 0.075]].forEach(([x, y, z, h]) => { const k = put(this.head, cone, tipMat, s * x, y, z, 0.013, h, 0.013); k.quaternion.setFromUnitVectors(UP, V(s * (x * 9), 0.55, -1).normalize()); });
      }
      this.eyeBase = new THREE.Color('#ffd23a').lerp(white, 0.1).multiplyScalar(2.3);
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() }));
      const dark = this.own(new THREE.MeshBasicMaterial({ color: '#120402' })), lidG = this.own(M.addSkin(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI / 2), () => [0, 1.2, 0.5]));
      this.lids = [];
      for (const s of SIDES) {
        const e = new THREE.Group(); e.position.set(s * 0.047, 0.034, 0.112); e.rotation.set(-0.3, s * 0.42, s * 0.12); this.head.add(e);
        put(e, sph, this.eyeMat, 0, 0, 0, 0.0265); put(e, sph, dark, 0, 0, 0.0215, 0.0048, 0.021, 0.007);
        this.lids.push(put(e, lidG, tipMat, 0, 0.001, 0, 0.0305));
        const brow = put(e, sph, tipMat, 0, 0.0265, -0.003, 0.036, 0.008, 0.026); brow.rotation.z = s * 0.3;
      }
      this.eyeGlow = M.glowSprite(this, cB, 0.26, 0.3); this.eyeGlow.position.set(0, 0.03, 0.14); this.head.add(this.eyeGlow);
      // Forked tongue.
      this.tongue = new THREE.Group(); this.tongue.position.set(0, -0.016, 0.14); this.head.add(this.tongue);
      const tm = this.own(new THREE.MeshBasicMaterial({ color: '#ff3a12' }));
      const st = put(this.tongue, cone, tm, 0, 0, 0, 0.0055, 0.1, 0.003); st.rotation.x = Math.PI / 2; st.scale.y = 0.09;
      for (const s of SIDES) { const f = put(this.tongue, cone, tm, 0, 0, 0.06, 0.0042, 0.06, 0.0025); f.quaternion.setFromUnitVectors(UP, V(s * 0.42, 0.12, 1).normalize()); }

      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 1.35 * this.size);
      this.puddle = M.floorDecal(this, 'glow', cA, 1.8 * this.size);
      this.halo = M.glowSprite(this, cA, 1.1, 0.2); this.rig.add(this.halo);
      this.flames = new M.Sparks(this, cA, 180, { buoy: 1.3, drag: 1.6, parent: this.rig });
      this.rubble = new M.Droplets(this, new THREE.Color('#5a1c10'), 60, true);
      this.spirit = new M.SpiritBurst(this, cB, 150);
      this.ring = new M.Ring(this, cA);
      this.fx.push(this.flames, this.rubble, this.spirit, this.ring);

      // hx, hy, hz: the head; ax, ay, az: which way the neck arrives at it.
      this.B = { hx: 0, hy: 0.86, hz: 0.1, ay: 0.9, az: 0.5, pitch: 0.1, yaw: 0, roll: 0, jaw: 0, hood: 1, tight: 0, spin: 0, rise: 0, limp: 0 };
      this.P = {}; this.fired = {}; this.tmp = V(0, 0, 0); this.tmp2 = V(0, 0, 0); this.H = V(0, 0, 0);
      this.blinkAt = 2 + 3 * K.hash(this.phase);
      this.play('idle');
      this.update(0);
    }

    show(on) { this.trunk.mesh.visible = this.head.visible = on; }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      this.show(true);
      if (name === 'appear') Object.assign(this.B, { limp: 0, rise: -0.32, spin: -2.6, hy: 0.1, hz: 0.1, hood: 0.3 });
      if (name === 'hit') { this.rubble.burst(this.at(0, 0.75, 0.1), 12, 1.5, V(0, 0.2, 0.2)); this.flames.burst(V(0, 0.75, 0.1), 26, 1.3, null, 0.7, 5); }
      if (name === 'block') { this.ring.start(this.at(0, 0.6, 0.3), 1.4 * this.size, 0.5, false); this.flames.burst(V(0, 0.45, 0.2), 34, 1.2, null, 0.8, 5); }
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, P = this.P, B = this.B, sw = Math.sin(T * 0.95);
      P.flash = 0; P.heat = 1; P.eye = 1; P.squint = 0; P.dead = 0; P.lick = Math.max(0, Math.sin(T * 1.1) - 0.55) * 2.2; P.throat = 0.12;
      // Dances from side to side like in front of a piper, the head always level and turned to the player.
      const b = { hx: 0.1 * sw, hy: 0.86 + 0.025 * Math.sin(T * 1.9), hz: 0.12 + 0.03 * Math.sin(T * 0.7), ay: 0.95, az: 0.45, pitch: 0.14 + 0.04 * Math.sin(T * 1.3), yaw: -0.16 * sw + 0.1 * Math.sin(T * 0.4), roll: -0.07 * sw, jaw: 0.05 + 0.06 * P.lick,
        hood: 1 + 0.06 * Math.sin(T * 1.6), tight: 0.02 * Math.sin(T * 1.2), spin: 0.12 * Math.sin(T * 0.33), rise: 0, limp: 0 };
      let ease = 7;
      if (name === 'appear') {
        // The floor melts; the coils wind up out of it, the neck rises and the hood snaps open.
        const u = K.easeOut(K.seg(t, 0.15, 1.0)), n = K.easeOutBack(K.seg(t, 0.6, 1.3)), o = K.seg(t, 1.2, 1.32);
        b.rise = -0.32 * (1 - u); b.spin = -2.6 * (1 - u); b.hy = K.lerp(0.12, 0.88, n); b.hz = K.lerp(0.16, 0.12, n); b.hood = 0.3 + 0.85 * o + 0.25 * K.jiggle(t - 1.25, 18, 5) * o; b.pitch = 0.5 * (1 - n) + 0.14;
        b.jaw = 0.8 * o * (1 - K.seg(t, 1.6, 1.85)); P.lick = K.seg(t, 1.45, 1.55) * (1 - K.seg(t, 1.8, 1.9)); P.throat = b.jaw; P.heat = 2.4 - 1.4 * K.seg(t, 0.8, 1.9); P.eye = K.seg(t, 0.9, 1.1);
        ease = 24;
        if (t < 1.0) this.once('e' + Math.floor(t / 0.07), () => { const a = Math.random() * TAU, r = 0.1 + 0.28 * Math.random(), p = V(Math.cos(a) * r, 0.03, Math.sin(a) * r); this.flames.burst(p, 7, 0.7, V(0, 0.7, 0), 0.8, 5); this.rubble.burst(p.multiplyScalar(this.size), 1, 1.0); });
        if (t > 1.22) this.once('flare', () => { this.ring.start(this.at(0, 0.75, 0.1), 1.3 * this.size, 0.45, false); this.flames.burst(V(0, 0.75, 0.1), 40, 1.5, null, 0.8, 5); });
      } else if (name === 'attack') {
        // Draws back and up, freezes, strikes with open jaws, snaps shut, and slides home.
        const back = K.smooth(K.seg(t, 0, 0.42)), go = K.seg(t, 0.56, BITE), g3 = go * go * (3 - 2 * go), home = K.smooth(K.seg(t, 0.92, 1.5));
        const lx = this.side * 0.02 - this.group.position.x * 0.35 / this.size, f = g3 * (1 - home), w = back * (1 - g3);
        b.hx = K.lerp(b.hx * (1 - back), lx, f); b.hy = 0.86 + 0.12 * w - 0.04 * f; b.hz = 0.12 - 0.2 * w + 1.36 * f; b.ay = K.lerp(0.95, -0.12, f); b.az = K.lerp(0.45, 1.3, Math.max(f, 0.5 * w)); b.pitch = 0.14 - 0.3 * w - 0.12 * f * (1 - K.seg(t, BITE, BITE + 0.06)); b.yaw *= 1 - back; b.roll = b.roll * (1 - back) + 0.02 * Math.sin(t * 45) * w;
        b.jaw = t < BITE ? 1.05 * K.seg(t, 0.35, 0.62) : 0.06 + 0.25 * K.jiggle(t - BITE, 20, 9); b.hood = 1 + 0.3 * w - 0.45 * f; b.tight = 0.15 * w; P.lick = 0; P.throat = 0.15 + 1.2 * back * (1 - K.seg(t, BITE, BITE + 0.25)); P.heat = 1 + 1.4 * back * (1 - home); P.squint = 0.35 * back * (1 - home);
        ease = t > 0.54 && t < 1.0 ? 60 : 16;
        if (t > 0.5 && t < BITE) this.once('d' + Math.floor(t / 0.02), () => this.flames.burst(this.head.position, 3, 0.4, V(0, 0, -0.6), 0.5, 5));
        if (t > BITE) this.once('bite', () => {
          const p = V(this.head.position.x, this.head.position.y - 0.04, this.head.position.z + 0.28);
          this.flames.burst(p, 46, 2.0, null, 0.8, 6); this.rubble.burst(p.clone().multiplyScalar(this.size), 10, 1.8); this.ring.start(p.multiplyScalar(this.size), 0.95 * this.size, 0.35, false);
        });
      } else if (name === 'block') {
        // Sinks behind its tightened coils and spreads the hood like a shield.
        const k = K.smooth(K.seg(t, 0, 0.14)) * (1 - K.smooth(K.seg(t, 0.85, 1.15)));
        b.hood = 1 + 0.55 * k; b.hy -= 0.17 * k; b.hz -= 0.1 * k; b.tight = 0.75 * k; b.pitch = 0.14 + 0.25 * k; b.hx *= 1 - k; b.yaw *= 1 - k; b.jaw = 0.3 * k; P.heat = 1 + 1.7 * k; P.squint = 0.5 * k; P.throat = 0.5 * k; P.lick = 0;
        ease = 20;
      } else if (name === 'hit') {
        const d = Math.exp(-4.8 * t);
        b.hz -= 0.36 * d; b.hx += this.side * (0.2 * d + 0.12 * K.jiggle(t, 13, 4)); b.pitch = 0.14 - 0.75 * d; b.roll = 0.45 * K.jiggle(t, 11, 4); b.yaw = this.side * 0.5 * d; b.jaw = 0.9 * d; b.hood = 1 - 0.55 * d; b.az = 0.45 - 0.9 * d; b.spin += 0.25 * K.jiggle(t, 9, 4);
        P.flash = Math.exp(-9 * t); P.squint = d; P.heat = 1 + 1.4 * d; P.throat = 0.8 * d; P.lick = 0;
        ease = 28;
      } else if (name === 'death') {
        // Writhes, topples over its own coils; the melt goes out, and the cold shell falls to pieces.
        const k = K.seg(t, 0.35, 0.95), f = k * k, w = 1 - K.seg(t, 0.2, 0.9);
        b.hx = this.side * (0.3 * f + 0.16 * Math.sin(t * 17) * w); b.hy = K.lerp(0.98, 0.075, f) + (t > 0.95 ? 0.05 * Math.abs(K.jiggle(t - 0.95, 10, 6)) : 0); b.hz = K.lerp(-0.05, 0.5, f); b.ay = K.lerp(0.95, -0.7, f); b.az = K.lerp(0.45, 0.9, f); b.pitch = K.lerp(-0.7, 0.1, f); b.roll = this.side * 0.9 * f; b.yaw = this.side * 0.6 * f; b.jaw = 0.9 - 0.55 * f; b.hood = 1.1 - 0.8 * f; b.limp = f; b.spin = 0.15 * Math.sin(t * 13) * w;
        P.flash = Math.exp(-8 * t); P.dead = K.seg(t, 0.7, 1.5); P.heat = 1.6 * (1 - P.dead) + 0.02; P.eye = 1 - K.seg(t, 0.8, 1.2); P.squint = 0.8 * f; P.throat = 0.8 * (1 - P.dead); P.lick = f; 
        ease = 20;
        if (t > 0.94) this.once('fall', () => { const p = this.head.position; this.flames.burst(p, 26, 1.1, V(0, 0.5, 0), 0.8, 5); this.rubble.burst(p.clone().multiplyScalar(this.size), 8, 1.2); });
        if (t > 1.7) this.once('gone', () => {
          for (let i = 3; i < N; i += 3) { const p = this.pts[i]; this.rubble.burst(p.clone().multiplyScalar(this.size), 5, 1.2); this.flames.burst(p, 6, 0.8, V(0, 0.4, 0), 1.1, 5); }
          this.show(false);
          this.spirit.start(this.at(0, 0.08, 0), 0.5 * this.size); this.ring.start(this.at(0, 0.03, 0), 1.6 * this.size, 0.6, true);
        });
      }
      const e = 1 - Math.exp(-dt * ease);
      for (const key in B) B[key] += (b[key] - B[key]) * e;
      this.apply(T, dt);
    }

    apply(T, dt) {
      const B = this.B, P = this.P, S = this.pts, W = this.backs, G = this.girth, sd = this.side;
      // The coils: from the tail tip outside to the middle, each turn a little higher than the last.
      const turns = 1.72, r1 = 0.17 - 0.02 * B.tight;
      for (let i = 0; i < COIL; i++) {
        const u = i / (COIL - 1), a = sd * (-(1 - u) * turns * TAU + B.spin) - Math.PI / 2 + sd * 0.09 * Math.sin(T * 1.3 - u * 9) * (1 - u);
        const r = K.lerp(0.44 - 0.1 * B.tight, r1, Math.pow(u, 0.85)) + 0.012 * Math.sin(T * 1.6 - u * 14) + (u < 0.16 ? (0.16 - u) * 0.6 : 0);
        S[i].set(Math.cos(a) * r, G[i][1] * 0.95 + (0.075 + 0.07 * B.tight) * K.smooth(K.clamp((u - 0.3) / 0.7, 0, 1)) * (1 - 0.4 * B.limp) + B.rise * (0.6 + 0.4 * u) + (u < 0.12 ? (0.12 - u) * 0.5 * (1 + Math.sin(T * 2.2)) * (1 - B.limp) : 0), Math.sin(a) * r);
        W[i].set(Math.cos(a) * 0.15, 1, Math.sin(a) * 0.15);
      }
      // The neck: a smooth curve from the top of the coils to the head.
      const p0 = S[COIL - 1], H = this.H.set(B.hx, B.hy + B.rise * 0.4, B.hz), a0 = sd * B.spin - Math.PI / 2, tx = -Math.sin(a0) * sd * 0.25, len = p0.distanceTo(H);
      const up = 0.55 + 1.0 * len, end = 0.5 + 0.75 * len;
      for (let i = 0; i < NECK; i++) {
        const u = (i + 1) / NECK, u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = 1 - h1, h4 = u3 - u2, p = S[COIL + i];
        p.set(p0.x * h1 + tx * h2 + H.x * h3 + (B.hx * 0.6) * h4 * end, p0.y * h1 + up * (1 - 0.75 * B.limp) * h2 + H.y * h3 + B.ay * h4 * end, p0.z * h1 - 0.42 * h2 + H.z * h3 + B.az * h4 * end);
        p.x += 0.028 * Math.sin(T * 1.9 - u * 5) * Math.sin(u * Math.PI) * (1 - B.limp);
        if (B.limp > 0) p.y = Math.max(p.y, 0.065);
        const q = Math.exp(-Math.pow((u - 0.76) / 0.2, 2)), neck = K.lerp(0.08, 0.06, u), g = G[COIL + i];
        g[0] = neck + 0.16 * q * Math.max(0, B.hood); g[1] = neck * (1 - 0.5 * q * Math.min(1, B.hood));
        // The back of the neck is behind it, or above it when it reaches forward.
        const k = K.smooth(K.clamp(u * 2.2, 0, 1)), flat = K.clamp((B.hz - 0.3) / 0.7, 0, 1) * (1 - B.limp);
        W[COIL + i].set(0, 0.25 + 0.9 * flat, -1).lerp(this.tmp.set(0.05, 1, -0.4), 1 - k).normalize();
        if (B.limp > 0.01) W[COIL + i].lerp(this.tmp.set(sd * 0.3, 1, 0), B.limp).normalize();
      }
      this.trunk.through(S, G, W);
      this.head.position.copy(S[N - 1]); this.head.position.y += 0.012;
      this.head.rotation.set(B.pitch, B.yaw, B.roll);
      const jaw = Math.max(0, B.jaw);
      this.jaw.rotation.x = 0.85 * jaw;
      for (const f of this.fangs) { f.rotation.x = Math.PI + K.lerp(0.75, -0.12, Math.min(1, jaw * 1.6)); f.scale.y = 0.05 + 0.028 * Math.min(1, jaw * 1.4); }
      const l = K.clamp(P.lick, 0, 1); this.tongue.visible = l > 0.02; this.tongue.scale.set(1, 1, Math.max(0.01, l * 1.3)); this.tongue.rotation.x = 0.12 + 0.35 * Math.sin(T * 34) * l;

      let open = 1;
      const bt = this.time - this.blinkAt;
      if (bt > 0) { open = bt < 0.18 ? Math.abs(Math.cos(bt / 0.18 * Math.PI)) : 1; if (bt > 0.18) this.blinkAt = this.time + 3 + Math.random() * 4; }
      open = Math.min(open, 1 - 0.7 * P.squint);
      for (const d of this.lids) d.rotation.x = K.lerp(1.35, -0.35, open);
      const pulse = 0.88 + 0.12 * Math.sin(T * 2.4);
      for (const m of [this.skinMat, this.headMat]) { m.userData.u.uHeat.value = P.heat * pulse; m.userData.u.uFlash.value.setRGB(P.flash, 0.6 * P.flash, 0.4 * P.flash); m.userData.u.uRim.value.copy(this.cA).multiplyScalar(0.5 * (1 - 0.8 * P.dead)); }
      this.skinMat.color.set('#231a20').lerp(this.ash || (this.ash = new THREE.Color('#5c5552')), P.dead); this.headMat.color.copy(this.skinMat.color);
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(Math.max(0.02, P.eye));
      this.eyeGlow.material.opacity = 0.28 * P.eye * open;
      this.throatMat.color.setRGB(1.6, 0.45, 0.08).multiplyScalar(0.25 + 1.2 * P.throat); this.throat.material.opacity = K.clamp(0.75 * P.throat * Math.min(1, jaw * 2), 0, 0.8);
      const here = this.trunk.mesh.visible ? 1 : 0, out = K.clamp(1 + B.rise * 3, 0.15, 1);
      if (dt > 0 && here && Math.random() < dt * 22 * P.heat * (1 - P.dead)) { const p = S[Math.floor(4 + Math.random() * (N - 4))]; this.flames.emit(this.tmp.set(p.x + (Math.random() - 0.5) * 0.12, p.y + 0.05, p.z + (Math.random() - 0.5) * 0.12), V((Math.random() - 0.5) * 0.15, 0.3, (Math.random() - 0.5) * 0.15), 0.9, 3); }
      this.halo.position.set(B.hx * 0.7, 0.62 * out, -0.12); this.halo.material.opacity = here * K.clamp(0.14 * P.heat * pulse * out, 0, 0.45);
      this.shadow.position.set(0, 0.008, 0); this.shadow.material.opacity = 0.85 * here * out;
      this.puddle.position.set(0, 0.012, 0); this.puddle.material.opacity = here * K.clamp((0.22 + 0.4 * (1 - out)) * P.heat * pulse, 0, 0.7);
    }

    tapCenter() { return this.group.localToWorld(this.at(0, 0.5, 0.05)); }
  }
  LavaCobra.DURATIONS = { appear: 2.0, attack: 1.7, block: 1.25, hit: 0.85, death: 2.6 };
  LavaCobra.prototype.tapRadius = 0.5;

  M.register({
    id: 'cobra', name: 'Lava Cobra', biome: 'ember', group: [1, 2], cls: LavaCobra,
    eyes: { color: '#ffcf4a', r: 0.026, gap: 0.12, low: 0.8, high: 0.98 },
  });
})(typeof window !== 'undefined' ? window : globalThis);
