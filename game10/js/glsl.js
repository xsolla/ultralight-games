// ============================================================================
// glsl.js — the look of the cave: shared shader uniforms, GLSL chunks and the material factories.
//
// The crystals are the only lights. Their positions, colours and brightness live in one set of uniforms
// (GLSL.U) that every material reads, so lighting a crystal relights the rock, the dust and the crystal
// itself by changing a few numbers (crystals.js writes them every frame). When a crystal shatters, its
// light stays in the same slot and can fly (the finale). One more light has a slot of its own, the wisp:
// the light that leads through the passage and outlives the cave it came from (fx.js).
//
// Edges are drawn in the fragment shader from barycentric coordinates (attribute aBary), not as lines:
// that gives them an even width in pixels and lets an impulse of light run along them.
//
// Shattering is done in the vertex shader: every triangle of a mesh flies off on its own, tumbling and
// shrinking (the chunk BURST, attributes aCentre and aShard from GLSL.shards). Nothing is rebuilt.
//
// Colours are in display space: the shaders write them out untouched (no colorspace_fragment), which is why
// they are fed plain sRGB triples and not THREE.Color.
//
//   GLSL.init()                build the shared uniforms (after THREE is loaded)
//   GLSL.rock(plug)            cave walls, floor, loose rock: faceted, lit by the lights, glowing edges.
//                              plug: the wall that seals the passage, which can crack and burst
//   GLSL.crystal(rgb, phase, len)   one crystal: dark glass that fills with light, edges with impulses
//   GLSL.dust()                soft points drifting in the air, catching the light
//   GLSL.sparks()              soft points with their own colour and size: fx.js moves them
//   GLSL.shards(geo, rnd)      give a geometry what its triangles need to fly apart
// ============================================================================

