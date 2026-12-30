/* Rogue Dice Caves — Frozen Hollows decoration (GDD 10.3): icicles, falling
 * snow dust, a frozen pool and a frozen waterfall. The ice look of the walls
 * (snow on top faces, glossy rock, cold rim, glitter) comes from biome settings
 * read by caveBuilder.js and materials.js. Same rules as props.js: everything
 * comes from the cave seed and keeps the stage, camera spot and passages clear. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;
  const UP = new THREE.Vector3(0, 1, 0);

  // Glassy ice with a bright edge and a softly glowing tip.
  // Local y runs from 0 (root) to -1 (tip) for icicles.
  function iceMaterial(biome, opts) {
    const o = Object.assign({ opacity: 0.8, tip: 1 }, opts || {});
    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.08, metalness: 0, transparent: true, opacity: o.opacity,
      envMapIntensity: 1.8, flatShading: true,
    });
    const rim = new THREE.Color(biome.ice.rim), glow = new THREE.Color(biome.ice.glow);
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = RDC.Mat.shared.uTime;
      shader.uniforms.uRim = { value: rim };
      shader.uniforms.uGlow = { value: glow };
      shader.uniforms.uTip = { value: o.tip };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vLocalY;\nvarying float vPhase;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalY = position.y;\n' +
          '#ifdef USE_INSTANCING\nvPhase = dot(instanceMatrix[3].xyz, vec3(1.7, 2.3, 1.1));\n#else\nvPhase = 0.0;\n#endif');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vLocalY;\nvarying float vPhase;\n' +
          'uniform float uTime;\nuniform vec3 uRim;\nuniform vec3 uGlow;\nuniform float uTip;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float rdcRim = pow(max(0.0, 1.0 - abs(dot(normalize(vViewPosition), normal))), 2.2);\n' +
          'float rdcTip = smoothstep(-0.45, -1.0, vLocalY) * uTip;\n' +
          'float rdcPulse = 0.85 + 0.15 * sin(uTime * 1.1 + vPhase);\n' +
          'totalEmissiveRadiance += uRim * (0.3 + 1.6 * rdcRim) + uGlow * (0.4 + rdcTip * 1.8 * rdcPulse);');
    };
    m.customProgramCacheKey = () => 'rdc-ice-' + (o.tip ? 't' : 'n');
    return m;
  }

  // A slim cone with a few bumps, root at y=0, tip at y=-1.
  function icicleGeometry(seed) {
    const rng = new RDC.Rng(seed);
    const g = new THREE.ConeGeometry(1, 1, 7, 5, true);
    g.rotateX(Math.PI);    // ConeGeometry points up; flip so the tip hangs down
    g.translate(0, -0.5, 0); // root at y=0, tip at y=-1
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y < -0.99) continue;
      const k = 1 + 0.22 * Math.sin(y * 17 + rng.range(0, 6.28)) * (1 + y);
      p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  }

  function instancedIce(ctx, geom, mat, items, renderOrder) {
    if (!items.length) return null;
    const mesh = new THREE.InstancedMesh(geom, mat, items.length);
    const m4 = new THREE.Matrix4();
    items.forEach((it, i) => { m4.compose(it.p, it.q, it.s); mesh.setMatrixAt(i, m4); if (it.c) mesh.setColorAt(i, it.c); });
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder || 3;
    ctx.group.add(mesh);
    ctx.disposables.push(geom, mat);
    ctx.envMaterials.push(mat);
    return mesh;
  }

  // Clusters of icicles hanging from the ceiling and from overhangs near the walls.
  function icicles(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'icicles');
    const geom = icicleGeometry(RDC.hashSeed(ctx.seed, 'iciclegeo'));
    const colors = ctx.theme.crystal.map(c => new THREE.Color(c));
    const white = new THREE.Color(0xffffff);
    const items = [];
    const want = rng.int(biome.icicleClusters[0], biome.icicleClusters[1]);
    let clusters = 0;
    for (let a = 0; a < want * 6 && clusters < want; a++) {
      // Half the clusters go in the view ahead, so the first look always has some.
      // A third come from overhangs on the walls, which are in view more often than the ceiling.
      let pt, probe;
      if (a % 3 === 1) {
        // Wall overhangs: aim up at the walls from the cave centre (or from the
        // camera spot for the walls behind), and hang the icicles where the ray lands.
        const O = rng.chance(0.65) ? { x: 0, y: 1.4, z: -0.15 * shape.D } : { x: shape.cam.x, y: 1.4, z: shape.cam.z };
        const yaw = rng.range(0, Math.PI * 2), pitch = rng.range(0.2, 0.75);
        probe = () => {
          const y2 = yaw + rng.range(-0.07, 0.07), p2 = pitch + rng.range(-0.05, 0.05);
          const h = shape.raycast(O, { x: Math.sin(y2) * Math.cos(p2), y: Math.sin(p2), z: -Math.cos(y2) * Math.cos(p2) }, 20);
          return h && h.normal.y < -0.15 ? h : null;
        };
        const h0 = probe();
        if (!h0) continue;
        pt = { x: h0.point.x, z: h0.point.z };
      } else {
        if (a % 3 === 0) {
          const d = rng.range(2.0, shape.cam.z + shape.D * 0.85);
          pt = { x: shape.cam.x + rng.range(-1, 1) * (0.5 * d + 0.4), z: shape.cam.z - d };
        } else pt = rules.chamberPoint(rng);
        probe = () => {
          const h = shape.raycast({ x: pt.x + rng.range(-0.45, 0.45), y: 1.6, z: pt.z + rng.range(-0.45, 0.45) }, UP, 8);
          return h && h.normal.y < -0.35 ? h : null;
        };
      }
      if (rules.nearMouth(pt.x, pt.z, 1.3) || rules.nearCamera(pt.x, pt.z, 0.6)) continue;
      const hit = probe();
      if (!hit) continue;
      const nearWall = !rules.inCorridor(pt.x, pt.z, 1.2) && !rules.inStage(pt.x, pt.z);
      const tint = colors[rng.int(0, colors.length - 1)];
      const n = rng.int(3, 8);
      let made = 0;
      for (let k = 0; k < n * 2 && made < n; k++) {
        const h = k === 0 ? hit : probe();
        if (!h) continue;
        const x = h.point.x, z = h.point.z;
        const main = k === 0;
        let len = rng.range(0.25, 0.9) * (main ? 1.6 : 1) * (rng.chance(0.2) ? 1.6 : 1);
        // Keep the flight height clear, except for long ones along the walls.
        const minTip = nearWall ? 1.05 : 2.45;
        len = Math.min(len, h.point.y - minTip);
        if (len < 0.15) continue;
        const w = len * rng.range(0.06, 0.1) + 0.025;
        items.push({
          p: new THREE.Vector3(x, h.point.y + 0.08, z),
          q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.06, 0.06), rng.range(0, 6.28), rng.range(-0.06, 0.06))),
          s: new THREE.Vector3(w, len, w),
          c: white.clone().lerp(tint, rng.range(0.25, 0.6)),
        });
        made++;
      }
      if (!made) continue;
      clusters++;
      ctx.glowSources.push({ p: new THREE.Vector3(pt.x, hit.point.y - 0.5, pt.z), color: tint.clone(), intensity: 0.35, radius: 1.3 });
    }
    instancedIce(ctx, geom, iceMaterial(biome), items, 3);
  }

  // Snow dust: soft flakes drifting down through the whole cave.
  function snowfall(ctx) {
    const { shape, biome } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'snow');
    const count = ctx.quality === 'low' ? 120 : ctx.quality === 'medium' ? 220 : 320;
    const top = shape.H * 0.9;
    const pos = new Float32Array(count * 3), seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rng.range(-shape.W, shape.W) * 0.9;
      pos[i * 3 + 1] = top;
      pos[i * 3 + 2] = rng.range(-shape.D, shape.DB) * 0.9;
      seeds[i] = rng.next();
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uColor: { value: new THREE.Color(biome.snow) },
        uTop: { value: top },
        uScale: { value: (window.devicePixelRatio || 1) * window.innerHeight / 900 },
      }]),
      vertexShader: `
        attribute float aSeed;
        uniform float uTime; uniform float uScale; uniform float uTop;
        varying float vAlpha;
        #include <fog_pars_vertex>
        void main() {
          float fall = fract(uTime * (0.025 + aSeed * 0.035) + aSeed * 13.7);
          vec3 p = position;
          p.y = uTop * (1.0 - fall);
          p.x += sin(uTime * (0.4 + aSeed * 0.5) + aSeed * 31.0) * 0.35;
          p.z += cos(uTime * (0.3 + aSeed * 0.4) + aSeed * 17.0) * 0.3;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = uScale * (1.4 + aSeed * 2.6) * (6.0 / -mvPosition.z);
          vAlpha = smoothstep(0.0, 0.08, fall) * (1.0 - smoothstep(0.85, 1.0, fall));
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vAlpha;
        #include <fog_pars_fragment>
        void main() {
          float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(uColor * 1.3, a * vAlpha * 0.8);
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

  // The pool is frozen: a pale glossy ice sheet with white cracks.
  function icePool(ctx) {
    const p = ctx.shape.pool;
    if (!p) return;
    const biome = ctx.biome;
    const geom = new THREE.CircleGeometry(p.r * 1.02, 48);
    geom.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(biome.ice.sheet), roughness: 0.06, metalness: 0,
      envMapIntensity: 1.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const rim = new THREE.Color(biome.ice.rim);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRim = { value: rim };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRdcPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + RDC.Mat.glsl.WORLD_POS_VERTEX);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n#define RDC_OCT 2\nvarying vec3 vRdcPos;\nuniform vec3 uRim;\n' + RDC.Mat.glsl.NOISE_GLSL)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float rdcN = rdcFbm(vRdcPos * 1.8);\n' +
          'float rdcCrack = 1.0 - smoothstep(0.0, 0.025, abs(rdcN - 0.5));\n' +
          'float rdcFrost = smoothstep(0.35, 0.75, rdcNoise(vRdcPos * 3.0));\n' +
          'totalEmissiveRadiance += uRim * (0.08 + rdcCrack * 0.9 + rdcFrost * 0.15);');
    };
    mat.customProgramCacheKey = () => 'rdc-ice-pool';
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(p.x, p.level + 0.02, p.z);
    mesh.renderOrder = 1;
    ctx.group.add(mesh);
    ctx.disposables.push(geom, mat);
    ctx.envMaterials.push(mat);
    ctx.glowSources.push({ p: new THREE.Vector3(p.x, p.level + 0.4, p.z), color: rim.clone(), intensity: 0.4, radius: p.r + 0.8 });
  }

  // Frozen waterfall: a lumpy column of ice from the wall into the frozen pool.
  function iceFall(ctx) {
    const { shape, biome } = ctx;
    const p = shape.pool;
    if (!p) return;
    const side = Math.sign(p.x) || 1;
    const hit = shape.raycast({ x: p.x, y: Math.min(2.9, shape.H * 0.62), z: p.z }, { x: side, y: 0.05, z: 0 }, 6);
    if (!hit) return;
    const S = new THREE.Vector3(hit.point.x, hit.point.y, hit.point.z).addScaledVector(new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z), 0.05);
    const landX = p.x + side * Math.min(p.r * 0.55, Math.abs(S.x - p.x) - 0.2);
    const B = new THREE.Vector3(landX, p.level, p.z);
    const C = new THREE.Vector3(S.x - side * 0.25, (S.y + B.y) * 0.55, S.z);
    const curve = new THREE.QuadraticBezierCurve3(S, C, B);
    const mat = iceMaterial(biome, { opacity: 0.85, tip: 0 });
    const rng = RDC.Rng.derive(ctx.seed, 'icefall');
    for (let i = 0; i < 4; i++) {
      const off = new THREE.Vector3(0, 0, (i - 1.5) * 0.11 + rng.range(-0.03, 0.03));
      const pts = [];
      for (let k = 0; k <= 10; k++) pts.push(curve.getPoint(k / 10).add(off));
      const r = rng.range(0.08, 0.15) * (i === 1 || i === 2 ? 1.3 : 1);
      const geom = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 7, false);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.renderOrder = 3;
      ctx.group.add(mesh);
      ctx.disposables.push(geom);
    }
    ctx.disposables.push(mat);
    ctx.envMaterials.push(mat);
    // A small heap of ice where it lands, and icicles under the top lip.
    const heap = new THREE.SphereGeometry(0.45, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    heap.scale(1.2, 0.5, 1);
    const hm = new THREE.Mesh(heap, mat);
    hm.position.copy(B);
    ctx.group.add(hm);
    ctx.disposables.push(heap);
    const glow = new THREE.Color(biome.ice.glow);
    ctx.glowSources.push({ p: B.clone().add(new THREE.Vector3(0, 0.8, 0)), color: glow, intensity: 0.45, radius: 1.8 });
    ctx.lights.push({ p: B.clone().add(new THREE.Vector3(-side * 0.6, 1.0, 0)), color: glow.clone(), intensity: 4, distance: 4.5, priority: 2 });
    ctx.landmarkPlaced = 'waterfall';
  }

  RDC.Frozen = { icicles, snowfall, icePool, iceFall, iceMaterial };
})(typeof window !== 'undefined' ? window : globalThis);
