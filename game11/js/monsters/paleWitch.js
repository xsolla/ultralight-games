/* Rogue Dice Caves — Pale Witch (GDD 8.1, 14.3 monster 12).
 * Three thin, pale death caps (Amanita phalloides) grown from one spot: a tall one with eyes and two sisters leaning
 * away from it. Torn white cups at the feet, a hanging skirt on each stem, silky olive-white caps with white gills.
 * Main challenge: grace without legs or arms. The stems bend like dancers, and the caps are made of slices:
 * the witch tears slices off herself, throws them and grows them again. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const M = RDC.Monsters, K = M.K;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const UP = V(0, 1, 0), TAU = Math.PI * 2, SLICES = 9, STEPS = 9;
  // x, z of the foot, height, thickness, radius of the cap, lean to the side and forward.
  const BODIES = [
    { x: 0, z: 0, h: 1.02, r: 0.04, cap: 0.27, lean: 0, fwd: 0.05 },
    { x: -0.14, z: 0.07, h: 0.64, r: 0.026, cap: 0.175, lean: -0.105, fwd: 0.06 },
    { x: 0.13, z: 0.1, h: 0.48, r: 0.0235, cap: 0.15, lean: 0.1, fwd: 0.08 },
  ];
  // The throw: which mushroom, how many slices, when they come off, when they fly.
  const THROWS = [{ b: 1, n: 2, off: 0.34, go: 0.74 }, { b: 2, n: 2, off: 0.44, go: 0.9 }, { b: 0, n: 3, off: 0.54, go: 1.06 }], FLY = 0.26;

  const STEM = `
    void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
      // Snakeskin: pale zigzag bands, as on the real mushroom.
      float zig = abs(fract(s.y * 1.91) - 0.5) * 0.045, n = rdcNoise(p * 30.0);
      float band = smoothstep(0.35, 0.65, abs(fract((s.x + zig) * 15.0 + 0.4 * n) - 0.5) * 2.0);
      float up = smoothstep(0.0, 1.0, s.z);
      col *= mix(vec3(0.42, 0.43, 0.3), vec3(1.0), band * 0.75 + 0.25 * up);
      h = 0.0022 * band + 0.0012 * n; rough = 0.5;
      glow = uHot * uHeat * (0.05 + 0.13 * up * up);
    }`;
  const CAP = `
    void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
      if (s.z > 1.5) {          // gills
        float g = sin(s.y * 72.0), fine = smoothstep(1.6, 0.6, fwidth(s.y * 72.0));
        col = vec3(0.93, 0.95, 0.86) * mix(0.72, 0.62 + 0.38 * g, fine) * (0.45 + 0.55 * s.x);
        h = 0.004 * g * fine; rough = 0.75;
        glow = uHot * uHeat * (0.10 + 0.22 * pow(1.0 - s.x, 2.0)) * (0.7 + 0.3 * sin(uTime * 1.5 - s.x * 6.0));
      } else if (s.z > 0.5) {   // torn flesh between two slices
        col = vec3(0.97, 0.98, 0.9); rough = 0.8; glow = uHot * uHeat * 0.3; h = 0.004 * rdcNoise(p * 60.0);
      } else {                  // silky top: olive in the middle, nearly white at the rim, fine threads running down
        float thread = rdcNoise(vec3(cos(s.y) * 26.0, sin(s.y) * 26.0, s.x * 3.0)), c = smoothstep(0.75, 0.05, s.x + 0.12 * (thread - 0.5));
        col = mix(col, vec3(0.27, 0.27, 0.05), c * 0.9) * (0.62 + 0.55 * thread);
        // A few white scraps of the veil it broke through.
        float w = rdcNoise(p * 17.0 + 3.0), scrap = smoothstep(0.74, 0.8, w) * smoothstep(0.95, 0.6, s.x);
        col = mix(col, vec3(0.98, 0.97, 0.9), scrap);
        h = 0.003 * thread + 0.003 * scrap; rough = mix(0.32, 0.8, scrap);
        glow = uHot * uHeat * (0.03 + 0.15 * smoothstep(0.35, 1.0, s.x));
      }
    }`;
  const VEIL = `
    void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) {
      float n = rdcNoise(p * 26.0), fold = sin(s.y * 14.0 + 2.0 * n);
      col *= 0.78 + 0.16 * fold * s.x + 0.14 * n; h = 0.003 * fold * s.x + 0.003 * n; rough = 0.8;
      glow = uHot * uHeat * 0.09 * s.x;
    }`;

  // The outline of a cap: radius 1, from the middle over the rim to the gills. [r, y, zone]
  const TOP = Array.from({ length: 9 }, (_, i) => { const a = i / 8 * 1.5; return [Math.sin(a) / Math.sin(1.5), 0.6 * Math.cos(a) - 0.04]; });

  // One slice of a cap: a closed wedge with the top, the gills and two torn sides.
  function sliceGeometry(owner, a0, a1, wob) {
    const pos = [], skin = [], idx = [], SEG = 5;
    const grid = (rows, zone, flip) => {
      const base = pos.length / 3, n = rows[0].length;
      for (const row of rows) for (const p of row) { pos.push(p[0], p[1], p[2]); skin.push(p[3], p[4], zone); }
      for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = base + i * n + j, b = a + 1, c = a + n, d = c + 1; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
    };
    const at = (r, y, a) => { const w = 1 + wob(a) * r * r; return [Math.sin(a) * r * w, y - 0.05 * Math.max(0, wob(a) * 6) * r * r, Math.cos(a) * r * w, r, a]; };
    const arc = (r, y) => Array.from({ length: SEG + 1 }, (_, j) => at(r, y, K.lerp(a0, a1, j / SEG)));
    grid(TOP.map(([r, y]) => arc(Math.max(0.012, r), y)), 0, true);
    grid([[1, 0.0], [0.99, -0.045], [0.72, 0.03], [0.42, 0.09], [0.12, 0.1]].map(([r, y]) => arc(r, y)), 2, true);
    for (const a of [a0, a1]) grid(TOP.map(([r, y], i) => { const lo = at(Math.max(0.012, r), i > 7 ? -0.045 : K.lerp(0.1, -0.03, r * r), a), hi = at(Math.max(0.012, r), y, a); return [hi, lo]; }), 1, a === a0);
    const g = owner.own(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSkin', new THREE.Float32BufferAttribute(skin, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  // A ragged sheet of skin around the stem: rows of [radius, y], edge(a) moves the last rows.
  function sheetGeometry(owner, rows, edge) {
    const N = 40, pos = [], skin = [], idx = [];
    rows.forEach(([r, y], i) => { const k = i / (rows.length - 1); for (let j = 0; j <= N; j++) { const a = j / N * TAU, e = edge(a) * k * k, rr = r * (1 + 0.07 * k * Math.sin(a * 7)); pos.push(Math.sin(a) * rr, y + e, Math.cos(a) * rr); skin.push(k, a, 0); } });
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, c = a + N + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    const g = owner.own(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSkin', new THREE.Float32BufferAttribute(skin, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  class PaleWitch extends M.MonsterBase {
    constructor(opts, def) {
      super(opts);
      this.def = def;
      const home = opts.biome && opts.biome.id === 'mushroom' && opts.theme, white = new THREE.Color('#ffffff');
      const cGlow = new THREE.Color(home ? opts.theme.glow : '#8dffc0'), pale = this.pale = cGlow.clone().lerp(new THREE.Color('#f4ffd8'), 0.7), haze = this.haze = cGlow.clone().lerp(new THREE.Color('#d8ff9a'), 0.45).multiplyScalar(0.5);
      this.cSpore = pale;
      this.size = 1.12 + 0.06 * K.hash(this.phase * 1.9);
      this.rig = new THREE.Group(); this.rig.scale.setScalar(this.size); this.group.add(this.rig);

      const rim = pale.clone().multiplyScalar(0.34), hot = pale.clone().lerp(new THREE.Color('#ffe6b4'), 0.6);
      const mat = (key, glsl, o) => M.skinMaterial(this, Object.assign({ color: '#f1f2dc', roughness: 0.5, rim, hot, envMap: opts.envMap, env: 0.35, key, glsl }, o));
      this.stemMat = mat('witchstem', STEM); this.capMat = mat('witchcap', CAP, { color: '#e6e8c4' }); this.veilMat = mat('witchveil', VEIL, { side: THREE.DoubleSide });
      this.mats = [this.stemMat, this.capMat, this.veilMat];

      const mirror = opts.index === 1 ? -1 : 1;
      this.bodies = BODIES.map((d, i) => {
        const o = { d, i, x: d.x * mirror, lean: d.lean * mirror, pts: Array.from({ length: STEPS }, () => V(0, 0, 0)), sizes: [], grow: 1, open: 1, slices: [], bx: 0, bz: 0, tilt: 0 };
        for (let k = 0; k < STEPS; k++) { const u = k / (STEPS - 1); o.sizes.push(d.r * (1.75 - 0.95 * Math.pow(u, 0.55) + 0.5 * Math.exp(-u * 14))); }
        o.stem = new M.Tube(this, this.stemMat, 26, 14, this.rig, d.h);
        // The torn cup it hatched from.
        const s = i * 5.3 + this.phase, rag = (a) => d.r * (0.9 * Math.sin(a * 3 + s) + 0.7 * Math.sin(a * 5 + s * 2) - 0.7 * Math.pow(Math.abs(Math.sin(a * 2 + s)), 6));
        o.cup = new THREE.Mesh(sheetGeometry(this, [[1.2, -0.3], [2.3, 0.1], [2.55, 0.9], [2.3, 1.7], [2.25, 2.4], [2.6, 2.9]].map(([r, y]) => [r * d.r, y * d.r]), rag), this.veilMat);
        o.cup.position.set(o.x, 0, d.z); this.rig.add(o.cup);
        // The skirt, high on the stem.
        o.skirt = new THREE.Mesh(sheetGeometry(this, [[0.92, 0.5], [1.4, 0.35], [2.0, -0.2], [2.45, -1.1], [2.7, -1.9]].map(([r, y]) => [r * d.r, y * d.r]), (a) => d.r * (0.5 * Math.sin(a * 4 + s) + 0.35 * Math.sin(a * 9 + s))), this.veilMat);
        this.rig.add(o.skirt);
        o.head = new THREE.Group(); this.rig.add(o.head);
        const wob = (a) => 0.045 * Math.sin(a * 2 + s) + 0.035 * Math.sin(a * 3 + s * 1.7);
        for (let k = 0; k < SLICES; k++) {
          const a0 = k / SLICES * TAU - Math.PI / SLICES, a1 = a0 + TAU / SLICES, m = new THREE.Mesh(sliceGeometry(this, a0, a1, wob), this.capMat);
          o.head.add(m); o.slices.push({ m, a: (a0 + a1) / 2, grow: 1, away: false });
        }
        return o;
      });
      // Which slices go: from the front of the cap.
      this.shots = [];
      THROWS.forEach((q, ti) => { for (let j = 0; j < q.n; j++) {
        const b = q.b === 0 ? 0 : (mirror < 0 ? 3 - q.b : q.b), slice = this.bodies[b].slices[[1, 8, 0][j]];
        const m = new THREE.Mesh(slice.m.geometry, this.capMat), g = M.glowSprite(this, haze, 0.34, 0.5); m.visible = g.visible = false; this.rig.add(m, g);
        this.shots.push({ ti, j, b, slice, m, g, on: false, off: q.off + j * 0.04, go: q.go + j * 0.07, from: V(0, 0, 0), hover: V(0, 0, 0), to: V(0, 0, 0), p: V(0, 0, 0), q0: new THREE.Quaternion(), c: V(Math.sin(slice.a) * 0.55, 0.15, Math.cos(slice.a) * 0.55),
          nx: [[-0.4, -0.2], [0.38, 0.22], [0.02, -0.12, 0.16]][ti][j] , ny: [[0.12, -0.08], [0.02, 0.2], [0.05, 0.22, -0.16]][ti][j] });
      } });

      // Eyes in the pale skin under the great cap: narrow, slanted, too bright.
      this.face = new THREE.Group(); this.rig.add(this.face);
      const sph = this.own(new THREE.SphereGeometry(1, 16, 12)), r = BODIES[0].r;
      this.eyeBase = pale.clone().lerp(white, 0.3).multiplyScalar(2.2);
      this.eyeMat = this.own(new THREE.MeshBasicMaterial({ color: this.eyeBase.clone() }));
      const dark = this.own(new THREE.MeshBasicMaterial({ color: '#0b1408' }));
      this.eyes = [];
      for (const s of [-1, 1]) {
        const e = new THREE.Group(); e.position.set(s * 0.0315, 0, 0.03); e.rotation.set(0, s * 0.42, s * 0.34);
        const pit = new THREE.Mesh(sph, dark); pit.scale.set(0.0285, 0.0185, 0.009); e.add(pit);
        const ball = new THREE.Mesh(sph, this.eyeMat); ball.scale.set(0.025, 0.014, 0.011); ball.position.z = 0.0025; e.add(ball);
        const pupil = new THREE.Mesh(sph, dark); pupil.scale.set(0.0045, 0.0125, 0.004); pupil.position.z = 0.0125; e.add(pupil);
        this.face.add(e); this.eyes.push({ e, ball, pupil, s });
      }
      this.eyeGlow = M.glowSprite(this, pale, 0.34, 0.3); this.eyeGlow.position.set(0, 0, r + 0.03); this.face.add(this.eyeGlow);
      // A thin dark mouth that only shows when she screams.
      this.mouth = new THREE.Mesh(sph, dark); this.mouth.position.set(0, -0.066, r * 0.92); this.face.add(this.mouth);

      this.halo = M.glowSprite(this, haze, 0.95, 0.2); this.rig.add(this.halo);
      this.shadow = M.floorDecal(this, 'shadow', 0x000000, 0.95 * this.size);
      this.puddle = M.floorDecal(this, 'glow', haze, 1.5 * this.size);
      this.spores = new M.Sparks(this, haze, 190, { buoy: 0.12, drag: 1.5, flicker: 0.35, parent: this.rig });
      this.bits = new M.Droplets(this, new THREE.Color('#b4ba94'), 60, true);
      this.spirit = new M.SpiritBurst(this, pale, 150);
      this.ring = new M.Ring(this, pale);
      this.fx.push(this.spores, this.bits, this.spirit, this.ring);

      this.B = { sway: 0, push: 0, tilt: 0, roll: 0, spread: 1, turn: 0, mouth: 0, wilt: 0 };
      this.P = {}; this.fired = {}; this.tmp = V(0, 0, 0); this.tmp2 = V(0, 0, 0); this.q = new THREE.Quaternion(); this.e = new THREE.Euler();
      this.blinkAt = 2 + 3 * K.hash(this.phase);
      this.play('idle');
      this.update(0);
    }

    show(on) { for (const o of this.bodies) o.stem.mesh.visible = o.cup.visible = o.skirt.visible = o.head.visible = on; this.face.visible = on; }

    onStart(name) {
      this.fired = {};
      const alive = name !== 'dead';
      this.rig.visible = this.shadow.visible = this.puddle.visible = alive;
      this.show(true);
      for (const q of this.shots) { q.on = q.gone = false; q.m.visible = q.g.visible = false; q.slice.away = false; }
      if (name === 'appear') { this.B.wilt = 0; for (const o of this.bodies) for (const s of o.slices) s.grow = 1; }
      if (name === 'hit') { this.bits.burst(this.at(0, 0.95, 0.1), 12, 1.4, V(0, 0.2, 0.2)); this.spores.burst(V(0, 1.0, 0.05), 26, 1.1, null, 1.1, 5); }
      if (name === 'block') { this.ring.start(this.at(0, 0.6, 0.4), 1.35 * this.size, 0.5, false); this.spores.burst(V(0, 0.7, 0.3), 40, 1.0, null, 1.1, 5); }
    }

    pose(name, t, dt) {
      const T = this.time + this.phase, P = this.P, B = this.B;
      P.flash = 0; P.heat = 1; P.eye = 1; P.squint = 0; P.wide = 0; P.dead = 0; P.whip = [0, 0, 0]; P.grow = [1, 1, 1]; P.open = [1, 1, 1];
      const b = { sway: 0.05 * Math.sin(T * 0.7), push: 0.02 * Math.sin(T * 0.5), tilt: 0.04 * Math.sin(T * 0.6), roll: 0.09 * Math.sin(T * 0.43), spread: 1 + 0.12 * Math.sin(T * 0.8), turn: 0.16 * Math.sin(T * 0.37), mouth: 0, wilt: 0 };
      let ease = 6;
      if (name === 'appear') {
        // Three pale eggs swell out of the ground, split, and the stems shoot up; last the caps open and she looks.
        [0.42, 0.15, 0.28].forEach((s, i) => {
          P.grow[i] = 0.03 + 0.97 * K.easeOutBack(K.seg(t, s, s + 0.65)); P.open[i] = 0.05 + 0.95 * K.easeOutBack(K.seg(t, s + 0.5, s + 1.0));
          if (t > s) this.once('p' + i, () => { const o = this.bodies[i]; this.bits.burst(this.at(o.x, 0.08, o.d.z), 9, 1.3, V(0, 0.4, 0)); this.spores.burst(V(o.x, 0.1, o.d.z), 18, 1.0, V(0, 0.6, 0), 1.0, 5); });
          if (t > s + 0.7) this.once('o' + i, () => { const c = this.bodies[i].head.position; this.spores.burst(c, 26, 1.0, null, 1.3, 5); });
        });
        P.eye = K.seg(t, 1.35, 1.55); P.wide = K.seg(t, 1.4, 1.55) * (1 - K.seg(t, 1.8, 2.05)); P.heat = 2.0 - K.seg(t, 1.0, 1.9);
        b.sway = 0.25 * K.jiggle(t, 7, 1.6); b.tilt = -0.25 * (1 - K.seg(t, 1.0, 1.5)); b.spread = K.lerp(0.5, 1, K.seg(t, 0.4, 1.3));
        ease = 18;
        if (t > 1.42) this.once('see', () => this.ring.start(this.at(0, 0.8, 0.1), 1.3 * this.size, 0.5, false));
      } else if (name === 'attack') {
        // Bends back; the slices come loose with a scream; each stem cracks like a whip and lets its slices fly.
        const w = K.smooth(K.seg(t, 0, 0.35)) * (1 - K.smooth(K.seg(t, 1.35, 1.7)));
        THROWS.forEach((q) => { const i = q.b === 0 ? 0 : (this.bodies[1].x > 0 ? 3 - q.b : q.b), j = t - q.go; P.whip[i] = -0.28 * K.smooth(K.seg(t, q.go - 0.45, q.go - 0.08)) * (1 - K.seg(t, q.go - 0.08, q.go + 0.02)) + (j > 0 ? 0.5 * Math.exp(-5 * j) * Math.cos(j * 7) : 0) + 0.5 * K.seg(t, q.go - 0.08, q.go) * (j <= 0 ? 1 : 0); });
        b.spread = 1 + 0.35 * w; b.mouth = w; b.turn *= 1 - w; b.roll = b.roll * (1 - w) + 0.02 * Math.sin(t * 40) * w; b.tilt = -0.12 * w;
        P.wide = w; P.heat = 1 + 1.3 * w;
        ease = 20;
        for (const q of this.shots) if (t > q.off) this.once('t' + q.ti + q.j, () => this.tear(q));
      } else if (name === 'block') {
        // All three bow and lay their caps together into one shield.
        const k = K.smooth(K.seg(t, 0, 0.16)) * (1 - K.smooth(K.seg(t, 0.85, 1.2)));
        b.tilt = 1.05 * k; b.push = 0.2 * k; b.spread = 1 - 0.45 * k; b.turn *= 1 - k; b.roll *= 1 - k;
        P.heat = 1 + 1.6 * k; P.squint = 0.5 * k; P.open = [1 + 0.22 * k, 1 + 0.3 * k, 1 + 0.35 * k];
        ease = 20;
      } else if (name === 'hit') {
        const d = Math.exp(-4.5 * t);
        b.push = -0.3 * d * Math.cos(t * 9); b.sway = 0.3 * K.jiggle(t, 12, 3.5); b.tilt = -0.5 * d; b.roll = 0.4 * K.jiggle(t, 10, 4); b.spread = 1 + 0.6 * d; b.mouth = d;
        P.flash = Math.exp(-9 * t); P.squint = 0.8 * d; P.heat = 1 + d;
        ease = 28;
      } else if (name === 'death') {
        // Turns dark from the foot up, the stems go limp, the caps close; then nothing but spores.
        const k = K.smooth(K.seg(t, 0.25, 1.3));
        b.wilt = k; b.mouth = 1 - K.seg(t, 0.5, 0.9); b.tilt = 0.7 * k; b.sway = 0.2 * K.jiggle(t, 9, 2); b.spread = 1 + 0.9 * k; b.push = -0.18 * Math.exp(-5 * t);
        P.flash = Math.exp(-8 * t); P.dead = K.seg(t, 0.2, 1.3); P.heat = 1 - 0.85 * P.dead; P.eye = (1 - K.seg(t, 0.7, 1.1)) * (0.7 + 0.3 * Math.sin(t * 50)); P.squint = 0.6 * k;
        P.open = [1 - 0.3 * k, 1 - 0.35 * k, 1 - 0.35 * k];
        ease = 14;
        if (t > 0.5 && t < 1.6) this.once('s' + Math.floor(t / 0.07), () => { const o = this.bodies[Math.floor(Math.random() * 3)]; this.spores.burst(o.head.position, 6, 0.6, null, 1.4, 5); });
        if (t > 1.6) this.once('gone', () => {
          this.show(false);
          for (const o of this.bodies) { const c = o.head.position; this.bits.burst(this.at(c.x, c.y, c.z), 13, 1.2); this.spores.burst(c, 30, 1.2, null, 1.6, 5); }
          this.spirit.start(this.at(0, 0.1, 0.05), 0.45 * this.size);
          this.ring.start(this.at(0, 0.03, 0), 1.5 * this.size, 0.6, true);
        });
      }
      const e = 1 - Math.exp(-dt * ease);
      for (const key in B) B[key] += (b[key] - B[key]) * e;
      this.apply(T, dt);
    }

    tear(q) {
      const o = this.bodies[q.b], head = o.head;
      head.updateMatrix();
      q.from.copy(q.c).applyMatrix4(head.matrix);
      q.q0.copy(head.quaternion); q.scale = head.scale.x;
      q.hover.set(o.x * 2.6 + (q.j - (q.b === 0 ? 1 : 0.5)) * 0.24, o.d.h + (q.b === 0 ? 0.3 : 0.28) + 0.05 * (q.j % 2), 0.2);
      q.on = true; q.t = 0; q.wait = q.go - q.off; q.slice.away = true; q.slice.grow = 0;
      this.spores.burst(q.from, 9, 0.8, V(0, 0.4, 0), 0.8, 4.5); this.bits.burst(this.at(q.from.x, q.from.y, q.from.z), 3, 0.9);
    }

    flyShots(T, dt) {
      for (const q of this.shots) {
        q.m.visible = q.g.visible = q.on;
        if (!q.on) continue;
        q.t += dt;
        const lift = K.easeOut(K.seg(q.t, 0, q.wait * 0.8)), k = K.seg(q.t, q.wait, q.wait + FLY), screen = this.aimScreen(q.nx, q.ny, q.to, q.nx * 0.5, 0.5 + q.ny, 1.35);
        q.p.lerpVectors(q.from, q.hover, lift); q.p.y += 0.02 * Math.sin(T * 6 + q.j * 2);
        const d = this.tmp.subVectors(q.to, q.p), D = d.length(); d.divideScalar(D);
        q.p.addScaledVector(d, k > 0 ? (screen ? this.screenPace(D, k) : k * k) * D : -0.08 * K.smooth(K.seg(q.t, q.wait * 0.7, q.wait)));
        q.p.x += Math.sin(k * Math.PI) * 0.16 * (q.j % 2 ? 1 : -1);   // they curve in, like thrown blades
        const spin = q.t * 3 + 14 * k + 6 * K.seg(q.t, q.wait * 0.6, q.wait), s = q.scale * (screen ? K.lerp(1, 0.55, k) : 1);
        q.m.quaternion.copy(q.q0).slerp(this.q.setFromEuler(this.e.set(1.2, 0, 0)), lift).multiply(this.q.setFromAxisAngle(UP, spin));
        q.m.scale.setScalar(s);
        q.m.position.copy(q.p).sub(this.tmp2.copy(q.c).multiplyScalar(s).applyQuaternion(q.m.quaternion));
        q.g.position.copy(q.p); q.g.scale.setScalar(0.4 * s / 0.2); q.g.material.opacity = 0.4 * lift;
        if (dt > 0 && k > 0 && k < 0.85) for (let i = 0; i < 3; i++) this.spores.emit(q.p, V((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, -0.2), 0.7, 4.5);
        if (k >= 1) {
          q.on = false; q.m.visible = q.g.visible = false;
          if (screen && this.opts.onScreenHit) this.opts.onScreenHit({ x: q.nx * 0.5 + 0.5, y: q.ny * 0.5 + 0.5, color: this.pale, power: 0.4, crack: false });
          else { const p = q.to.clone().multiplyScalar(this.size); this.bits.burst(p, 7, 1.4); this.ring.start(p, 0.7 * this.size, 0.35, false); this.spores.burst(q.to, 16, 1.2, null, 0.9, 5); }
        }
      }
    }

    apply(T, dt) {
      const B = this.B, P = this.P;
      this.bodies.forEach((o, i) => {
        const d = o.d, g = P.grow[i], ph = i * 1.9, h = d.h * Math.max(0.05, g) * (1 - 0.25 * B.wilt), side = Math.min(1, g) * (o.lean * B.spread + B.sway * (i ? 0.7 : 1) + 0.035 * Math.sin(T * 0.9 + ph)), fwd = Math.min(1, g) * (d.fwd + B.push + P.whip[i] + 0.03 * Math.sin(T * 0.75 + ph * 1.3));
        for (let k = 0; k < STEPS; k++) {
          const u = k / (STEPS - 1), p = o.pts[k], c = u * u, wave = Math.sin(u * Math.PI);
          p.set(o.x + side * (1.6 * c - 0.35 * wave) + 0.012 * Math.sin(T * 1.7 + ph - u * 4) * u, h * u * (1 - 0.32 * (side * side + fwd * fwd) * u), d.z + fwd * c * 0.9 - 0.06 * wave * (i ? 0.6 : 1) * Math.sign(fwd));
          if (B.wilt > 0.01) { const w = B.wilt * c; p.y -= h * 0.5 * w; p.x += (i === 0 ? 0.12 : Math.sign(o.x) * 0.14) * w; p.z += 0.2 * w; }
        }
        o.stem.through(o.pts, o.sizes, V(0, 0, 1));
        o.stem.mesh.visible = o.head.visible && g > 0.06;
        // The cup is an egg at first.
        const egg = 1 - K.seg(g, 0.1, 0.5); o.cup.scale.set(1 - 0.15 * egg, 1 + 0.6 * egg, 1 - 0.15 * egg);
        const top = o.pts[STEPS - 1], sk = o.pts[STEPS - (i ? 3 : 4)], dir = this.tmp.subVectors(top, o.pts[STEPS - 2]).normalize();
        o.skirt.position.lerpVectors(sk, o.pts[STEPS - 2], i ? 0.3 : 0.22); o.skirt.quaternion.setFromUnitVectors(UP, this.tmp2.subVectors(o.pts[STEPS - 2], sk).normalize());
        const sq = K.clamp(g, 0.01, 1), fl = 1 + 0.05 * Math.sin(T * 1.6 + ph) + 0.6 * Math.abs(P.whip[i]); o.skirt.scale.set(sq * fl, sq, sq * fl);
        o.head.position.copy(top);
        const breathe = 1 + 0.02 * Math.sin(T * 1.5 + ph), open = Math.max(0.05, P.open[i] * breathe), sc = d.cap * K.clamp(g * 1.2, 0.05, 1);
        const lay = B.tilt * (i ? 1.05 : 1) + (i ? 0.02 : -0.3) + P.whip[i] * 0.8;
        o.head.quaternion.setFromUnitVectors(UP, dir).multiply(this.q.setFromEuler(this.e.set(lay, B.turn * 0.6 + ph, B.roll * (i ? 0.7 : 1) - o.lean * 0.2, 'XZY')));
        o.head.scale.set(sc * (0.3 + 0.7 * open), sc * (1.5 - 0.5 * Math.min(1, open)), sc * (0.3 + 0.7 * open));
        o.head.position.addScaledVector(dir, -0.09 * sc);
        for (const s of o.slices) {
          if (s.away) { if (this.anim !== 'attack' || this.shots.every(q => q.slice !== s || !q.on)) s.away = false; else s.grow = 0; }
          if (!s.away && s.grow < 1) s.grow = Math.min(1, s.grow + dt * 1.7);
          const k = K.easeOutBack(s.grow); s.m.visible = s.grow > 0.01; s.m.scale.set(Math.max(0.01, k), Math.max(0.01, 0.4 + 0.6 * k), Math.max(0.01, k));
        }
      });

      // The face rides the great stem, between the skirt and the cap, and always looks out.
      const o = this.bodies[0], a = o.pts[STEPS - 3], c = o.pts[STEPS - 2];
      this.face.position.lerpVectors(a, c, 0.5);
      this.face.quaternion.setFromUnitVectors(UP, this.tmp.subVectors(c, a).normalize()).multiply(this.q.setFromEuler(this.e.set(0.05, B.turn, 0)));
      this.face.scale.setScalar(K.clamp(P.grow[0], 0.01, 1) * 1.4);
      let open = 1;
      const bt = this.time - this.blinkAt;
      if (bt > 0) { open = bt < 0.26 ? Math.abs(Math.cos(bt / 0.26 * Math.PI)) : 1; if (bt > 0.26) this.blinkAt = this.time + 2.5 + Math.random() * 4; }
      open = Math.max(0.06, Math.min(open, 1 - 0.75 * P.squint) * (1 + 0.55 * P.wide)) * K.clamp(P.eye * 3, 0.04, 1);
      for (const e of this.eyes) { e.ball.scale.y = 0.014 * open; e.pupil.scale.y = 0.0125 * Math.min(open, 1.3); e.pupil.scale.x = 0.0045 * (1 - 0.35 * P.wide); e.pupil.position.x = 0.006 * Math.sin(T * 0.53) * (1 - P.wide); }
      this.mouth.scale.set(0.013 + 0.004 * B.mouth, Math.max(0.0005, 0.03 * B.mouth), 0.006); this.mouth.visible = B.mouth > 0.04;

      this.flyShots(T, dt);

      const pulse = 0.88 + 0.12 * Math.sin(T * 1.4), die = P.dead;
      for (const m of this.mats) { m.userData.u.uHeat.value = P.heat * pulse; m.userData.u.uFlash.value.setRGB(0.65 * P.flash, 0.6 * P.flash, 0.5 * P.flash); }
      this.stemMat.color.set('#f1f2dc').lerp(this.tmpC || (this.tmpC = new THREE.Color('#2c2a1c')), die); this.capMat.color.set('#e6e8c4').lerp(this.tmpC, die); this.veilMat.color.set('#f1f2dc').lerp(this.tmpC, die);
      this.eyeMat.color.copy(this.eyeBase).multiplyScalar(Math.max(0.02, P.eye));
      this.eyeGlow.material.opacity = 0.3 * P.eye * Math.min(1, open);
      const here = this.face.visible ? 1 : 0, big = K.clamp(P.grow[0], 0, 1);
      this.halo.position.copy(o.head.position); this.halo.position.z -= 0.15; this.halo.material.opacity = here * K.clamp(0.17 * P.heat * big * pulse, 0, 0.5);
      if (dt > 0 && here && big > 0.9 && Math.random() < dt * 16 * P.heat) {
        const q = this.bodies[Math.floor(Math.random() * 3)], r = q.d.cap * Math.sqrt(Math.random()), w = Math.random() * TAU;
        this.spores.emit(this.tmp.copy(q.head.position).add(this.tmp2.set(Math.sin(w) * r, -0.03, Math.cos(w) * r)), V((Math.random() - 0.5) * 0.15, -0.12, (Math.random() - 0.5) * 0.15), 2.2, 3);
      }
      this.shadow.position.set(0, 0.008, 0.04 * this.size); this.shadow.material.opacity = 0.75 * here * Math.min(1, 0.3 + big);
      this.puddle.position.set(0, 0.012, 0.05); this.puddle.material.opacity = here * K.clamp(0.14 * P.heat, 0, 0.45);
    }

    tapCenter() { return this.group.localToWorld(this.at(0, 0.62, 0.05)); }
  }
  PaleWitch.DURATIONS = { appear: 2.1, attack: 2.1, block: 1.3, hit: 0.85, death: 2.6 };
  PaleWitch.prototype.tapRadius = 0.5;

  M.register({
    id: 'witch', name: 'Pale Witch', biome: 'mushroom', group: [1, 2], cls: PaleWitch,
    eyes: { color: '#dcffc8', r: 0.022, gap: 0.075, low: 0.85, high: 1.05 },
  });
})(typeof window !== 'undefined' ? window : globalThis);
