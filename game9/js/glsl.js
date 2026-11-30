// ============================================================================
// glsl.js — the look of the world: shared shader uniforms, GLSL chunks and the material factories.
//
// Everything that is "landscape" (rock, water, trees, sky, glowing points, trails) is drawn by the small
// custom shaders here instead of three.js built-in materials. That buys three things:
//   - one set of uniforms (GLSL.U) repaints the whole world, so a theme change is a cross-fade of numbers
//     (theme.js) and nothing is rebuilt;
//   - the canyon's turns are a shear in the vertex shader (bendX), so the rules never see a curve (bend.js);
//   - haze takes its colour from the sky in the direction you look, so distance melts into the sky.
//
// Colours are in display space: the shaders write them out untouched (no colorspace_fragment), which is why
// theme.js feeds plain sRGB triples and not THREE.Color.
//
//   GLSL.init()                build the shared uniforms (after THREE is loaded)
//   GLSL.rock(doubleSide)      terrain, spires, arches: strata by height, faceted lighting
//   GLSL.water()               the river: sky reflection, glitter, foam where it is shallow
//   GLSL.tree()                instanced trees
//   GLSL.sky()                 gradient, sun or moon, clouds, stars, aurora
//   GLSL.points(opts)          soft round sprites: motes, particles, snow
//   GLSL.trail(color)          the glider's wing-tip ribbons
// ============================================================================

