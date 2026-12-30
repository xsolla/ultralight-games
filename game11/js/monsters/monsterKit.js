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
 *         quality: 'low', 'medium' or 'high': how many layers the fur has,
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

  const GLASS = 0.45;   // metres from the camera to the "glass" that thrown things hit
  const _fwd = new THREE.Vector3();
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

    // Where a thing thrown at the player's screen flies, in the units of this.rig: the point nx, ny (-1..1) of the screen.
    // Without a camera, or seen from the side (lab), it is the given point in front of the monster and false comes back.
    aimScreen(nx, ny, out, x, y, z) {
      const cam = this.opts.camera;
      if (cam) {
        cam.updateMatrixWorld();
        this.rig.updateWorldMatrix(true, false);
        out.set(nx, ny, 0.5).unproject(cam).sub(cam.position);
        out.multiplyScalar(GLASS / out.dot(cam.getWorldDirection(_fwd))).add(cam.position);
        this.rig.worldToLocal(out);
        if (out.z > 1.1 && Math.abs(out.x) < out.z) return true;
      }
      out.set(x, y, z);
      return false;
    }
    // How far along its way of length d such a thing is, so that it grows on the screen at an even pace. k: 0..1 of the time
    screenPace(d, k) { const near = GLASS / this.size, left = 1 / K.lerp(1 / (d + near), 1 / near, k * k * (1.6 * k - 0.6 * k * k)); return K.clamp((d + near - left) / d, 0, 1); }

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
  // Tube: a smooth body along a curve, rebuilt whenever the curve moves (necks, tails, limbs, stems, snakes).
  // Fill ring[i] = { p centre, w, h half sizes to the side and up, n roughly where the back points }, or call
  // through(); then build(). Every point knows its place on the skin: aSkin = (metres along the body at rest, angle, 0..1
  // along); angle 0 is the right side, PI / 2 the back, -PI / 2 the belly.

  const _t = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3();
  class Tube {
    constructor(owner, mat, rings, sides, parent, length) {
      this.n = rings; this.m = sides;
      this.ring = Array.from({ length: rings }, () => ({ p: new THREE.Vector3(), w: 0.05, h: 0.05, n: new THREE.Vector3(0, 1, 0) }));
      const count = rings * (sides + 1), skin = new Float32Array(count * 3), idx = [];
      for (let i = 0; i < rings; i++) for (let j = 0; j <= sides; j++) {
        const o = (i * (sides + 1) + j) * 3;
        // The seam runs along the belly, where nobody looks.
        skin[o] = i / (rings - 1) * (length || 1); skin[o + 1] = (j / sides - 0.25) * Math.PI * 2; skin[o + 2] = i / (rings - 1);
        if (i < rings - 1 && j < sides) { const a = i * (sides + 1) + j, b = a + sides + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      }
      this.cos = []; this.sin = [];
      for (let j = 0; j <= sides; j++) { const a = (j / sides - 0.25) * Math.PI * 2; this.cos.push(Math.cos(a)); this.sin.push(Math.sin(a)); }
      const g = this.geom = owner.own(new THREE.BufferGeometry());
      this.pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
      this.nor = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor);
      g.setAttribute('aSkin', new THREE.BufferAttribute(skin, 3)); g.setIndex(idx);
      this.mesh = new THREE.Mesh(g, mat);
      this.mesh.frustumCulled = false;
      (parent || owner.group).add(this.mesh);
    }
    // A smooth curve through the points. sizes: [w, h] or one number for each point; hint: where the back points, one vector or one for each point.
    through(pts, sizes, hint) {
      const L = pts.length - 1;
      for (let i = 0; i < this.n; i++) {
        const u = i / (this.n - 1) * L, k = Math.min(L - 1, Math.floor(u)), t = u - k, r = this.ring[i];
        const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], d = pts[Math.min(L, k + 2)], t2 = t * t, t3 = t2 * t;
        const f0 = -0.5 * t3 + t2 - 0.5 * t, f1 = 1.5 * t3 - 2.5 * t2 + 1, f2 = -1.5 * t3 + 2 * t2 + 0.5 * t, f3 = 0.5 * t3 - 0.5 * t2;
        r.p.set(a.x * f0 + b.x * f1 + c.x * f2 + d.x * f3, a.y * f0 + b.y * f1 + c.y * f2 + d.y * f3, a.z * f0 + b.z * f1 + c.z * f2 + d.z * f3);
        const q = K.smooth(t), s0 = sizes[k], s1 = sizes[k + 1];
        r.w = K.lerp(s0.length ? s0[0] : s0, s1.length ? s1[0] : s1, q); r.h = K.lerp(s0.length ? s0[1] : s0, s1.length ? s1[1] : s1, q);
        if (hint) { if (hint.isVector3) r.n.copy(hint); else r.n.lerpVectors(hint[k], hint[k + 1], t); }
      }
      this.build();
    }
    build() {
      const P = this.pos.array, N = this.nor.array, R = this.ring, n = this.n, m = this.m;
      let o = 0;
      for (let i = 0; i < n; i++) {
        const r = R[i], a = R[Math.max(0, i - 1)], b = R[Math.min(n - 1, i + 1)];
        _t.subVectors(b.p, a.p);
        const len = Math.max(1e-5, _t.length());
        _t.divideScalar(len);
        _s.crossVectors(r.n, _t);
        if (_s.lengthSq() < 1e-6) _s.set(1, 0, 0);
        _s.normalize(); _n.crossVectors(_t, _s);
        const dw = (b.w - a.w) / len, dh = (b.h - a.h) / len, w = Math.max(1e-4, r.w), h = Math.max(1e-4, r.h);
        for (let j = 0; j <= m; j++, o += 3) {
          const c = this.cos[j], s = this.sin[j];
          P[o] = r.p.x + _s.x * c * w + _n.x * s * h; P[o + 1] = r.p.y + _s.y * c * w + _n.y * s * h; P[o + 2] = r.p.z + _s.z * c * w + _n.z * s * h;
          let nx = c * h, ny = s * w;
          const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
          const k = -K.clamp(dw * c * c + dh * s * s, -3, 3), q = 1 / Math.hypot(1, k);
          N[o] = (_s.x * nx + _n.x * ny + _t.x * k) * q; N[o + 1] = (_s.y * nx + _n.y * ny + _t.y * k) * q; N[o + 2] = (_s.z * nx + _n.z * ny + _t.z * k) * q;
        }
      }
      this.pos.needsUpdate = this.nor.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------------------
  // Skin material: standard lighting with a pattern written in GLSL, bumps, glow, rim light and hit flash.
  // o.glsl defines  void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h)
  //   s = aSkin, p = the point in the object's own space, h = height of the surface in metres (makes the bumps)
  // It may use uTime, uHot (color), uHeat (number), rdcNoise(vec3) and h3(vec3) (random 0..1).
  // o: { color, roughness, metalness, rim, rimPow, hot, glsl, key, flat, side, envMap, env, fur: { len, layers, freq } }
  // With fur the geometry must come from furGeometry().

  function skinMaterial(owner, o) {
    const m = owner.own(new THREE.MeshStandardMaterial({ color: o.color, roughness: o.roughness === undefined ? 0.6 : o.roughness, metalness: o.metalness || 0,
      flatShading: !!o.flat, side: o.side || THREE.FrontSide, envMap: o.envMap || null, envMapIntensity: o.env === undefined ? 0.5 : o.env }));
    const u = m.userData.u = { uRim: { value: new THREE.Color(o.rim || '#000000') }, uFlash: { value: new THREE.Color(0, 0, 0) },
      uHot: { value: new THREE.Color(o.hot || '#000000') }, uHeat: { value: 1 }, uFur: { value: new THREE.Vector4(o.fur ? o.fur.len : 0, o.fur ? o.fur.freq : 1, 0, 0) } };
    const pow = (o.rimPow || 2.4).toFixed(2), fur = !!o.fur;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.uniforms.uTime = RDC.Mat.shared.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aSkin;\nvarying vec3 vSkin;\nvarying vec3 vObj;\n' + (fur ? 'attribute float aLayer;\nvarying float vLayer;\nuniform vec4 uFur;\n' : ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = aSkin; vObj = position;\n' +
          (fur ? 'vLayer = aLayer; transformed += (objectNormal * aLayer + vec3(uFur.z, -0.55, uFur.w) * aLayer * aLayer) * uFur.x * aSkin.z;\n' : ''));
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n#define RDC_OCT 2\nuniform vec3 uRim, uFlash, uHot;\nuniform float uHeat, uTime;\nvarying vec3 vSkin;\nvarying vec3 vObj;\n' + (fur ? 'varying float vLayer;\nuniform vec4 uFur;\n' : '') +
          RDC.Mat.glsl.NOISE_GLSL + '\nfloat h3(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' + o.glsl)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' +
          'vec3 sCol = diffuseColor.rgb, sGlow = vec3(0.0); float sRough = roughness, sH = 0.0;\nskin(vSkin, vObj, sCol, sGlow, sRough, sH);\n' +
          // The height one pixel to the right and one up: smoother than dFdx(sH), which gives every 2 x 2 pixels one slope.
          (fur || o.flat ? 'float sHx = 0.0, sHy = 0.0;\n' : 'float sHx = 0.0, sHy = 0.0; { vec3 c0 = diffuseColor.rgb, g0 = vec3(0.0); float r0 = roughness; skin(vSkin + dFdx(vSkin), vObj + dFdx(vObj), c0, g0, r0, sHx); skin(vSkin + dFdy(vSkin), vObj + dFdy(vObj), c0, g0, r0, sHy); sHx -= sH; sHy -= sH; }\n') +
          // A strand of fur stands in every small cell; higher layers cut thinner slices of it.
          (fur ? 'if (vLayer > 0.0) { if (vSkin.z < 0.05) discard; vec3 c = vObj * uFur.y, i = floor(c - 0.5); float near = 9.0; for (int k = 0; k < 8; k++) { vec3 g = i + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1)); vec3 q = g + 0.25 + 0.5 * vec3(h3(g), h3(g + 7.1), h3(g + 3.7)); near = min(near, distance(c, q) + 0.25 * h3(g + 1.3)); }\n' +
            'if (near > 0.72 * (1.0 - 0.8 * vLayer) + 0.06) discard; }\nsCol *= 0.5 + 0.75 * vLayer;\n' : '') +
          'diffuseColor.rgb = sCol;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(sRough, 0.05, 1.0);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' +
          '{ vec3 px = dFdx(vViewPosition) * -1.0, py = dFdy(vViewPosition) * -1.0, r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1) * faceDirection;\n' +
          'vec3 g = sign(det) * (sHx * r1 + sHy * r2); vec3 bent = abs(det) * normal - g; if (dot(bent, bent) > 1e-20) normal = normalize(bent); }')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float rdcRim = pow(max(0.0, 1.0 - abs(dot(normalize(vViewPosition), normal))), ' + pow + ');\ntotalEmissiveRadiance += uRim * (0.1 + 1.3 * rdcRim) + uFlash + sGlow;');
    };
    m.customProgramCacheKey = () => 'rdc-skin-' + o.key + pow + fur;
    return m;
  }

  // Gives any geometry the aSkin attribute (from its own points: fn(x, y, z) returns [a, b, c]).
  function addSkin(geom, fn) {
    const p = geom.attributes.position, a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) a.set(fn ? fn(p.getX(i), p.getY(i), p.getZ(i)) : [0, 0, 1], i * 3);
    geom.setAttribute('aSkin', new THREE.BufferAttribute(a, 3));
    return geom;
  }

  // The same surface many times, one layer over another: layer 0 is the skin, the others are slices of the fur.
  // aSkin.z is the length of the fur there, 0..1 (see addSkin).
  function furGeometry(owner, geom, layers) {
    const g = owner.own(new THREE.InstancedBufferGeometry()), l = new Float32Array(layers + 1);
    for (const k in geom.attributes) g.setAttribute(k, geom.attributes[k]);
    if (geom.index) g.setIndex(geom.index);
    for (let i = 0; i <= layers; i++) l[i] = i / layers;
    g.setAttribute('aLayer', new THREE.InstancedBufferAttribute(l, 1));
    g.instanceCount = layers + 1;
    return g;
  }

  // A six-sided crystal of radius 1 from y = 0 to y = 1; aSkin.x is the height on it.
  function crystalGeometry(owner, sides) {
    const g = new THREE.LatheGeometry([[0.0001, 0], [0.62, 0], [0.98, 0.42], [0.8, 0.74], [0.0001, 1]].map(([x, y]) => new THREE.Vector2(x, y)), sides || 6);
    return owner.own(addSkin(g, (x, y) => [y, 0, 1]));
  }
  // Deep color inside, light at the tip and along the edges.
  function crystalMaterial(owner, color, light, env) {
    const c = new THREE.Color(color);
    return skinMaterial(owner, { color: c, roughness: 0.12, flat: true, rim: c.clone().lerp(new THREE.Color('#ffffff'), 0.3).multiplyScalar(0.7), rimPow: 1.8, hot: light, envMap: env, env: 0.7, key: 'crystal',
      glsl: 'void skin(vec3 s, vec3 p, inout vec3 col, inout vec3 glow, inout float rough, inout float h) { float k = clamp(s.x, 0.0, 1.0); vec3 n = normalize(cross(dFdx(p), dFdy(p))); float cut = 0.62 + 0.5 * abs(dot(n, vec3(0.62, 0.25, 0.74))) - 0.35 * abs(dot(n, vec3(0.74, 0.0, -0.62)));\n' +
        'glow = (col * (0.14 + 0.42 * k) + uHot * 0.42 * k * k * k) * cut * uHeat; col *= (0.3 + 0.6 * k) * cut; }' });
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
    { id: 'lizard', name: 'Crystal Lizard' },
    { id: 'witch', name: 'Pale Witch' },
    { id: 'cobra', name: 'Lava Cobra' },
    { id: 'gremlin', name: 'Snow Gremlin' },
  ];

  RDC.Monsters = {
    K, ANIMS, ORDER, defs, MonsterBase, Droplets, SpiritBurst, Ring, floorDecal, glowSprite,
    rimMaterial, PointCloud, Sparks, lump, knee, placeBone, Walker,
    Tube, skinMaterial, addSkin, furGeometry, crystalGeometry, crystalMaterial,
    // def: { id, name, biome, group: [min, max], elite, cls, eyes: { color, r, gap, low, high, round } }
    register(def) { defs[def.id] = def; },
    create(id, opts) { const d = defs[id]; return d ? new d.cls(opts, d) : null; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
