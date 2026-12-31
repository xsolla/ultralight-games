/* Rogue Dice Caves — Ember Depths decoration (GDD 10.3): a lava pool, lava
 * streams along the floor, rising sparks. The heat haze is a screen effect in
 * postfx.js. Same rules as props.js: everything comes from the cave seed and
 * keeps the stage, the camera spot and the passages clear. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  // Flowing lava: bright molten cells under a dark, cracked crust.
  // mode 0 = pool (world xz), mode 1 = stream (uv: x across, y along the flow).
  function lavaMaterial(biome, mode) {
    const L = biome.lava;
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uHot: { value: new THREE.Color(L.hot) },
        uMid: { value: new THREE.Color(L.mid) },
        uCrust: { value: new THREE.Color(L.crust) },
        uMode: { value: mode },
      }]),
      vertexShader: `
        varying vec3 vW; varying vec2 vUv;
        #include <fog_pars_vertex>
        void main() {
          vUv = uv;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vec4 mvPosition = viewMatrix * w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #define RDC_OCT 3
        uniform float uTime; uniform vec3 uHot; uniform vec3 uMid; uniform vec3 uCrust; uniform float uMode;
        varying vec3 vW; varying vec2 vUv;
        ${RDC.Mat.glsl.NOISE_GLSL}
        #include <fog_pars_fragment>
        void main() {
          vec2 p = uMode > 0.5 ? vec2(vUv.x * 0.9, vUv.y * 1.2 - uTime * 0.22)
                               : vW.xz * 1.1 + vec2(uTime * 0.025, uTime * 0.017);
          float n = rdcFbm(vec3(p * 1.7, uTime * 0.07));
          float cells = rdcNoise(vec3(p * 3.4, uTime * 0.1 + 3.0));
          float crust = smoothstep(0.5, 0.64, n + 0.22 * cells);
          float hot = smoothstep(0.42, 0.2, n);
          vec3 molten = mix(uMid, uHot, hot) * (1.8 + 1.4 * hot);
          // Thin glowing seams where crust plates meet.
          float seam = 1.0 - smoothstep(0.0, 0.035, abs(n + 0.22 * cells - 0.57));
          vec3 c = mix(molten, uCrust, crust) + uMid * seam * crust * 1.6;
          float a = 1.0;
          if (uMode > 0.5) {
            float e = min(vUv.x, 1.0 - vUv.x);
            c = mix(uCrust, c, smoothstep(0.05, 0.3, e));
            a = smoothstep(0.0, 0.12, e) * smoothstep(0.0, 0.6, vUv.y);
          }
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      fog: true, transparent: mode > 0.5, depthWrite: mode < 0.5, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    mat.uniforms.uTime = RDC.Mat.shared.uTime;
    return mat;
  }

  function spots(ctx) { return ctx.lavaSpots || (ctx.lavaSpots = []); }

  function lavaPool(ctx) {
    const p = ctx.shape.pool;
    if (!p) return;
    const L = ctx.biome.lava;
    const geom = new THREE.CircleGeometry(p.r * 1.02, 48);
    geom.rotateX(-Math.PI / 2);
    const mat = lavaMaterial(ctx.biome, 0);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(p.x, p.level + 0.04, p.z);
    mesh.renderOrder = 1;
    ctx.group.add(mesh);
    ctx.disposables.push(geom, mat);
    ctx.water = mesh;
    const c = new THREE.Vector3(p.x, p.level + 0.4, p.z);
    const color = new THREE.Color(L.mid);
    ctx.glowSources.push({ p: c, color, intensity: 0.9 + p.r * 0.3, radius: p.r + 1.0 });
    ctx.lights.push({ p: c.clone().add(new THREE.Vector3(0, 0.3, 0)), color, intensity: 9, distance: 4.5, priority: 4 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, r = p.r * (0.2 + 0.6 * ((i * 37) % 10) / 10);
      spots(ctx).push(new THREE.Vector3(p.x + Math.cos(a) * r, p.level + 0.05, p.z + Math.sin(a) * r));
    }
  }

  // Ribbons of lava that follow the floor: one into the pool, others along a wall.
  function lavaStreams(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'lavastreams');
    const want = rng.int(biome.lavaStreams[0], biome.lavaStreams[1]);
    const pool = shape.pool;
    const buf = { pos: [], uv: [], idx: [] };
    const color = new THREE.Color(biome.lava.mid);
    let made = 0, lightDone = false;
    for (let attempt = 0; attempt < 24 && made < want; attempt++) {
      const a0 = rng.range(0, Math.PI * 2), sweep = rng.sign() * rng.range(0.5, 1.1);
      const u0 = rng.range(0.74, 0.88), width = rng.range(0.22, 0.4), wig = rng.range(0, 10);
      const raw = [];
      const across = made === 0 || (made === 1 && pool);
      if (across) {
        // Across the floor beyond the stage, in plain view ahead, wall to wall.
        const z0 = rng.range(-shape.D * 0.62, -4.0), dz = rng.range(-0.5, 0.5);
        const N = 40;
        for (let i = 0; i <= N; i++) {
          const t = i / N, x = -1 + 2 * t;
          const z = z0 + dz * x + Math.sin(t * 5 + wig) * 0.35;
          raw.push({ x: x * shape.halfWidth(z, 0.4) * 0.95, z });
        }
      } else if (pool && made === 2) {
        // From the nearest wall into the pool.
        const out = new THREE.Vector3(pool.x, 0, pool.z);
        if (out.lengthSq() < 0.01) out.set(1, 0, 0);
        out.normalize();
        const hit = shape.raycast({ x: pool.x, y: 0.45, z: pool.z }, { x: out.x, y: 0, z: out.z }, 10);
        if (!hit) continue;
        const sx = hit.point.x - out.x * 0.2, sz = hit.point.z - out.z * 0.2;
        const ex = pool.x + out.x * pool.r * 0.5, ez = pool.z + out.z * pool.r * 0.5;
        const N = 24;
        for (let i = 0; i <= N; i++) {
          const t = i / N, sw = Math.sin(t * 6 + wig) * 0.18 * Math.sin(t * Math.PI);
          raw.push({ x: sx + (ex - sx) * t - out.z * sw, z: sz + (ez - sz) * t + out.x * sw });
        }
      } else {
        const N = 36;
        for (let i = 0; i <= N; i++) {
          const t = i / N, a = a0 + sweep * t;
          const u = u0 + 0.05 * Math.sin(t * 7 + wig);
          const z = Math.sin(a) * u * (Math.sin(a) < 0 ? shape.D : shape.DB) * 0.92;
          const x = Math.cos(a) * u * shape.halfWidth(z, 0.4) * 0.92;
          raw.push({ x, z });
        }
      }
      // Keep the longest valid run.
      let best = [], cur = [];
      for (const q of raw) {
        // Lava stays on flat floor: stop where the ground rises into a wall or ledge.
        let bad = rules.inStage(q.x, q.z) || rules.nearMouth(q.x, q.z, across ? 1.1 : 1.4) || rules.nearCamera(q.x, q.z, 1.5);
        if (!bad) {
          const fy = shape.floorAt(q.x, q.z);
          bad = fy === null || fy > 0.3 || fy < -0.7;
          if (!bad) {
            const n = shape.normalAt(q.x, fy + 0.05, q.z);
            bad = n.y < 0.75;
          }
        }
        if (bad) { if (cur.length > best.length) best = cur; cur = []; } else cur.push(q);
      }
      if (cur.length > best.length) best = cur;
      if (best.length < 7) continue;
      addRibbon(ctx, buf, best, across ? width * 2.0 : width, pool);
      // Light thrown on the rock along the stream.
      let run = 0;
      for (let i = 1; i < best.length; i++) {
        run += Math.hypot(best[i].x - best[i - 1].x, best[i].z - best[i - 1].z);
        const fy = shape.floorAt(best[i].x, best[i].z) || 0;
        if (run > 0.7) {
          run = 0;
          ctx.glowSources.push({ p: new THREE.Vector3(best[i].x, fy + 0.3, best[i].z), color, intensity: 1.4, radius: 0.9 });
        }
        if (i % 3 === 0) spots(ctx).push(new THREE.Vector3(best[i].x, fy + 0.05, best[i].z));
      }
      if (!lightDone) {
        const m = best[best.length >> 1], fy = shape.floorAt(m.x, m.z) || 0;
        ctx.lights.push({ p: new THREE.Vector3(m.x, fy + 0.5, m.z), color, intensity: 7, distance: 4, priority: 2.5 });
        lightDone = true;
      }
      made++;
    }
    if (!buf.pos.length) return;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
    geom.setIndex(buf.idx);
    const mat = lavaMaterial(biome, 1);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    ctx.group.add(mesh);
    ctx.disposables.push(geom, mat);
  }

  function addRibbon(ctx, buf, pts, width, pool) {
    const shape = ctx.shape;
    const base = buf.pos.length / 3;
    let along = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b.x - a.x, tz = b.z - a.z;
      const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      if (i > 0) along += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      // Narrow at the source, full width after the first half metre.
      const w = width * (0.35 + 0.65 * Math.min(1, along / 0.5)) / 2;
      const sx = -tz * w, sz = tx * w;
      const p = pts[i];
      const fl = (x, z) => { const f = shape.floorAt(x, z); return f === null ? -9 : f; };
      let y = Math.max(fl(p.x, p.z), fl(p.x + sx, p.z + sz), fl(p.x - sx, p.z - sz)) + 0.035;
      if (pool && Math.hypot(p.x - pool.x, p.z - pool.z) < pool.r) y = Math.max(pool.level + 0.05, y - 0.2);
      buf.pos.push(p.x + sx, y, p.z + sz, p.x - sx, y, p.z - sz);
      buf.uv.push(0, along, 1, along);
      if (i < pts.length - 1) { const q = base + i * 2; buf.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
  }

  // Sparks rising from the lava; a few drift anywhere in the cave.
  function sparks(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'sparks');
    const src = spots(ctx).slice();
    for (let i = 0; i < 40 && src.length < 8; i++) {
      const pt = rules.chamberPoint(rng);
      if (pt.u < 0.6 || rules.inStage(pt.x, pt.z)) continue;
      const fy = shape.floorAt(pt.x, pt.z);
      if (fy !== null) src.push(new THREE.Vector3(pt.x, fy, pt.z));
    }
    if (!src.length) return;
    const count = ctx.quality === 'low' ? 70 : ctx.quality === 'medium' ? 140 : 220;
    const pos = new Float32Array(count * 3), seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const s = src[i % src.length];
      pos[i * 3] = s.x + rng.range(-0.3, 0.3);
      pos[i * 3 + 1] = s.y;
      pos[i * 3 + 2] = s.z + rng.range(-0.3, 0.3);
      seeds[i] = rng.next();
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uHot: { value: new THREE.Color(biome.lava.hot) },
        uMid: { value: new THREE.Color(biome.spark) },
        uScale: { value: (window.devicePixelRatio || 1) * window.innerHeight / 900 },
      }]),
      vertexShader: `
        attribute float aSeed;
        uniform float uTime; uniform float uScale;
        varying float vLife;
        #include <fog_pars_vertex>
        void main() {
          float life = fract(uTime * (0.18 + aSeed * 0.3) + aSeed * 7.3);
          vec3 p = position;
          p.y += life * (1.2 + aSeed * 2.4);
          p.x += sin(life * 5.0 + aSeed * 20.0) * 0.3 * life + sin(uTime * 0.7) * 0.15 * life;
          p.z += cos(life * 4.0 + aSeed * 13.0) * 0.3 * life;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = uScale * (1.6 + aSeed * 2.6) * (1.0 - 0.7 * life) * (6.0 / -mvPosition.z);
          vLife = life;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform vec3 uHot; uniform vec3 uMid;
        varying float vLife;
        #include <fog_pars_fragment>
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          vec3 c = mix(uHot, uMid, vLife) * (3.0 - 1.8 * vLife);
          float fade = smoothstep(0.0, 0.05, vLife) * (1.0 - smoothstep(0.6, 1.0, vLife));
          gl_FragColor = vec4(c, a * fade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
    });
    mat.uniforms.uTime = RDC.Mat.shared.uTime;
    const pts = new THREE.Points(geom, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    ctx.group.add(pts);
    ctx.disposables.push(geom, mat);
  }

  // ---------------------------------------------------------------------------
  // Thin lava veins trickling down the walls, all round the cave.

  function wallVeins(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'veins');
    // Rays from the cave centre and from the camera spot, so the walls next to
    // the side passages (seen when turning) get veins too.
    const origins = [new THREE.Vector3(0, 1.4, -0.15 * shape.D), new THREE.Vector3(shape.cam.x, 1.4, shape.cam.z)];
    const mouthSets = origins.map(o => shape.mouths.map(s => new THREE.Vector3(s.mouth.x - o.x, s.mouth.y - o.y, s.mouth.z - o.z).normalize()));
    const UP = new THREE.Vector3(0, 1, 0);
    const color = new THREE.Color(biome.lava.mid);
    const buf = { pos: [], uv: [], idx: [] };
    const want = rng.int(biome.wallVeins[0], biome.wallVeins[1]);
    let made = 0;
    for (let attempt = 0; attempt < want * 5 && made < want; attempt++) {
      // Golden-angle steps spread the tries evenly round the cave, so every view has some.
      const oi = attempt % 2, O = origins[oi];
      // The centre covers the front; rays from the camera spot fan over the back half.
      const yaw = oi === 0 ? attempt * 2.39996 + rng.range(-0.2, 0.2)
        : Math.PI + (((attempt * 0.618034) % 1) - 0.5) * 3.4 + rng.range(-0.1, 0.1);
      const pitch = rng.range(-0.05, 0.55);
      const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      let bad = false;
      for (const md of mouthSets[oi]) if (dir.angleTo(md) < 0.3) bad = true;
      if (bad) continue;
      const hit = shape.raycast(O, dir, 20);
      if (!hit || Math.abs(hit.normal.y) > 0.6) continue;
      const P = vec(hit.point);
      if (shape.chamberDist(P.x, P.y, P.z) > (oi === 0 ? 0.9 : 1.6) || rules.nearMouth(P.x, P.z, 1.0) || rules.nearCamera(P.x, P.z, 0.45)) continue;
      const N = vec(hit.normal); N.y *= 0.3; N.normalize();
      const T = new THREE.Vector3().crossVectors(UP, N).normalize();
      const B = new THREE.Vector3().crossVectors(N, T).normalize();
      // One main vein running down, with a few short side branches.
      const lines = [];
      const trace = (u, w, len, width, depth) => {
        const pts = [{ u, w }];
        let ang = -Math.PI / 2 + rng.range(-0.3, 0.3);
        const steps = Math.max(4, Math.round(len / 0.12));
        for (let i = 0; i < steps; i++) {
          // Gentle wander that keeps pulling back toward straight down, like dripping lava.
          ang += rng.range(-0.18, 0.18) + (-Math.PI / 2 - ang) * 0.25;
          ang = Math.max(-Math.PI + 0.6, Math.min(-0.6, ang));
          u += Math.cos(ang) * 0.12; w += Math.sin(ang) * 0.12;
          pts.push({ u, w });
          if (depth < 1 && i > 2 && rng.chance(0.07)) trace(u, w, len * 0.35, width * 0.6, depth + 1);
        }
        lines.push({ pts, width });
      };
      const top = rng.range(0.6, 1.8);
      trace(0, top, top + P.y + rng.range(0.2, 0.8), rng.range(0.1, 0.18), 0);
      let any = false;
      for (const l of lines) {
        const world = [];
        for (const q of l.pts) {
          const o = P.clone().addScaledVector(T, q.u).addScaledVector(B, q.w).addScaledVector(N, 0.7);
          const h = shape.raycast(o, N.clone().negate(), 1.6);
          if (!h) break;
          if (h.normal.y > 0.65 || h.point.y < -0.6) break;   // reached the floor
          world.push({ p: vec(h.point).addScaledVector(vec(h.normal), 0.015), n: vec(h.normal) });
        }
        if (world.length < 3) continue;
        addVeinRibbon(buf, world, l.width);
        any = true;
        for (let i = 0; i < world.length; i += 4) {
          ctx.glowSources.push({ p: world[i].p.clone().addScaledVector(world[i].n, 0.25), color, intensity: 0.9, radius: 0.8 });
        }
      }
      if (any) made++;
    }
    if (buf.pos.length) veinMesh(ctx, buf);
  }

  // Glowing ribbons on the rock from a list made with addVeinRibbon.
  function veinMesh(ctx, buf) {
    const { biome } = ctx;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
    geom.setIndex(buf.idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uHot: { value: new THREE.Color(biome.lava.hot) }, uMid: { value: new THREE.Color(biome.lava.mid) },
      }]),
      vertexShader: `
        varying vec2 vUv;
        #include <fog_pars_vertex>
        void main() {
          vUv = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uHot; uniform vec3 uMid;
        varying vec2 vUv;
        #include <fog_pars_fragment>
        void main() {
          float e = 1.0 - abs(vUv.x * 2.0 - 1.0);
          float core = smoothstep(0.35, 1.0, e);
          // Slow pulses of brighter lava running down the vein.
          float flow = 0.65 + 0.35 * sin(vUv.y * 9.0 - uTime * 1.6) * sin(vUv.y * 3.1 - uTime * 0.7);
          vec3 c = mix(uMid, uHot, core * flow) * (1.4 + 1.6 * core) * flow;
          gl_FragColor = vec4(c, smoothstep(0.0, 0.45, e));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    mat.uniforms.uTime = RDC.Mat.shared.uTime;
    const mesh = new THREE.Mesh(geom, mat);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    ctx.group.add(mesh);
    ctx.disposables.push(geom, mat);
  }

  function addVeinRibbon(buf, pts, width) {
    const base = buf.pos.length / 3;
    let along = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(pts.length - 1, i + 1)].p;
      if (i > 0) along += pts[i].p.distanceTo(pts[i - 1].p);
      const d = b.clone().sub(a).normalize();
      const t = i / (pts.length - 1);
      const w = width * (0.5 + 0.5 * Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.5 + 0.3)) * (1 - 0.6 * t * t) / 2;
      const s = new THREE.Vector3().crossVectors(d, pts[i].n).normalize().multiplyScalar(w);
      const p = pts[i].p;
      buf.pos.push(p.x + s.x, p.y + s.y, p.z + s.z, p.x - s.x, p.y - s.y, p.z - s.z);
      buf.uv.push(0, along, 1, along);
      if (i < pts.length - 1) { const q = base + i * 2; buf.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
  }

  // ---------------------------------------------------------------------------
  // Hot stones: dark rocks with glowing cracks, near the walls and in view ahead.

  function hotStoneMaterial(biome) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, flatShading: true });
    const hot = new THREE.Color(biome.lava.mid);
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = RDC.Mat.shared.uTime;
      shader.uniforms.uHotCol = { value: hot };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRdcPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + RDC.Mat.glsl.WORLD_POS_VERTEX);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n#define RDC_OCT 2\nvarying vec3 vRdcPos;\nuniform float uTime;\nuniform vec3 uHotCol;\n' + RDC.Mat.glsl.NOISE_GLSL)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float rdcN = rdcFbm(vRdcPos * 6.0);\n' +
          'float rdcCrack = 1.0 - smoothstep(0.0, 0.06, abs(rdcN - 0.5));\n' +
          'float rdcHeat = 0.75 + 0.25 * sin(uTime * 1.3 + dot(vRdcPos, vec3(3.1, 1.7, 2.3)));\n' +
          'totalEmissiveRadiance += uHotCol * (rdcCrack * 3.0 + 0.12) * rdcHeat;');
    };
    m.customProgramCacheKey = () => 'rdc-hot-stone';
    return m;
  }

  function hotStones(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'hotstones');
    const geom = RDC.Props.geometry.stoneGeometry(RDC.hashSeed(ctx.seed, 'hotstonegeo'), 1);
    const color = new THREE.Color(biome.lava.mid);
    const dark = new THREE.Color(biome.rock.base);
    const items = [];
    const want = rng.int(biome.hotStones[0], biome.hotStones[1]);
    for (let i = 0; i < want * 4 && items.length < want; i++) {
      let pt;
      if (i % 2 === 0) {
        const d = rng.range(2.4, shape.cam.z + shape.D * 0.9);
        pt = { x: shape.cam.x + rng.range(-1, 1) * (0.45 * d + 0.3), z: shape.cam.z - d, u: 1 };
      } else pt = rules.chamberPoint(rng);
      const s = rng.range(0.14, 0.42), yaw = rng.range(0, 6.28);
      if (pt.u < 0.3 || rules.inStage(pt.x, pt.z) || rules.nearMouth(pt.x, pt.z, 1.1) || rules.nearCamera(pt.x, pt.z, 0.8)) continue;
      if (rules.inPool(pt.x, pt.z, 0.2)) continue;
      const fy = shape.floorAt(pt.x, pt.z);
      if (fy === null) continue;
      const p = new THREE.Vector3(pt.x, fy + s * 0.2, pt.z);
      items.push({ p, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.3, 0.3), yaw, rng.range(-0.3, 0.3))),
        s: new THREE.Vector3(s * 1.2, s * 0.75, s), c: dark.clone().multiplyScalar(0.6) });
      ctx.glowSources.push({ p: p.clone().add(new THREE.Vector3(0, s, 0)), color, intensity: 0.5 + s * 1.5, radius: 0.6 + s * 1.5 });
      spots(ctx).push(p.clone());
      ctx.solids.push({ x: pt.x, z: pt.z, r: s * 1.1 });
    }
    if (!items.length) return;
    const mat = hotStoneMaterial(biome);
    const mesh = new THREE.InstancedMesh(geom, mat, items.length);
    const m4 = new THREE.Matrix4();
    items.forEach((it, i) => { m4.compose(it.p, it.q, it.s); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, it.c); });
    mesh.frustumCulled = false;
    ctx.group.add(mesh);
    ctx.disposables.push(geom, mat);
  }

  function vec(o) { return new THREE.Vector3(o.x, o.y, o.z); }

  RDC.Ember = { addVeinRibbon, veinMesh, lavaPool, lavaStreams, sparks, wallVeins, hotStones, lavaMaterial };
})(typeof window !== 'undefined' ? window : globalThis);