const GLSL = {
  U: null,

  init() {
    const f = v => ({ value: v }), N = CONFIG.CRYSTALS.MAX, R = CONFIG.ROCK;
    const vecs = () => ({ value: Array.from({ length: N }, () => new THREE.Vector3()) });
    const nums = () => ({ value: new Array(N).fill(0) });
    GLSL.U = {
      uTime: f(0),
      uCount: f(0),                           // crystals in this cave
      uCrysPos: vecs(), uCrysBase: vecs(),    // where the light comes from, and where the edge glow spreads from
      uCrysCol: vecs(),
      uCrysLit: nums(), uCrysWeb: nums(),     // light cast on the cave; strength of the colour in the rock's edges
      uWispPos: { value: new THREE.Vector3() }, uWispCol: GLSL.v3(CONFIG.WISP.COLOR), uWispLit: f(0),
      uFog: GLSL.v3(R.FOG), uFogDist: f(R.FOG_DIST),
      uPointScale: f(600),
    };
  },

  v3(hex) { const c = Util.rgb(hex); return { value: new THREE.Vector3(c[0], c[1], c[2]) }; },
  uniforms(extra) { return Object.assign({}, GLSL.U, extra || {}); },

  // For every triangle of a geometry that is not indexed: its middle (aCentre) and a random direction and
  // number (aShard), the same on its three corners, so the triangle can fly off as one piece
  shards(geo, rnd) {
    const pos = geo.attributes.position.array, n = pos.length / 3, centre = new Float32Array(n * 3), shard = new Float32Array(n * 4);
    for (let i = 0; i < n; i += 3) {
      const o = i * 3, r = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1, rnd()];
      const c = [(pos[o] + pos[o + 3] + pos[o + 6]) / 3, (pos[o + 1] + pos[o + 4] + pos[o + 7]) / 3, (pos[o + 2] + pos[o + 5] + pos[o + 8]) / 3];
      for (let k = 0; k < 3; k++) { centre.set(c, (i + k) * 3); shard.set(r, (i + k) * 4); }
    }
    geo.setAttribute('aCentre', new THREE.BufferAttribute(centre, 3));
    geo.setAttribute('aShard', new THREE.BufferAttribute(shard, 4));
  },

  // ---- chunks -------------------------------------------------------------------------------------

  LIGHTS: `
    #define MAX_CRYSTALS ${CONFIG.CRYSTALS.MAX}
    uniform float uTime;
    uniform int uCount;
    uniform vec3 uCrysPos[MAX_CRYSTALS]; uniform vec3 uCrysBase[MAX_CRYSTALS]; uniform vec3 uCrysCol[MAX_CRYSTALS];
    uniform float uCrysLit[MAX_CRYSTALS]; uniform float uCrysWeb[MAX_CRYSTALS];
    uniform vec3 uWispPos; uniform vec3 uWispCol; uniform float uWispLit;
    uniform vec3 uFog; uniform float uFogDist;
  `,

  // 1 on a triangle's edge, 0 inside, `w` pixels wide. A component of b fixed at 1 hides that edge.
  EDGE: `
    float edgeLine(vec3 b, float w) {
      vec3 a = smoothstep(vec3(0.0), fwidth(b) * w + 1e-5, b);
      return 1.0 - min(a.x, min(a.y, a.z));
    }
    // 1 for a facet of a good size on screen, falling to 0 for one only a few pixels across (far away, or
    // seen edge-on): drawn in full, such facets would be all edge. lod: 1 / pixels, where it starts and ends.
    float edgeLod(vec3 b, vec2 lod) {
      vec3 fw = fwidth(b);
      return 1.0 - smoothstep(lod.x, lod.y, max(fw.x, max(fw.y, fw.z)));
    }
    // An impulse: a short bright streak with a sharp head and a fading tail, at phase 0.2 of every cycle
    float impulse(float phase) {
      float w = fract(phase);
      return smoothstep(0.0, 0.2, w) * (1.0 - smoothstep(0.2, 0.25, w));
    }
  `,

  // A triangle of something that shatters. world: this corner; centre: the triangle's middle; shard: a
  // random direction (xyz, -1..1) and number (w, 0..1); from: the point it is thrown away from; t: seconds
  // since the shatter; k: throw (metres), spin (radians/s), life (seconds), gravity (m/s2).
  BURST: `
    vec3 burst(vec3 world, vec3 centre, vec4 shard, vec3 from, float t, vec4 k) {
      float age = clamp(t / (k.z * (0.55 + 0.45 * shard.w)), 0.0, 1.0);
      vec3 axis = normalize(shard.xyz + 1e-4), r = world - centre;
      float a = t * k.y * (0.4 + shard.w), ca = cos(a), sa = sin(a);
      r = r * ca + cross(axis, r) * sa + axis * (dot(axis, r) * (1.0 - ca));     // tumbling about its own middle
      r *= 1.0 - age * age;                                                       // and shrinking to nothing
      vec3 dir = normalize(centre - from + shard.xyz * 0.7);
      float reach = k.x * (0.45 + shard.w) * (1.0 - exp(-t * 2.5));               // thrown, and slowed by the air
      return centre + r + dir * reach + vec3(0.0, -0.5 * k.w * t * t, 0.0);       // and falling
    }
  `,

  // ---- rock ---------------------------------------------------------------------------------------
  rock(plug) {
    const R = CONFIG.ROCK, B = CONFIG.FINALE.RUBBLE, f = v => ({ value: v });
    return new THREE.ShaderMaterial({
      uniforms: GLSL.uniforms({
        uRockA: GLSL.v3(R.COLOR_A), uRockB: GLSL.v3(R.COLOR_B), uAmbient: GLSL.v3(R.AMBIENT), uSheen: GLSL.v3(R.SHEEN),
        uLight: f(R.LIGHT), uFall: f(R.FALLOFF), uWrap: f(R.WRAP), uEdgeW: f(R.EDGE_W),
        uEdgeLod: { value: new THREE.Vector2(R.EDGE_LOD[0], R.EDGE_LOD[1]) },
        uWebR: f(R.WEB_R), uWebBase: f(R.WEB_BASE), uWebPulse: f(R.WEB_PULSE), uWaveLen: f(R.WAVE_LEN), uWaveSpeed: f(R.WAVE_SPEED),
        // the plug only: seconds since it burst (0: whole), where its pieces fly from, how they fly, the glow of its cracks
        uBurst: f(0), uFrom: { value: new THREE.Vector3() }, uBurstK: { value: new THREE.Vector4(B.THROW, B.SPIN, B.LIFE, B.GRAVITY) },
        uCrack: f(0), uCrackCol: GLSL.v3(CONFIG.FINALE.CRACK_COLOR),
      }),
      defines: plug ? { PLUG: 1 } : {},
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 aBary;
        varying vec3 vBary; varying vec3 vWorld;
        #ifdef PLUG
          attribute vec3 aCentre; attribute vec4 aShard;
          uniform float uBurst; uniform vec3 uFrom; uniform vec4 uBurstK;
          ${GLSL.BURST}
        #endif
        void main() {
          vBary = aBary;
          vec4 w = modelMatrix * vec4(position, 1.0);
          #ifdef PLUG
            if (uBurst > 0.0) w.xyz = burst(w.xyz, (modelMatrix * vec4(aCentre, 1.0)).xyz, aShard, uFrom, uBurst, uBurstK);
          #endif
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        ${GLSL.LIGHTS}
        ${GLSL.EDGE}
        varying vec3 vBary; varying vec3 vWorld;
        uniform vec3 uRockA; uniform vec3 uRockB; uniform vec3 uAmbient; uniform vec3 uSheen;
        uniform float uLight; uniform float uFall; uniform float uWrap; uniform float uEdgeW; uniform vec2 uEdgeLod;
        uniform float uWebR; uniform float uWebBase; uniform float uWebPulse; uniform float uWaveLen; uniform float uWaveSpeed;
        uniform float uCrack; uniform vec3 uCrackCol;
        void main() {
          // faceted: the normal of the triangle itself, turned to face the camera
          vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
          vec3 toCam = cameraPosition - vWorld;
          float dist = length(toCam);
          if (dot(n, toCam) < 0.0) n = -n;

          float tone = 0.5 + 0.5 * sin(dot(n, vec3(12.3, 7.7, 9.1)));
          vec3 albedo = mix(uRockA, uRockB, tone);

          // the dark is not flat: facets turned toward the entrance catch a little more of it
          vec3 light = uAmbient * (0.3 + 0.7 * max(dot(n, toCam / dist), 0.0));
          vec3 web = uSheen;
          for (int i = 0; i < MAX_CRYSTALS; i++) {
            if (i >= uCount) break;
            vec3 L = uCrysPos[i] - vWorld;
            float d = length(L);
            float ndl = max(dot(n, L / d), 0.0);
            light += uCrysCol[i] * (uCrysLit[i] * uLight * (uWrap + (1.0 - uWrap) * ndl) / (1.0 + d * d * uFall));
            // the crystal's colour spreads along the edges around its root, and impulses run away from it
            float db = distance(vWorld, uCrysBase[i]);
            float pulse = impulse(db / uWaveLen - uTime * uWaveSpeed + float(i) * 0.37);
            float reach = db / uWebR;
            web += uCrysCol[i] * (uCrysWeb[i] * exp(-reach * reach) * (uWebBase + uWebPulse * pulse));
          }
          // the wisp
          vec3 Lw = uWispPos - vWorld;
          float dw = length(Lw), rw = dw / uWebR;
          light += uWispCol * (uWispLit * uLight * (uWrap + (1.0 - uWrap) * max(dot(n, Lw / dw), 0.0)) / (1.0 + dw * dw * uFall));
          web += uWispCol * (uWispLit * 0.4 * exp(-rw * rw));

          float edge = edgeLine(vBary, uEdgeW);
          vec3 col = albedo * light + web * (edge * edgeLod(vBary, uEdgeLod));
          #ifdef PLUG
            col += uCrackCol * (uCrack * (edge + 0.12));                       // its cracks glow as the lights strike it
          #endif
          col = mix(col, uFog, 1.0 - exp(-dist / uFogDist));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
  },

  // ---- crystal ------------------------------------------------------------------------------------
  // Attributes: aBary (edges, the diagonals of the side faces hidden), aH (0 at the root .. 1 at the tip of
  // its shard), aSeed (per corner, so each edge carries its impulse at its own moment), aCentre and aShard.
  // Uniforms the game drives: uLit (0..1, lit for good), uFill (0..1, light rising from the root while the
  // right note is held), uFlash (0..1, sounding right now), uBurst (seconds since it shattered, 0: whole).
  crystal(rgb, phase, len) {
    const L = CONFIG.CRYSTALS.LOOK, B = CONFIG.FINALE.SHARDS, f = v => ({ value: v });
    return new THREE.ShaderMaterial({
      uniforms: GLSL.uniforms({
        uColor: { value: new THREE.Vector3(rgb[0], rgb[1], rgb[2]) }, uPhase: f(phase),
        uLit: f(0), uFill: f(0), uFlash: f(0),
        uBurst: f(0), uFrom: { value: new THREE.Vector3() }, uBurstK: { value: new THREE.Vector4(B.THROW * len, B.SPIN, B.LIFE, B.GRAVITY) },
        uBody: f(L.BODY), uBodyFacet: f(L.BODY_FACET), uRim: f(L.RIM), uEdgeW: f(L.EDGE_W),
        uEdge: f(L.EDGE), uEdgePulse: f(L.EDGE_PULSE), uEdgeSoft: f(L.EDGE_SOFT), uEdgeSoftK: f(L.EDGE_SOFT_K),
        uPulseN: f(L.PULSE_N), uPulseSpeed: f(L.PULSE_SPEED), uTremble: f(L.TREMBLE * len),
      }),
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec3 aBary; attribute float aH; attribute float aSeed; attribute vec3 aCentre; attribute vec4 aShard;
        uniform float uTime; uniform float uFlash; uniform float uPhase; uniform float uTremble;
        uniform float uBurst; uniform vec3 uFrom; uniform vec4 uBurstK;
        varying vec3 vBary; varying float vH; varying float vSeed; varying vec3 vWorld; varying vec3 vN;
        ${GLSL.BURST}
        void main() {
          vBary = aBary; vH = aH; vSeed = aSeed;
          // while it sounds the crystal trembles, more toward its tip
          vec3 p = position;
          float k = uFlash * aH * uTremble;
          p.x += sin(uTime * 61.0 + aH * 7.0 + uPhase) * k;
          p.z += cos(uTime * 53.0 + aH * 5.0 + uPhase) * k;
          vec4 w = modelMatrix * vec4(p, 1.0);
          if (uBurst > 0.0) w.xyz = burst(w.xyz, (modelMatrix * vec4(aCentre, 1.0)).xyz, aShard, uFrom, uBurst, uBurstK);
          vWorld = w.xyz;
          vN = mat3(modelMatrix) * normal;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        ${GLSL.LIGHTS}
        ${GLSL.EDGE}
        varying vec3 vBary; varying float vH; varying float vSeed; varying vec3 vWorld; varying vec3 vN;
        uniform vec3 uColor; uniform float uPhase; uniform float uLit; uniform float uFill; uniform float uFlash; uniform float uBurst;
        uniform float uBody; uniform float uBodyFacet; uniform float uRim; uniform float uEdgeW;
        uniform float uEdge; uniform float uEdgePulse; uniform float uEdgeSoft; uniform float uEdgeSoftK;
        uniform float uPulseN; uniform float uPulseSpeed;
        void main() {
          vec3 toCam = cameraPosition - vWorld;
          float dist = length(toCam);
          vec3 v = toCam / dist, n = normalize(vN);
          if (dot(n, v) < 0.0) n = -n;
          float ndv = dot(n, v), fres = pow(1.0 - ndv, 2.5);
          float facet = 0.5 + 0.5 * sin(dot(n, vec3(9.1, 5.7, 13.3)) * 2.0 + uPhase);

          // how lit this point is: lit for good, below the rising light, sounding, or flying apart
          float below = (1.0 - smoothstep(uFill - 0.03, uFill + 0.03, vH)) * step(0.0001, uFill);
          float g = max(uLit, below) + uFlash + step(0.0001, uBurst) * 0.7;

          vec3 dark = uColor * (uBody + uBodyFacet * facet + uRim * fres);
          vec3 lit = uColor * (0.75 + 0.45 * facet) + vec3(0.06 + 0.4 * fres + 0.22 * pow(ndv, 4.0));
          vec3 col = mix(dark, lit, min(g, 1.0)) + lit * max(g - 1.0, 0.0) * 0.6;

          // the front of the rising light
          col += (uColor * 0.6 + 0.6) * (exp(-abs(vH - uFill) * 34.0) * step(0.0001, uFill) * (1.0 - uLit));

          // edges: a line, a soft glow beside it, and the impulse running root to tip
          float line = edgeLine(vBary, uEdgeW);
          float soft = exp(-min(vBary.x, min(vBary.y, vBary.z)) * uEdgeSoftK);
          float pulse = impulse(vH * uPulseN - uTime * uPulseSpeed + vSeed + uPhase);
          vec3 edgeCol = mix(uColor, vec3(1.0), 0.3);
          col += edgeCol * (line * (uEdge + uEdgePulse * pulse) + soft * uEdgeSoft * (0.35 + pulse));
          col += vec3(0.3) * line * min(g, 1.0);

          col = mix(col, uFog, (1.0 - exp(-dist / uFogDist)) * 0.5);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
  },

  // ---- dust ---------------------------------------------------------------------------------------
  // Attributes: position, aSize (metres across), aPhase (0..1). The drift is computed in the shader.
  dust() {
    const D = CONFIG.DUST, f = v => ({ value: v });
    return new THREE.ShaderMaterial({
      uniforms: GLSL.uniforms({ uDustCol: GLSL.v3(D.COLOR), uDustBase: f(D.BASE), uDustIdle: f(D.IDLE), uDustLit: f(D.LIT), uDrift: f(D.DRIFT) }),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        ${GLSL.LIGHTS}
        attribute float aSize; attribute float aPhase;
        uniform float uPointScale; uniform vec3 uDustCol; uniform float uDustBase; uniform float uDustIdle; uniform float uDustLit; uniform float uDrift;
        varying vec4 vColor;
        void main() {
          float a = aPhase * 6.2832;
          vec3 p = position + uDrift * vec3(
            sin(uTime * 0.11 + a) + 0.5 * sin(uTime * 0.05 + a * 7.0),
            sin(uTime * 0.08 + a * 3.0) + 0.4 * sin(uTime * 0.19 + a * 5.0),
            cos(uTime * 0.09 + a * 2.0));
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(aSize * uPointScale / max(-mv.z, 0.1), 48.0);

          vec3 c = uDustCol * uDustBase;
          for (int i = 0; i < MAX_CRYSTALS; i++) {
            if (i >= uCount) break;
            float d = distance(p, uCrysPos[i]);
            c += uCrysCol[i] * ((uDustIdle + uCrysLit[i] * uDustLit) / (1.0 + d * d * 0.07));
          }
          float dw = distance(p, uWispPos);
          c += uWispCol * (uWispLit * uDustLit / (1.0 + dw * dw * 0.07));
          float twinkle = 0.55 + 0.45 * sin(uTime * (0.6 + aPhase) + a * 9.0);
          float near = smoothstep(1.0, 4.0, -mv.z);                  // none right in front of the lens
          float far = exp(-length(mv.xyz) / uFogDist);
          vColor = vec4(c, twinkle * near * far);
        }`,
      fragmentShader: `
        varying vec4 vColor;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, r);
          gl_FragColor = vec4(vColor.rgb, vColor.a * a * a);
        }`,
    });
  },

  // ---- sparks -------------------------------------------------------------------------------------
  // Attributes: position, aColor (rgba), aSize (metres across), all written by fx.js every frame.
  sparks() {
    return new THREE.ShaderMaterial({
      uniforms: GLSL.uniforms(),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec4 aColor; attribute float aSize;
        uniform float uPointScale;
        varying vec4 vColor;
        void main() {
          vec4 mv = viewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(aSize * uPointScale / max(-mv.z, 0.1), 160.0);
          vColor = aColor;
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
};
