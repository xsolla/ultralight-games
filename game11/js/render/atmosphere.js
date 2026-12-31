/* Rogue Dice Caves — air: low mist, floating dust, slow light rays and the
 * soft light deep inside each open passage. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  const FOG_PARS = '#include <fog_pars_vertex>';

  // Ground mist: a few horizontal layers with two scrolling noise samples.
  function mist(ctx) {
    const { shape, biome } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'mist');
    const layers = ctx.quality === 'low' ? 2 : 3;
    const color = new THREE.Color(biome.mist);
    const sizeX = shape.W * 2 + 2, sizeZ = shape.D + shape.DB + 2;
    for (let i = 0; i < layers; i++) {
      const geom = new THREE.PlaneGeometry(sizeX, sizeZ, 1, 1);
      geom.rotateX(-Math.PI / 2);
      const mat = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
          uNoise: { value: RDC.Mat.noiseTexture() },
          uColor: { value: color },
          uOpacity: { value: rng.range(0.07, 0.11) * (i === 0 ? 1.3 : 1) },
          uSeed: { value: rng.range(0, 100) },
          uHalf: { value: new THREE.Vector2(sizeX / 2, sizeZ / 2) },
          uCenter: { value: new THREE.Vector2(0, (shape.DB - shape.D) / 2) },
        }]),
        vertexShader: `
          varying vec3 vWorld;
          ${FOG_PARS}
          void main() {
            vec4 w = modelMatrix * vec4(position, 1.0);
            vWorld = w.xyz;
            vec4 mvPosition = viewMatrix * w;
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: `
          uniform sampler2D uNoise; uniform vec3 uColor; uniform float uOpacity; uniform float uSeed;
          uniform vec2 uHalf; uniform vec2 uCenter; uniform float uTime;
          varying vec3 vWorld;
          #include <fog_pars_fragment>
          void main() {
            vec2 p = vWorld.xz;
            float t = uTime + uSeed;
            float n1 = texture2D(uNoise, p * 0.09 + vec2(t * 0.012, t * 0.005)).r;
            float n2 = texture2D(uNoise, p * 0.17 - vec2(t * 0.007, -t * 0.011)).r;
            float m = smoothstep(0.25, 0.85, n1 * 0.65 + n2 * 0.55);
            vec2 q = (p - uCenter) / uHalf;
            float edge = 1.0 - smoothstep(0.55, 1.0, length(q));
            gl_FragColor = vec4(uColor, m * edge * uOpacity);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            #include <fog_fragment>
          }`,
        transparent: true, depthWrite: false, fog: true,
      });
      mat.uniforms.uTime = RDC.Mat.shared.uTime;
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(0, 0.12 + i * 0.32, (shape.DB - shape.D) / 2);
      mesh.renderOrder = 5;
      ctx.group.add(mesh);
      ctx.disposables.push(geom, mat);
    }
  }

  // Floating dust motes that drift and twinkle.
  function dust(ctx) {
    const { shape, biome } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'dust');
    const count = ctx.quality === 'low' ? 160 : ctx.quality === 'medium' ? 380 : 650;
    const pos = new Float32Array(count * 3), seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rng.range(-shape.W, shape.W) * 0.9;
      pos[i * 3 + 1] = rng.range(0.1, shape.H * 0.85);
      pos[i * 3 + 2] = rng.range(-shape.D, shape.DB) * 0.9;
      seeds[i] = rng.next();
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uColor: { value: new THREE.Color(biome.dust) },
        uScale: { value: 1 },
      }]),
      vertexShader: `
        attribute float aSeed;
        uniform float uTime; uniform float uScale;
        varying float vAlpha;
        ${FOG_PARS}
        void main() {
          vec3 p = position;
          float t = uTime * (0.08 + aSeed * 0.08);
          p.x += sin(t + aSeed * 40.0) * 0.45;
          p.y += sin(t * 0.7 + aSeed * 17.0) * 0.35;
          p.z += cos(t * 0.9 + aSeed * 29.0) * 0.45;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = uScale * (1.5 + aSeed * 3.0) * (6.0 / -mvPosition.z);
          vAlpha = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.8 + aSeed * 2.0) + aSeed * 60.0));
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vAlpha;
        #include <fog_pars_fragment>
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.0, length(d));
          gl_FragColor = vec4(uColor * 1.4, a * a * vAlpha * 0.7);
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
    ctx.dustMaterial = mat;
  }

  // Slanted shafts of pale light from openings in the ceiling.
  function rays(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'rays');
    const n = ctx.quality === 'low' ? 1 : rng.int(1, 3);
    const color = new THREE.Color(biome.ray);
    let made = 0;
    for (let i = 0; i < 20 && made < n; i++) {
      const pt = rules.chamberPoint(rng);
      const tilt = rng.range(0.12, 0.35), yaw = rng.range(0, 6.28), width = rng.range(0.45, 0.9);
      if (pt.u > 0.75 || rules.nearCamera(pt.x, pt.z, 2.5)) continue;
      const hit = shape.raycast({ x: pt.x, y: 1.6, z: pt.z }, { x: 0, y: 1, z: 0 }, 8);
      if (!hit) continue;
      const top = hit.point.y + 0.3;
      const length = top + 0.4;
      const geom = new THREE.CylinderGeometry(width * 0.35, width, length, 16, 1, true);
      geom.translate(0, -length / 2, 0);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: color }, uTime: RDC.Mat.shared.uTime, uPhase: { value: rng.range(0, 10) },
          uLen: { value: length } },
        vertexShader: `
          varying float vY; varying float vFacing;
          void main() {
            vY = -position.y;
            vec3 n = normalize(normalMatrix * normal);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vFacing = abs(dot(n, normalize(-mv.xyz)));
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform vec3 uColor; uniform float uTime; uniform float uPhase; uniform float uLen;
          varying float vY; varying float vFacing;
          void main() {
            float along = vY / uLen;
            float fade = smoothstep(0.0, 0.15, along) * (1.0 - smoothstep(0.55, 1.0, along));
            // With smoothed edges the value can slip just below 0 at the outline, and pow() of that is not a
            // number: the glow then turns the edge into a bright string from the ceiling to the floor.
            float soft = pow(clamp(vFacing, 0.0, 1.0), 2.2);
            float flicker = 0.8 + 0.2 * sin(uTime * 0.6 + uPhase) * sin(uTime * 0.23 + uPhase * 2.0);
            gl_FragColor = vec4(uColor, fade * soft * flicker * 0.055);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(pt.x, top, pt.z);
      mesh.rotation.set(Math.cos(yaw) * tilt, 0, Math.sin(yaw) * tilt);
      mesh.renderOrder = 7;
      ctx.group.add(mesh);
      ctx.disposables.push(geom, mat);
      made++;
    }
  }

  // Soft light far inside every open passage.
  function tunnelGlows(ctx) {
    const { shape, biome } = ctx;
    const color = new THREE.Color(biome.tunnelGlow);
    for (const s of shape.slots) {
      if (!s.open) continue;
      const path = s.fullPath;
      // A point about 4 m past the mouth.
      const a = path[2], b = path[3];
      const p = new THREE.Vector3(a.x + (b.x - a.x) * 0.9, a.y + 0.25, a.z + (b.z - a.z) * 0.9);
      const mat = new THREE.SpriteMaterial({ map: RDC.Mat.glowTexture(), color: color.clone().multiplyScalar(0.9),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0.07 });
      const spr = new THREE.Sprite(mat);
      spr.position.copy(p);
      spr.scale.set(2.6, 2.6, 1);
      spr.renderOrder = 8;
      ctx.group.add(spr);
      ctx.disposables.push(mat);
      ctx.glowSources.push({ p, color, intensity: 0.15, radius: 1.4, tunnel: true });
    }
  }

  RDC.Atmosphere = { mist, dust, rays, tunnelGlows };
})(typeof window !== 'undefined' ? window : globalThis);
