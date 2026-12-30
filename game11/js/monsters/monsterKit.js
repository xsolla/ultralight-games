/* Rogue Dice Caves — shared parts for monsters (GDD 10.4, 14.3).
 * Every monster is built in code from simple shapes and animated procedurally.
 * A monster has six animations: appear, idle, attack, block, hit (taking
 * damage) and death. A defeated monster breaks into glowing particles.
 *
 * RDC.Monsters.create(id, opts) returns a monster:
 *   group          THREE.Group standing on the floor, facing the camera
 *   play(name)     start an animation ('appear' | 'idle' | 'attack' | 'block' | 'hit' | 'death')
 *   update(dt)     advance by dt seconds (the lab scales dt for slow motion)
 *   anim           name of the animation that is playing ('dead' after death)
 *   tapCenter()    world point for tap tests; tapRadius in metres
 *   dispose()
 * opts: { parent, position, faceTo, biome, theme, seed, index, envMap,
 *         floorAt(x, z): floor height or null, so floor marks follow the uneven floor,
 *         camera: the player's camera, for attacks that fly at the screen,
 *         onScreenHit({ x, y, color, power, crack }): such an attack reached the screen
 *           (x, y are 0..1 from the bottom left; see render/screenGlass.js),
 *         crackChance: 0..1, replaces the monster's own chance to crack the screen } */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  // ---------------------------------------------------------------------------
  // Small math helpers for animation curves

  const K = {
    clamp(v, a, b) { return v < a ? a : v > b ? b : v; },
    lerp(a, b, t) { return a + (b - a) * t; },
    // 0..1 over [a, b]
    seg(t, a, b) { return K.clamp((t - a) / (b - a), 0, 1); },
    smooth(t) { return t * t * (3 - 2 * t); },
    easeOut(t) { return 1 - (1 - t) * (1 - t); },
    easeIn(t) { return t * t; },
    easeOutBack(t) { const c = 1.9; const u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; },
    // Damped wobble that starts at 0: good for jelly and impacts.
    jiggle(t, freq, decay) { return t <= 0 ? 0 : Math.exp(-decay * t) * Math.sin(freq * t); },
    // Hash noise in 0..1 for per-monster variety.
    hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); },
  };

  const ANIMS = ['appear', 'idle', 'attack', 'block', 'hit', 'death'];

  // ---------------------------------------------------------------------------
  // Base class: animation clock and hand-over between animations

  class MonsterBase {
    constructor(opts) {
      this.opts = opts;
      this.group = new THREE.Group();
      this.time = 0;
      this.anim = 'idle';
      this.animT = 0;
      this.disposables = [];
      this.fx = [];
      this.floorMarks = [];
      this.phase = K.hash((opts.seed || 1) + (opts.index || 0) * 7.7) * 100;
      if (opts.position) this.group.position.copy(opts.position);
      if (opts.faceTo) {
        const p = this.group.position;
        this.group.rotation.y = Math.atan2(opts.faceTo.x - p.x, opts.faceTo.z - p.z);
      }
      (opts.parent || new THREE.Group()).add(this.group);
    }

    own(...things) { this.disposables.push(...things); return things[0]; }

    // Length of each animation in seconds; idle loops.
    duration(name) { return (this.constructor.DURATIONS || {})[name] || 1; }

    play(name) {
      if (ANIMS.indexOf(name) < 0) return;
      if (this.anim === 'dead' && name !== 'appear') {
        // A dead monster comes back first, so every button shows something.
        this.anim = 'appear'; this.animT = 0; this.queued = name === 'idle' ? null : name;
        this.onStart('appear');
        return;
      }
      this.anim = name; this.animT = 0; this.queued = null;
      this.onStart(name);
    }

    update(dt) {
      this.time += dt;
      this.animT += dt;
      if (this.anim !== 'idle' && this.anim !== 'dead' && this.animT >= this.duration(this.anim)) {
        if (this.anim === 'death') { this.anim = 'dead'; this.animT = 0; this.onStart('dead'); }
        else {
          const next = this.queued || 'idle';
          this.queued = null;
          this.anim = next; this.animT = 0; this.onStart(next);
        }
      }
      this.pose(this.anim, this.animT, dt);
      for (const f of this.fx) f.update(dt);
      for (const m of this.floorMarks) if (m.visible && m.userData.onFloor) this.drape(m);
    }

    // Floor height around the monster, relative to its feet, from a grid sampled once.
    floorHeight(x, z) {
      const N = 33, STEP = 0.15, R = (N - 1) / 2 * STEP;   // 2.4 m each way: the Golem's slam lands far ahead
      if (!this.floorGrid) {
        const g = this.floorGrid = new Float32Array(N * N), p = this.group.position, a = this.group.rotation.y;
        const c = Math.cos(a), s = Math.sin(a);
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const lx = i * STEP - R, lz = j * STEP - R;
          const h = this.opts.floorAt ? this.opts.floorAt(p.x + lx * c + lz * s, p.z - lx * s + lz * c) : null;
          g[j * N + i] = h === null || h === undefined ? 0 : h - p.y;
        }
      }
      const fx = K.clamp((x + R) / STEP, 0, N - 1.001), fz = K.clamp((z + R) / STEP, 0, N - 1.001);
      const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, g = this.floorGrid, b = j * N + i;
      return K.lerp(K.lerp(g[b], g[b + 1], tx), K.lerp(g[b + N], g[b + N + 1], tx), tz);
    }

    // Lay a flat mark (a plane turned to face up) over the bumps of the floor.
    drape(mesh) {
      const at = mesh.geometry.attributes.position, p = mesh.position, s = mesh.scale;
      const c = Math.cos(mesh.rotation.z), n = Math.sin(mesh.rotation.z);
      for (let i = 0; i < at.count; i++) {
        const u = at.getX(i) * s.x, v = at.getY(i) * s.y;
        at.setZ(i, this.floorHeight(p.x + c * u - n * v, p.z - n * u - c * v) / (s.z || 1));
      }
      at.needsUpdate = true;
    }

    // Register a plane mesh that must follow the floor.
    onFloor(mesh) {
      mesh.userData.onFloor = true;
      mesh.frustumCulled = false;
      this.floorMarks.push(mesh);
      return mesh;
    }

    onStart() {}
    pose() {}
    // Run fn once per animation; onStart must reset this.fired.
    once(key, fn) { if (!this.fired[key]) { this.fired[key] = true; fn(); } }
    // A point given in the monster's own units, in its group's space.
    at(x, y, z) { return new THREE.Vector3(x * this.size, y * this.size, z * this.size); }
    tapCenter() { return this.group.localToWorld(new THREE.Vector3(0, 0.3, 0)); }

    dispose() {
      if (this.group.parent) this.group.parent.remove(this.group);
      for (const f of this.fx) f.dispose();
      for (const d of this.disposables) if (d && d.dispose) d.dispose();
      this.disposables.length = 0;
    }
  }

  // ---------------------------------------------------------------------------
  // Floor decals: a soft contact shadow and a coloured glow puddle

  let shadowTex = null;
  function shadowTexture() {
    if (shadowTex) return shadowTex;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.85)');
    gr.addColorStop(0.55, 'rgba(0,0,0,0.45)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    shadowTex = new THREE.CanvasTexture(c);
    return shadowTex;
  }

  function floorDecal(owner, kind, color, size) {
    const additive = kind === 'glow';
    const mat = owner.own(new THREE.MeshBasicMaterial({
      map: additive ? RDC.Mat.glowTexture() : shadowTexture(), color: color || 0xffffff,
      transparent: true, depthWrite: false, opacity: additive ? 0.5 : 0.75,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    const m = owner.onFloor(new THREE.Mesh(owner.own(new THREE.PlaneGeometry(size, size, 12, 12)), mat));
    m.rotation.x = -Math.PI / 2;
    m.position.y = additive ? 0.012 : 0.008;
    m.renderOrder = additive ? 8 : 2;
    owner.group.add(m);
    return m;
  }

  function glowSprite(owner, color, size, opacity) {
    const mat = owner.own(new THREE.SpriteMaterial({ map: RDC.Mat.glowTexture(), color, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: opacity === undefined ? 0.6 : opacity }));
    const s = new THREE.Sprite(mat);
    s.scale.set(size, size, 1);
    s.renderOrder = 12;
    return s;
  }

  // ---------------------------------------------------------------------------
  // Droplets: small glowing blobs thrown out on impacts; they land and fade.

  class Droplets {
    // shard: true throws tumbling crystal chips instead of round drops.
    constructor(owner, color, count, shard) {
      this.max = count || 28;
      this.items = [];
      this.shard = !!shard;
      const geom = owner.own(shard ? new THREE.OctahedronGeometry(1, 0) : new THREE.SphereGeometry(1, 10, 8));
      const mat = owner.own(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: shard ? 1.4 : 0.9,
        roughness: 0.2, transparent: true, opacity: 0.85, flatShading: !!shard }));
      this.mesh = new THREE.InstancedMesh(geom, mat, this.max);
      this.mesh.frustumCulled = false;
      this.mesh.renderOrder = 11;
      this.mesh.count = 0;
      owner.group.add(this.mesh);
      this.m4 = new THREE.Matrix4();
      this.q = new THREE.Quaternion();
      this.s = new THREE.Vector3();
    }
    // origin: local point; dir: local vector the burst favours.
    burst(origin, n, speed, dir, rng) {
      const r = rng || Math.random;
      for (let i = 0; i < n; i++) {
        if (this.items.length >= this.max) this.items.shift();
        const a = r() * Math.PI * 2, up = 0.6 + r() * 0.9;
        const v = new THREE.Vector3(Math.cos(a), up, Math.sin(a)).multiplyScalar(speed * (0.5 + r() * 0.7));
        if (dir) v.addScaledVector(dir, speed * 0.8);
        this.items.push({ p: origin.clone(), v, size: 0.025 + r() * 0.04, life: 0, landed: false,
          q: new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6.3, r() * 6.3, r() * 6.3)),
          spin: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), w: 6 + r() * 10 });
      }
    }
    update(dt) {
      let n = 0;
      for (const d of this.items) {
        d.life += dt;
        if (!d.landed) {
          d.v.y -= 6.5 * dt;
          d.p.addScaledVector(d.v, dt);
          if (d.p.y <= d.size * 0.3) { d.p.y = d.size * 0.25; d.landed = true; d.landT = d.life; }
        }
      }
      this.items = this.items.filter(d => !d.landed || d.life - d.landT < 1.2);
      for (const d of this.items) {
        const fade = d.landed ? 1 - (d.life - d.landT) / 1.2 : 1;
        if (this.shard) {
          if (!d.landed) d.q.multiply(this.q.setFromAxisAngle(d.spin, d.w * dt));
          this.s.set(d.size * 0.6 * fade, d.size * 1.3 * fade, d.size * 0.6 * fade);
          this.m4.compose(d.p, d.q, this.s);
          this.mesh.setMatrixAt(n++, this.m4);
          continue;
        }
        if (d.landed) this.s.set(d.size * 1.8 * fade, d.size * 0.35 * fade, d.size * 1.8 * fade);
        else { const st = 1 + Math.min(0.8, d.v.length() * 0.12); this.s.set(d.size / Math.sqrt(st), d.size * st, d.size / Math.sqrt(st)); }
        this.m4.compose(d.p, this.q.identity(), this.s);
        this.mesh.setMatrixAt(n++, this.m4);
      }
      this.mesh.count = n;
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    dispose() {}
  }

  // ---------------------------------------------------------------------------
  // Spirit particles: the glowing pieces a defeated monster breaks into.

  class SpiritBurst {
    constructor(owner, color, count) {
      this.n = count || 110;
      this.t = -1;
      const pos = new Float32Array(this.n * 3), seed = new Float32Array(this.n);
      for (let i = 0; i < this.n; i++) seed[i] = K.hash(i * 3.13 + owner.phase);
      const geom = owner.own(new THREE.BufferGeometry());
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geom.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      this.mat = owner.own(new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color(color) }, uOrigin: { value: new THREE.Vector3() },
          uSpread: { value: 0.35 }, uScale: { value: (window.devicePixelRatio || 1) * window.innerHeight / 900 } },
        vertexShader: `
          attribute float aSeed; uniform float uT; uniform vec3 uOrigin; uniform float uSpread; uniform float uScale;
          varying float vA;
          void main() {
            float s = aSeed;
            float t = max(0.0, uT - s * 0.35);
            float a = s * 40.0 + t * (1.5 + s * 2.0);
            float r = uSpread * (0.3 + 0.7 * fract(s * 7.0)) * (1.0 + t * 0.9);
            vec3 p = uOrigin + vec3(cos(a) * r, t * (0.5 + s * 0.9) + fract(s * 13.0) * 0.4, sin(a) * r);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = uScale * (2.0 + fract(s * 5.0) * 4.0) * (6.0 / -mv.z) * (1.0 - smoothstep(0.6, 1.6, t));
            vA = smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.7, 1.6, t)) * step(0.0, uT - s * 0.35);
          }`,
        fragmentShader: `
          uniform vec3 uColor; varying float vA;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float a = smoothstep(0.5, 0.0, d);
            gl_FragColor = vec4(uColor * (1.6 + 1.4 * a), a * vA);
            #include <colorspace_fragment>
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      this.points = new THREE.Points(geom, this.mat);
      this.points.frustumCulled = false;
      this.points.renderOrder = 13;
      this.points.visible = false;
      owner.group.add(this.points);
    }
    start(origin, spread) {
      this.t = 0;
      this.mat.uniforms.uOrigin.value.copy(origin);
      this.mat.uniforms.uSpread.value = spread || 0.35;
      this.points.visible = true;
    }
    stop() { this.t = -1; this.points.visible = false; }
    update(dt) {
      if (this.t < 0) return;
      this.t += dt;
      this.mat.uniforms.uT.value = this.t;
      if (this.t > 2.4) this.stop();
    }
    dispose() {}
  }

  // ---------------------------------------------------------------------------
  // Expanding ring (block pulses, landings)

  class Ring {
    constructor(owner, color) {
      this.mat = owner.own(new THREE.MeshBasicMaterial({ map: RDC.Mat.ringTexture(), color, transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide }));
      this.mesh = owner.onFloor(new THREE.Mesh(owner.own(new THREE.PlaneGeometry(1, 1, 16, 16)), this.mat));
      this.mesh.renderOrder = 12;
      this.mesh.visible = false;
      owner.group.add(this.mesh);
      this.t = -1;
    }
    // flat: lies on the floor; otherwise stands facing the camera (+z).
    start(pos, size, dur, flat) {
      this.t = 0; this.size = size; this.dur = dur || 0.5;
      this.mesh.position.copy(pos);
      this.mesh.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0);
      if (!flat && this.mesh.userData.onFloor) {
        // It lay on the floor last time: make it flat again.
        const at = this.mesh.geometry.attributes.position;
        for (let i = 0; i < at.count; i++) at.setZ(i, 0);
        at.needsUpdate = true;
      }
      this.mesh.userData.onFloor = !!flat;
      this.mesh.visible = true;
    }
    update(dt) {
      if (this.t < 0) return;
      this.t += dt;
      const k = this.t / this.dur;
      if (k >= 1) { this.t = -1; this.mesh.visible = false; return; }
      const s = this.size * (0.4 + 0.8 * K.easeOut(k));
      this.mesh.scale.set(s, s, s);
      this.mat.opacity = 0.9 * (1 - k);
    }
    dispose() {}
  }

  // ---------------------------------------------------------------------------
  // Rim-lit material: a standard material with a coloured rim light and a hit
  // flash (userData.u.uRim / uFlash). With `veins` it also glows along thin
  // noise cracks in the object's own space (userData.u.uVein).
  // o: { color, roughness, metalness, flat, rim, rimPow, veins: { color, freq, width }, transparent, opacity, side, key }

  function rimMaterial(owner, o) {
    const m = owner.own(new THREE.MeshStandardMaterial({
      color: o.color, roughness: o.roughness === undefined ? 0.6 : o.roughness, metalness: o.metalness || 0,
      flatShading: !!o.flat, transparent: !!o.transparent, opacity: o.opacity === undefined ? 1 : o.opacity,
      side: o.side || THREE.FrontSide, depthWrite: o.depthWrite === undefined ? true : o.depthWrite,
    }));
    const u = {
      uRim: { value: new THREE.Color(o.rim || '#000000') },
      uFlash: { value: new THREE.Color(0, 0, 0) },
      uVein: { value: new THREE.Color(o.veins ? o.veins.color : '#000000') },
    };
    m.userData.u = u;
    const veins = !!o.veins, pow = (o.rimPow || 2.4).toFixed(2);
    const freq = veins ? (o.veins.freq || 6).toFixed(2) : '1.0', width = veins ? (o.veins.width || 0.035).toFixed(3) : '0.0';
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.uniforms.uTime = RDC.Mat.shared.uTime;
      if (veins) {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vRdcObj;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRdcObj = position;');
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uRim;\nuniform vec3 uFlash;\nuniform vec3 uVein;\nuniform float uTime;\n' +
          (veins ? '#define RDC_OCT 2\nvarying vec3 vRdcObj;\n' + RDC.Mat.glsl.NOISE_GLSL : ''))
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float rdcRim = pow(max(0.0, 1.0 - abs(dot(normalize(vViewPosition), normal))), ' + pow + ');\n' +
          'totalEmissiveRadiance += uRim * (0.1 + 1.3 * rdcRim) + uFlash;\n' +
          (veins ? 'float rdcV = abs(rdcNoise(vRdcObj * ' + freq + ') - 0.5) + 0.25 * abs(rdcNoise(vRdcObj * ' + freq + ' * 2.7) - 0.5);\n' +
            'float rdcCrack = 1.0 - smoothstep(0.0, ' + width + ', rdcV);\n' +
            'totalEmissiveRadiance += uVein * rdcCrack * (0.75 + 0.25 * sin(uTime * 2.0 + vRdcObj.y * 9.0));\n' : ''));
    };
    m.customProgramCacheKey = () => 'rdc-rim' + (veins ? 'v' + freq + width : '') + pow + (o.key || '');
    return m;
  }

  // ---------------------------------------------------------------------------
  // Point cloud: soft glowing dots whose positions the caller fills each frame.

  class PointCloud {
    constructor(owner, color, max, parent) {
      this.max = max; this.n = 0;
      this.pos = new Float32Array(max * 3);
      this.size = new Float32Array(max);
      this.alpha = new Float32Array(max);
      const geom = owner.own(new THREE.BufferGeometry());
      this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
      this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
      this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
      geom.setAttribute('position', this.aPos);
      geom.setAttribute('aSize', this.aSize);
      geom.setAttribute('aAlpha', this.aAlpha);
      geom.setDrawRange(0, 0);
      this.geom = geom;
      this.mat = owner.own(new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(color) },
          uScale: { value: (window.devicePixelRatio || 1) * window.innerHeight / 900 } },
        vertexShader: `
          attribute float aSize; attribute float aAlpha; uniform float uScale; varying float vA;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = uScale * aSize * (6.0 / max(0.2, -mv.z));
            vA = aAlpha;
          }`,
        fragmentShader: `
          uniform vec3 uColor; varying float vA;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float a = smoothstep(0.5, 0.0, d);
            gl_FragColor = vec4(uColor * (1.4 + 1.6 * a * a), a * vA);
            #include <colorspace_fragment>
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      this.points = new THREE.Points(geom, this.mat);
      this.points.frustumCulled = false;
      this.points.renderOrder = 13;
      (parent || owner.group).add(this.points);
    }
    begin() { this.n = 0; }
    add(x, y, z, size, alpha) {
      if (this.n >= this.max || alpha <= 0.002) return;
      const i = this.n++;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.size[i] = size; this.alpha[i] = alpha;
    }
    end() {
      this.geom.setDrawRange(0, this.n);
      this.aPos.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = true;
    }
    update() {}
    dispose() {}
  }

  // ---------------------------------------------------------------------------
  // Sparks and motes: short-lived points that drift, rise or fall and fade.

  class Sparks {
    // o: { buoy (upward pull), drag, flicker, parent }
    constructor(owner, color, max, o) {
      o = o || {};
      this.cloud = new PointCloud(owner, color, max, o.parent);
      this.max = max; this.items = [];
      this.buoy = o.buoy === undefined ? 0.8 : o.buoy;
      this.drag = o.drag === undefined ? 1.6 : o.drag;
      this.flicker = o.flicker === undefined ? 0.5 : o.flicker;
    }
    emit(p, v, life, size) {
      if (this.items.length >= this.max) this.items.shift();
      this.items.push({ p: p.clone(), v: v.clone(), t: 0, life: life || 0.8, size: size || 3, ph: Math.random() * 20 });
    }
    burst(origin, n, speed, dir, life, size) {
      for (let i = 0; i < n; i++) {
        const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize()
          .multiplyScalar(speed * (0.4 + Math.random() * 0.8));
        if (dir) v.addScaledVector(dir, speed);
        this.emit(origin, v, (life || 0.8) * (0.6 + Math.random() * 0.7), (size || 3) * (0.6 + Math.random() * 0.8));
      }
    }
    update(dt) {
      const c = this.cloud;
      c.begin();
      const keep = [];
      for (const s of this.items) {
        s.t += dt;
        if (s.t >= s.life) continue;
        s.v.y += this.buoy * dt;
        s.v.multiplyScalar(Math.exp(-this.drag * dt));
        s.p.addScaledVector(s.v, dt);
        const k = s.t / s.life;
        const fl = 1 - this.flicker * (0.5 + 0.5 * Math.sin(s.ph + s.t * 40));
        c.add(s.p.x, s.p.y, s.p.z, s.size * (1 - 0.5 * k), (1 - k) * (1 - k) * fl);
        keep.push(s);
      }
      this.items = keep;
      c.end();
    }
    clear() { this.items.length = 0; }
    dispose() {}
  }

  // ---------------------------------------------------------------------------
  // Limbs: rough lumps, two-bone joints and feet that stay planted

  // A rough rounded lump of radius 1; scale the mesh to shape it.
  function lump(owner, seed, rough, detail) {
    const g = owner.own(new THREE.IcosahedronGeometry(1, detail === undefined ? 2 : detail));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = K.hash(Math.round(x * 100) * 0.129 + Math.round(y * 100) * 0.782 + Math.round(z * 100) * 0.377 + seed);
      const k = 1 + (n - 0.5) * (rough === undefined ? 0.16 : rough);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals();
    return g;
  }

  const _d = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

  // Middle joint of a two-bone limb from a to c, bending toward `pole`.
  function knee(out, a, c, l1, l2, pole) {
    _d.subVectors(c, a);
    const dist = Math.max(1e-4, _d.length());
    _d.divideScalar(dist);
    const len = Math.min(dist, (l1 + l2) * 0.999);
    const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
    return out.copy(a).addScaledVector(_d, x).addScaledVector(_p, h);
  }

  // Stretch a radius-1 mesh between two points, `r` thick.
  function placeBone(mesh, a, b, r, over) {
    _d.subVectors(b, a);
    const len = Math.max(1e-4, _d.length());
    mesh.position.copy(a).addScaledVector(_d, 0.5);
    mesh.quaternion.setFromUnitVectors(_up, _d.divideScalar(len));
    mesh.scale.set(r, len * 0.5 * (over || 1.12), r);
  }

  // Feet that stand still and step only when the body has moved away from them.
  // homes: [{ x, z, pair }]; feet of one pair step together, pairs take turns.
  class Walker {
    constructor(owner, homes, o) {
      this.owner = owner;
      this.o = Object.assign({ reach: 0.12, time: 0.2, lift: 0.09 }, o);
      this.feet = homes.map(h => ({ h, p: new THREE.Vector3(h.x, 0, h.z), from: new THREE.Vector3(), to: new THREE.Vector3(), k: 1, landed: false }));
      this.x = this.z = 0;
    }
    home(f, x, z, yaw, out) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      return out.set(x + c * f.h.x + s * f.h.z, 0, z - s * f.h.x + c * f.h.z);
    }
    ground(p) { const k = this.owner.size || 1; return this.owner.floorHeight(p.x * k, p.z * k) / k; }
    // Put every foot at its home at once (appearing, landing).
    place(x, z, yaw) {
      for (const f of this.feet) { this.home(f, x, z, yaw, f.p); f.p.y = this.ground(f.p); f.k = 1; }
      this.x = x; this.z = z;
    }
    update(dt, x, z, yaw) {
      const o = this.o, vx = dt > 0 ? (x - this.x) / dt : 0, vz = dt > 0 ? (z - this.z) / dt : 0;
      this.x = x; this.z = z;
      const moving = this.feet.filter(f => f.k < 1).map(f => f.h.pair);
      for (const f of this.feet) {
        this.home(f, x, z, yaw, _p);
        _p.x += vx * o.time * 0.6; _p.z += vz * o.time * 0.6;
        f.landed = false;
        if (f.k >= 1) {
          const d = Math.hypot(f.p.x - _p.x, f.p.z - _p.z);
          if (d > o.reach && (d > o.reach * 2.4 || !moving.some(m => m !== f.h.pair))) { f.k = 0; f.from.copy(f.p); moving.push(f.h.pair); }
          continue;
        }
        f.k = Math.min(1, f.k + dt / o.time);
        f.p.lerpVectors(f.from, _p, K.smooth(f.k));
        f.p.y = this.ground(f.p) + o.lift * Math.sin(Math.PI * f.k);
        f.landed = f.k >= 1;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Registry

  const defs = {};
  const ORDER = [
    { id: 'slime', name: 'Cave Slime' },
    { id: 'spider', name: 'Crystal Spider' },
    { id: 'golem', name: 'Stone Golem' },
    { id: 'puff', name: 'Spore Puff' },
    { id: 'shaman', name: 'Mushroom Shaman' },
    { id: 'bat', name: 'Ember Bat' },
    { id: 'hound', name: 'Magma Hound' },
    { id: 'wisp', name: 'Frost Wisp' },
    { id: 'crab', name: 'Ice Crab' },
    { id: 'spirit', name: 'Deep Spirit' },
  ];

  RDC.Monsters = {
    K, ANIMS, ORDER, defs, MonsterBase, Droplets, SpiritBurst, Ring, floorDecal, glowSprite,
    rimMaterial, PointCloud, Sparks, lump, knee, placeBone, Walker,
    // def: { id, name, biome, group: [min, max], elite, cls, eyes: { color, r, gap, low, high, round } }
    register(def) { defs[def.id] = def; },
    create(id, opts) { const d = defs[id]; return d ? new d.cls(opts, d) : null; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
