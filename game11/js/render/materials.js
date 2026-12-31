/* Rogue Dice Caves — generated textures and materials.
 * No image files: every texture is drawn on a canvas at runtime. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  // Uniforms shared by every cave material. Updating them once per frame
  // animates all caves at the same time.
  const shared = {
    uTime: { value: 0 },
    uGlowPulse: { value: 1 },
    uGlowTint: { value: new THREE.Color(1, 1, 1) },   // color over the glow on the rock, for the fight of a boss (fightLight.js)
  };

  // ---------------------------------------------------------------------------
  // GLSL helpers

  const NOISE_GLSL = /* glsl */`
    float rdcHash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float rdcNoise(vec3 x) {
      vec3 i = floor(x);
      vec3 f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(rdcHash(i), rdcHash(i + vec3(1.0, 0.0, 0.0)), f.x),
                     mix(rdcHash(i + vec3(0.0, 1.0, 0.0)), rdcHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
                 mix(mix(rdcHash(i + vec3(0.0, 0.0, 1.0)), rdcHash(i + vec3(1.0, 0.0, 1.0)), f.x),
                     mix(rdcHash(i + vec3(0.0, 1.0, 1.0)), rdcHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
    }
    float rdcFbm(vec3 p) {
      float s = 0.0, a = 0.5;
      for (int i = 0; i < RDC_OCT; i++) {
        s += a * rdcNoise(p);
        p = p * 2.03 + vec3(1.7, 9.2, 3.1);
        a *= 0.5;
      }
      return s;
    }
    // Bump mapping from a height defined in world units (Mikkelsen 2010).
    vec3 rdcPerturb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
      vec3 sx = dFdx(surfPos);
      vec3 sy = dFdy(surfPos);
      vec3 r1 = cross(sy, surfNorm);
      vec3 r2 = cross(surfNorm, sx);
      float det = dot(sx, r1) * faceDir;
      vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
      return normalize(abs(det) * surfNorm - grad);
    }
  `;

  const WORLD_POS_VERTEX = /* glsl */`
    vec4 rdcW = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      rdcW = instanceMatrix * rdcW;
    #endif
    rdcW = modelMatrix * rdcW;
    #ifdef RDC_SPACE
      rdcW = uSpace * rdcW;
    #endif
    vRdcPos = rdcW.xyz;
  `;

  // ---------------------------------------------------------------------------
  // Materials

  let quality = 'high';
  const OCTAVES = { low: 1, medium: 2, high: 3 };

  /**
   * Rock material: generated color variation and normal detail in the shader,
   * optional per-vertex glow (light baked from crystals onto the rock).
   * space: { value: Matrix4 } takes the movement out of the position, so the pattern stays on a moving thing.
   */
  function rock(opts) {
    const o = Object.assign({ vertexColors: false, glow: false, color: 0xffffff, roughness: 0.9,
      bumpScale: 0.06, bumpFreq: 2.2, flatShading: false, tint: 0.4 }, opts || {});
    const m = new THREE.MeshStandardMaterial({
      color: o.color, roughness: o.roughness, metalness: 0.0,
      vertexColors: o.vertexColors, flatShading: o.flatShading,
    });
    const oct = OCTAVES[quality] || 2;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uGlowPulse = shared.uGlowPulse; shader.uniforms.uGlowTint = shared.uGlowTint;
      shader.uniforms.uBumpScale = { value: o.bumpScale };
      shader.uniforms.uBumpFreq = { value: o.bumpFreq };
      if (o.space) { shader.uniforms.uSpace = o.space; shader.vertexShader = '#define RDC_SPACE\nuniform mat4 uSpace;\n' + shader.vertexShader; }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRdcPos;\n' +
          (o.glow ? 'attribute vec3 aGlow;\nvarying vec3 vGlow;\n' : ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WORLD_POS_VERTEX +
          (o.glow ? 'vGlow = aGlow;\n' : ''));
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n#define RDC_OCT ' + oct + '\n' +
          'varying vec3 vRdcPos;\nuniform float uGlowPulse;\nuniform float uBumpScale;\nuniform float uBumpFreq;\n' +
          (o.glow ? 'varying vec3 vGlow;\nuniform vec3 uGlowTint;\n' : '') + NOISE_GLSL)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' +
          'diffuseColor.rgb *= (1.0 - ' + o.tint.toFixed(2) + ' * 0.5) + ' + o.tint.toFixed(2) + ' * rdcNoise(vRdcPos * 4.3);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' +
          'float rdcH = (rdcFbm(vRdcPos * uBumpFreq) + 0.3 * rdcNoise(vRdcPos * uBumpFreq * 4.1)) * uBumpScale;\n' +
          'normal = rdcPerturb(-vViewPosition, normal, vec2(dFdx(rdcH), dFdy(rdcH)), faceDirection);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          (o.glow ? 'totalEmissiveRadiance += vGlow * uGlowPulse * uGlowTint;' : '') +
          // Heat: a warm rim on the edges, as if lit by lava all round (Ember Depths).
          (o.heat ? 'totalEmissiveRadiance += uHeat * (0.2 + 1.4 * pow(max(0.0, 1.0 - abs(dot(normalize(vViewPosition), normal))), 2.5));' : '') +
          // Glitter: tiny frost sparkles that shift as the view turns (Frozen Hollows).
          // Only near the camera, so far walls do not turn into noise.
          (o.glitter ? 'float rdcGl = rdcNoise(vRdcPos * 34.0 + normalize(vViewPosition) * 3.0);\n' +
            'float rdcGd = 1.0 - smoothstep(2.5, 6.0, length(vViewPosition));\n' +
            'totalEmissiveRadiance += vec3(0.85, 0.95, 1.0) * smoothstep(0.9, 0.97, rdcGl) * rdcGd * ' + o.glitter.toFixed(2) + ';' : ''));
      if (o.heat) {
        shader.uniforms.uHeat = { value: new THREE.Color(o.heat) };
        shader.fragmentShader = shader.fragmentShader.replace('uniform float uBumpFreq;', 'uniform float uBumpFreq;\nuniform vec3 uHeat;');
      }
    };
    m.customProgramCacheKey = () => 'rdc-rock-' + oct + (o.space ? 'm' : '') + (o.glow ? 'g' : '') + (o.heat ? 'h' : '') + (o.glitter ? 's' + o.glitter.toFixed(2) : '');
    return m;
  }

  // Glassy outer prism of a crystal. Instance color tints it and makes it glow.
  function crystalShell() {
    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.12, metalness: 0.0, flatShading: true,
      transparent: true, opacity: 0.6, depthWrite: false, envMapIntensity: 1.6,
    });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = shared.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vPhase;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          '#ifdef USE_INSTANCING\nvPhase = dot(instanceMatrix[3].xyz, vec3(1.7, 2.3, 1.1));\n#else\nvPhase = 0.0;\n#endif');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPhase;\nuniform float uTime;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float rdcPulse = 0.8 + 0.2 * sin(uTime * 1.3 + vPhase);\n' +
          'float rdcRim = pow(max(0.0, 1.0 - abs(dot(normalize(vViewPosition), normal))), 2.0);\n' +
          '#ifdef USE_INSTANCING_COLOR\n' +
          'totalEmissiveRadiance += vColor * (0.25 * rdcPulse + 0.45 * rdcRim);\n' +
          '#endif');
    };
    m.customProgramCacheKey = () => 'rdc-crystal-shell';
    return m;
  }

  // Bright inner core, drawn additively inside the shell.
  function crystalCore() {
    const m = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = shared.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vPhase;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          '#ifdef USE_INSTANCING\nvPhase = dot(instanceMatrix[3].xyz, vec3(1.7, 2.3, 1.1));\n#else\nvPhase = 0.0;\n#endif');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPhase;\nuniform float uTime;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n' +
          'diffuseColor.rgb *= 1.05 * (0.72 + 0.38 * sin(uTime * 1.3 + vPhase));');
    };
    m.customProgramCacheKey = () => 'rdc-crystal-core';
    return m;
  }

  // ---------------------------------------------------------------------------
  // Canvas textures

  const cache = {};

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  // Soft round glow: white centre fading to transparent.
  function glowTexture() {
    if (cache.glow) return cache.glow;
    const c = canvas(128, 128), g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.18, 'rgba(255,255,255,0.75)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.22)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return (cache.glow = t);
  }

  // Ring with a soft edge, used for the bomb glow and floor highlights.
  function ringTexture() {
    if (cache.ring) return cache.ring;
    const c = canvas(128, 128), g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 20, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.55, 'rgba(255,255,255,0.15)');
    grd.addColorStop(0.8, 'rgba(255,255,255,0.9)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return (cache.ring = t);
  }

  // Tileable grey noise for mist.
  function noiseTexture() {
    if (cache.noise) return cache.noise;
    const S = 128, c = canvas(S, S), g = c.getContext('2d');
    const img = g.createImageData(S, S);
    const n = new RDC.Noise3(777);
    const f = 4 / S;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        // Blend four offset samples so the texture wraps without seams.
        const a = n.fbm(x * f, y * f, 0.5, 4), b = n.fbm((x - S) * f, y * f, 0.5, 4);
        const cc = n.fbm(x * f, (y - S) * f, 0.5, 4), d = n.fbm((x - S) * f, (y - S) * f, 0.5, 4);
        const u = x / S, v = y / S;
        const val = a * (1 - u) * (1 - v) + b * u * (1 - v) + cc * (1 - u) * v + d * u * v;
        const k = Math.max(0, Math.min(255, Math.round((val * 0.5 + 0.5) * 255 * 1.15 - 15)));
        const i = (y * S + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = k;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return (cache.noise = t);
  }

  // Vertical streaks for falling water.
  function streakTexture() {
    if (cache.streak) return cache.streak;
    const c = canvas(64, 256), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 64, 256);
    const rng = new RDC.Rng(4242);
    for (let i = 0; i < 70; i++) {
      const x = rng.range(0, 64), w = rng.range(0.8, 3), y = rng.range(0, 256), l = rng.range(40, 200);
      const a = rng.range(0.25, 0.9);
      for (const oy of [-256, 0, 256]) {
        const grd = g.createLinearGradient(0, y + oy, 0, y + oy + l);
        grd.addColorStop(0, 'rgba(255,255,255,0)');
        grd.addColorStop(0.5, 'rgba(255,255,255,' + a + ')');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd; g.fillRect(x, y + oy, w, l);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return (cache.streak = t);
  }

  // Horizontal strip: transparent edges, bright centre. Used for crack glow.
  function stripTexture() {
    if (cache.strip) return cache.strip;
    const c = canvas(64, 4), g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 64, 0);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.5, 'rgba(255,255,255,1)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 4);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return (cache.strip = t);
  }

  // Still water: dark, glossy, with small moving ripples. envMap is set later.
  // fall: { x, z, color, glow } where a waterfall lands in it: rings and foam spread from there.
  function water(tintHex, fall) {
    const m = new THREE.MeshPhysicalMaterial({
      color: tintHex, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.86,
      envMapIntensity: 1.3, clearcoat: 0.6, clearcoatRoughness: 0.08,
    });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = shared.uTime;
      if (fall) { shader.uniforms.uFall = { value: new THREE.Vector2(fall.x, fall.z) }; shader.uniforms.uFoam = { value: new THREE.Color(fall.color).lerp(new THREE.Color(0xffffff), 0.35) }; shader.uniforms.uDeep = { value: new THREE.Color(fall.glow) }; }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRdcPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WORLD_POS_VERTEX);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n#define RDC_OCT 2\nvarying vec3 vRdcPos;\nuniform float uTime;\n' + (fall ? 'uniform vec2 uFall;\nuniform vec3 uFoam;\nuniform vec3 uDeep;\n' : '') + NOISE_GLSL)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' +
          'float rdcH = rdcFbm(vec3(vRdcPos.xz * 2.6, uTime * 0.35)) * 0.035 + rdcNoise(vec3(vRdcPos.xz * 9.0, uTime * 0.8)) * 0.006;\n' +
          (fall ? 'float rdcD = length(vRdcPos.xz - uFall) + 0.05 * rdcNoise(vec3(vRdcPos.xz * 5.0, uTime * 0.6));\n' +
            'float rdcW = sin(rdcD * 26.0 - uTime * 7.0), rdcFade = exp(-rdcD * 1.7);\n' +
            'rdcH += rdcW * 0.008 * rdcFade;\n' : '') +
          'normal = rdcPerturb(-vViewPosition, normal, vec2(dFdx(rdcH), dFdy(rdcH)), faceDirection);');
    };
    if (fall) {
      const plain = m.onBeforeCompile;
      m.onBeforeCompile = (shader) => {
        plain(shader);
        // Lit from within, so the water shows even in the dark; bright crests near the fall and a patch of foam under it.
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float rdcF = rdcNoise(vec3(vRdcPos.xz * 11.0, uTime * 1.3));\n' +
          'float rdcL = 1.0 - abs(rdcNoise(vec3(vRdcPos.xz * 3.2 + rdcF * 0.12, uTime * 0.45)) * 2.0 - 1.0);\n' +
          'totalEmissiveRadiance += uDeep * (0.10 + 0.32 * pow(rdcL, 5.0)) + uFoam * (smoothstep(0.55, 1.0, rdcW) * rdcFade * 0.5 + (1.0 - smoothstep(0.12, 0.42, rdcD + 0.25 * rdcF)) * 0.8);');
      };
    }
    m.customProgramCacheKey = () => fall ? 'rdc-water-fall' : 'rdc-water';
    return m;
  }

  RDC.Mat = {
    shared,
    glsl: { NOISE_GLSL, WORLD_POS_VERTEX },
    rock, crystalShell, crystalCore, water,
    glowTexture, ringTexture, noiseTexture, streakTexture, stripTexture,
    setQuality(q) { quality = q; },
    get quality() { return quality; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