const GLSL = {
  U: null,

  init() {
    const f = v => ({ value: v }), v3 = () => ({ value: new THREE.Vector3() });
    GLSL.U = {
      uTime: f(0),
      uBendA: v3(), uBendK: v3(), uBendP: v3(),
      uSkyTop: v3(), uSkyMid: v3(), uSkyHor: v3(),
      uSunDir: { value: new THREE.Vector3(0, 0.5, -1).normalize() }, uSunCol: v3(), uGlowCol: v3(), uGlow: f(1), uSunCos: f(0.999),
      uFogDensity: f(1 / 600),
      uStars: f(0), uAurora: f(0), uAurA: v3(), uAurB: v3(), uSkyRot: f(0),
      uCloud: f(0), uCloudCol: v3(), uCloudShade: v3(),
      uRockA: v3(), uRockB: v3(), uRockC: v3(), uTopLow: v3(), uTopHigh: v3(), uShore: v3(), uTopSpread: f(0.2),
      uAmbSky: v3(), uAmbGround: v3(), uSunLight: v3(), uAoMin: f(0.6),
      uWaterDeep: v3(), uWaterShallow: v3(), uFoam: v3(), uRipple: f(0.4),
      uLeafA: v3(), uLeafB: v3(), uTrunk: v3(), uTreeDensity: f(0.7),
      uPointScale: f(600),
    };
  },

  // ---- chunks -------------------------------------------------------------------------------------

  COMMON: `
    uniform float uTime;
    float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
    float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
    }
  `,

  // Sideways shear that draws the canyon's turns. s is the distance ahead of the glider (bend.js).
  BEND: `
    uniform vec3 uBendA; uniform vec3 uBendK; uniform vec3 uBendP;
    float bendX(float s) {
      vec3 a = uBendK * s + uBendP;
      return dot(uBendA, sin(a) - sin(uBendP) - uBendK * s * cos(uBendP));
    }
  `,

  // The sky without its decorations: this is also the colour of the haze and of reflections in the water
  SKY: `
    uniform vec3 uSkyTop; uniform vec3 uSkyMid; uniform vec3 uSkyHor;
    uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uGlowCol; uniform float uGlow; uniform float uSunCos;
    vec3 skyBase(vec3 d) {
      float h = clamp(d.y, 0.0, 1.0);
      vec3 c = mix(uSkyHor, uSkyMid, smoothstep(0.0, 0.22, h));
      c = mix(c, uSkyTop, smoothstep(0.12, 0.75, h));
      float sd = max(dot(d, uSunDir), 0.0);
      c += uGlowCol * (pow(sd, 5.0) * 0.28 + pow(sd, 40.0) * 0.5) * uGlow;
      return c;
    }
  `,

  // Curtains hanging over the horizon: three layers, each a wavy lower edge with rays fading upward
  AURORA: `
    uniform float uAurora; uniform vec3 uAurA; uniform vec3 uAurB; uniform float uSkyRot;
    vec3 skyTurn(vec3 d) { float c = cos(uSkyRot), s = sin(uSkyRot); return vec3(d.x * c - d.z * s, d.y, d.z * c + d.x * s); }
    vec3 aurora(vec3 d) {
      if (d.y <= 0.0) return vec3(0.0);
      float az = atan(d.x, -d.z);
      float e = d.y / (0.35 + 0.65 * length(d.xz));
      vec3 acc = vec3(0.0);
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        float a = az * (1.5 + fi * 0.6) + fi * 2.1;
        float base = 0.10 + fi * 0.10 + 0.055 * sin(a * 1.15 + uTime * 0.13 + fi * 1.3) + 0.03 * sin(a * 2.9 - uTime * 0.09 + fi);
        float up = e - base;
        float edge = smoothstep(-0.012, 0.02, up);
        float fall = exp(-max(up, 0.0) * (6.0 - fi * 1.3));
        float rays = 0.45 + 0.55 * vnoise(vec2(a * 11.0 + uTime * 0.22, fi * 7.3 + uTime * 0.04));
        rays *= 0.65 + 0.35 * vnoise(vec2(a * 37.0 - uTime * 0.15, fi * 3.1));
        float mask = smoothstep(0.2, 0.75, vnoise(vec2(a * 0.8 + uTime * 0.05, fi * 5.0 + 2.0)));
        acc += mix(uAurA, uAurB, smoothstep(0.02, 0.4, up)) * (edge * fall * rays * mask * (1.0 - fi * 0.18));
      }
      return acc * 1.25;
    }
  `,

  FOG: `
    uniform float uFogDensity;
    float fogAmount(vec3 wpos) { return 1.0 - exp(-pow(length(wpos - cameraPosition) * uFogDensity, 1.5)); }
    vec3 applyFog(vec3 col, vec3 wpos) {
      vec3 v = wpos - cameraPosition;
      float dist = max(length(v), 0.001);
      vec3 d = v / dist;
      vec3 fc = skyBase(normalize(vec3(d.x, abs(d.y) * 0.35 + 0.03, d.z)));
      return mix(col, fc, 1.0 - exp(-pow(dist * uFogDensity, 1.5)));
    }
  `,

  uniforms(extra) { return Object.assign({}, GLSL.U, extra || {}); },

  // ---- rock: terrain, spires, arches --------------------------------------------------------------
  rock(doubleSide) {
    return new THREE.ShaderMaterial({
      uniforms: GLSL.uniforms(),
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      vertexShader: `
        attribute float aNoise;
        varying vec3 vWorld; varying float vNoise;
        ${GLSL.BEND}
        void main() {
          vec4 p = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          vec4 wp = modelMatrix * p;
          wp.x += bendX(-wp.z);
          vWorld = wp.xyz; vNoise = aNoise;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        varying vec3 vWorld; varying float vNoise;
        uniform vec3 uRockA; uniform vec3 uRockB; uniform vec3 uRockC; uniform vec3 uTopLow; uniform vec3 uTopHigh; uniform vec3 uShore;
        uniform vec3 uAmbSky; uniform vec3 uAmbGround; uniform vec3 uSunLight; uniform float uAoMin; uniform float uTopSpread;
        uniform float uAurora; uniform vec3 uAurA;
        ${GLSL.COMMON}${GLSL.SKY}${GLSL.FOG}
        void main() {
          // faceted normal from screen-space derivatives: always faces the viewer, no vertex normals needed
          vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));

          // sedimentary layers: a colour per band of height, wobbling with the baked noise
          float hh = (vWorld.y + vNoise * 5.0) / 3.4;
          float bi = floor(hh), bf = fract(hh);
          vec3 rock = mix(uRockA, uRockB, hash11(bi * 1.37 + 3.1));
          rock = mix(rock, uRockC, step(0.78, hash11(bi * 2.11 + 9.7)));
          rock *= 1.0 - 0.10 * smoothstep(0.8, 1.0, bf);

          // flat places wear the "top" colour: grass on ledges, snow in winter
          vec3 top = mix(uTopLow, uTopHigh, smoothstep(16.0, 56.0, vWorld.y));
          float f0 = mix(0.88, 0.52, uTopSpread);
          vec3 alb = mix(rock, top, smoothstep(f0, f0 + 0.1, n.y));
          alb = mix(uShore, alb, smoothstep(0.3, 2.8, vWorld.y + vNoise * 1.4));
          alb *= mix(0.5, 1.0, smoothstep(-2.6, 0.15, vWorld.y));

          vec3 light = mix(uAmbGround, uAmbSky, n.y * 0.5 + 0.5) + uSunLight * max(dot(n, uSunDir), 0.0);
          light += uAurA * (uAurora * 0.2 * max(n.y, 0.0));
          float ao = mix(uAoMin, 1.0, smoothstep(-4.0, 46.0, vWorld.y));
          gl_FragColor = vec4(applyFog(alb * light * ao, vWorld), 1.0);
        }`,
    });
  },

  // ---- water ----------------------------------------------------------------------------------------
  water() {
    return new THREE.ShaderMaterial({
      uniforms: GLSL.uniforms(),
      transparent: true, depthWrite: false,
      vertexShader: `
        attribute float aDepth; attribute float aS;
        varying vec3 vWorld; varying float vDepth; varying vec2 vUv;
        ${GLSL.BEND}
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          wp.x += bendX(-wp.z);
          vWorld = wp.xyz; vDepth = aDepth; vUv = vec2(position.x, aS);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        varying vec3 vWorld; varying float vDepth; varying vec2 vUv;
        uniform vec3 uWaterDeep; uniform vec3 uWaterShallow; uniform vec3 uFoam; uniform float uRipple;
        ${GLSL.COMMON}${GLSL.SKY}${GLSL.AURORA}${GLSL.FOG}
        void main() {
          vec3 toCam = cameraPosition - vWorld;
          float dist = length(toCam);
          vec3 V = toCam / dist;
          vec2 p = vUv;
          // The river flows toward the camera. Fine ripples tilt the mirror mostly along the view, which
          // smears reflections into vertical streaks the way real water does; they calm down with distance.
          float r1 = vnoise(p * vec2(0.85, 0.32) + vec2(0.0, uTime * 1.2));
          float r2 = vnoise(p * vec2(2.2, 0.8) + vec2(uTime * 0.25, uTime * 2.0));
          float r3 = vnoise(p * vec2(0.33, 0.14) + vec2(uTime * 0.06, uTime * 0.45));
          float calm = 1.0 / (1.0 + dist * 0.012);
          float tz = ((r1 - 0.5) * 0.55 + (r2 - 0.5) * 0.45) * uRipple * 0.36 * calm;
          float tx = ((r3 - 0.5) * 0.7 + (r2 - 0.5) * 0.3) * uRipple * 0.16 * calm;
          vec3 N = normalize(vec3(tx, 1.0, tz));
          vec3 R = reflect(-V, N); R.y = abs(R.y);

          vec3 refl = skyBase(R);
          refl += uSunCol * pow(max(dot(R, uSunDir), 0.0), 260.0) * 1.4;          // the sun's path on the water
          if (uAurora > 0.01) refl = 1.0 - (1.0 - min(refl, 1.0)) * (1.0 - min(aurora(skyTurn(R)) * uAurora * 0.8, 1.0));

          float depth = max(vDepth, 0.0);
          vec3 body = mix(uWaterShallow, uWaterDeep, smoothstep(0.0, 2.4, depth));
          float fres = 0.10 + 0.90 * pow(1.0 - max(dot(V, N), 0.0), 3.0);
          vec3 col = mix(body, refl, fres);
          col += uFoam * smoothstep(0.80, 0.98, r2) * smoothstep(0.55, 0.9, r1) * 0.22 * calm;   // glints

          // a thin line of foam at the waterline and faint ripples lapping away from it
          float edge = smoothstep(0.34, 0.04, depth);
          float lap = smoothstep(0.72, 1.0, sin(depth * 7.5 - uTime * 1.5 + r3 * 5.0)) * smoothstep(1.5, 0.25, depth) * 0.3;
          float foam = clamp(edge * (0.55 + 0.45 * r2) + lap, 0.0, 1.0);
          col = mix(col, uFoam, foam * 0.8);

          float alpha = clamp(smoothstep(-0.02, 0.55, depth) * 0.94 + foam * 0.35, 0.0, 1.0);
          gl_FragColor = vec4(applyFog(col, vWorld), alpha);
        }`,
    });
  },

  // ---- trees (InstancedMesh) ------------------------------------------------------------------------
  tree() {
    return new THREE.ShaderMaterial({
      uniforms: GLSL.uniforms(),
      vertexShader: `
        attribute float aPart;
        varying vec3 vWorld; varying float vPart; varying float vRnd;
        uniform float uTreeDensity;
        ${GLSL.COMMON}${GLSL.BEND}
        void main() {
          vec4 p = vec4(position, 1.0);
          vRnd = 0.5;
          #ifdef USE_INSTANCING
            // each tree has a fixed random number; a theme with fewer trees shrinks the rest away
            vRnd = hash12(instanceMatrix[3].xz * 0.37);
            p.xyz *= smoothstep(vRnd - 0.05, vRnd + 0.05, uTreeDensity * 1.1);
            p = instanceMatrix * p;
          #endif
          vec4 wp = modelMatrix * p;
          wp.x += bendX(-wp.z);
          vWorld = wp.xyz; vPart = aPart;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        varying vec3 vWorld; varying float vPart; varying float vRnd;
        uniform vec3 uLeafA; uniform vec3 uLeafB; uniform vec3 uTrunk;
        uniform vec3 uAmbSky; uniform vec3 uAmbGround; uniform vec3 uSunLight; uniform float uAurora; uniform vec3 uAurA;
        ${GLSL.COMMON}${GLSL.SKY}${GLSL.FOG}
        void main() {
          vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
          vec3 leaf = mix(uLeafA, uLeafB, clamp(n.y * 0.95 + (vRnd - 0.5) * 0.5, 0.0, 1.0));
          vec3 alb = mix(uTrunk, leaf, step(0.5, vPart));
          vec3 light = mix(uAmbGround, uAmbSky, n.y * 0.5 + 0.5) + uSunLight * max(dot(n, uSunDir), 0.0);
          light += uAurA * (uAurora * 0.2 * max(n.y, 0.0));
          gl_FragColor = vec4(applyFog(alb * light, vWorld), 1.0);
        }`,
    });
  },

  // ---- sky dome -------------------------------------------------------------------------------------
  // Drawn after everything opaque at the far plane (z = w), so pixels behind terrain cost nothing.
  sky() {
    return new THREE.ShaderMaterial({
      uniforms: GLSL.uniforms(),
      side: THREE.BackSide, depthWrite: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 100.0, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: `
        varying vec3 vDir;
        uniform float uStars; uniform float uCloud; uniform vec3 uCloudCol; uniform vec3 uCloudShade;
        ${GLSL.COMMON}${GLSL.SKY}${GLSL.AURORA}
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = skyBase(d);
          float sd = dot(d, uSunDir);
          col = mix(col, uSunCol, smoothstep(uSunCos, uSunCos + 0.00045, sd));

          vec3 dr = skyTurn(d);
          float cov = 0.0;
          if (uCloud > 0.01 && d.y > 0.0) {
            vec2 cp = dr.xz / (dr.y + 0.14) * 0.9 + vec2(uTime * 0.008, uTime * 0.003);
            float c = vnoise(cp) * 0.55 + vnoise(cp * 2.3 + 7.1) * 0.3 + vnoise(cp * 5.3 + 3.7) * 0.15;
            float th = 1.0 - uCloud * 0.72;
            cov = smoothstep(th, th + 0.22, c) * smoothstep(0.0, 0.16, d.y);
            vec3 cc = mix(uCloudCol, uCloudShade, clamp((c - th) * 2.6, 0.0, 1.0) * 0.8);
            cc += uGlowCol * pow(max(sd, 0.0), 8.0) * 0.35 * uGlow;
            col = mix(col, cc, cov * 0.92);
          }
          if (uStars > 0.01) {
            vec3 sp = dr * 190.0; vec3 ip = floor(sp); vec3 fp = fract(sp) - 0.5;
            float h = hash13(ip);
            float tw = 0.65 + 0.35 * sin(uTime * (1.5 + h * 4.0) + h * 80.0);
            float star = step(0.9935, h) * smoothstep(0.32, 0.0, length(fp)) * tw;
            col += vec3(0.85, 0.92, 1.0) * star * uStars * smoothstep(0.02, 0.3, d.y) * (1.0 - cov);
          }
          // screen blend: at night this is plain light added to a dark sky, by day the curtains tint the sky
          // instead of bleaching it
          if (uAurora > 0.01) col = 1.0 - (1.0 - min(col, 1.0)) * (1.0 - min(aurora(dr) * uAurora * (1.0 - cov * 0.7), 1.0));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
  },

  // ---- soft round points ----------------------------------------------------------------------------
  // Attributes: position (world), aColor (rgba), aSize (metres across).
  // opts: additive (default true), bend (shear with the canyon), fogged (fade with the haze).
  points(opts = {}) {
    return new THREE.ShaderMaterial({
      uniforms: GLSL.uniforms(),
      transparent: true, depthWrite: false,
      blending: opts.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
      defines: Object.assign({}, opts.bend ? { BEND: 1 } : {}, opts.fogged ? { FOGGED: 1 } : {}),
      vertexShader: `
        attribute vec4 aColor; attribute float aSize;
        varying vec4 vColor;
        uniform float uPointScale; uniform float uFogDensity;
        ${GLSL.BEND}
        void main() {
          vec4 wp = vec4(position, 1.0);
          #ifdef BEND
            wp.x += bendX(-wp.z);
          #endif
          vec4 mv = viewMatrix * wp;
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(aSize * uPointScale / max(-mv.z, 0.1), 300.0);
          vColor = aColor;
          #ifdef FOGGED
            vColor.a *= exp(-pow(length(wp.xyz - cameraPosition) * uFogDensity, 1.5));
          #endif
        }`,
      fragmentShader: `
        varying vec4 vColor;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, r);
          a = a * a + smoothstep(0.38, 0.0, r) * 0.6;
          gl_FragColor = vec4(vColor.rgb, vColor.a * min(a, 1.0));
        }`,
    });
  },

  // ---- wing-tip ribbons -------------------------------------------------------------------------------
  trail(color) {
    return new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Vector3(color[0], color[1], color[2]) }, uOpacity: { value: 1 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aAlpha; varying float vAlpha;
        void main() { vAlpha = aAlpha; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying float vAlpha; uniform vec3 uColor; uniform float uOpacity;
        void main() { gl_FragColor = vec4(uColor, vAlpha * uOpacity); }`,
    });
  },
};
