/* Rogue Dice Caves — models of all weapons and armor (GDD 7), one of its own for each.
 *
 *   const g = RDC.GearModels.build('dagger')   a THREE.Group that stands on y = 0 and faces +z
 *   RDC.GearModels.warm(ids, caveRenderer)     one small step of making these ready ahead of time; false = all done
 *
 * Shapes are lofts (rings of points joined by a skin) and shells (a bent sheet with a thickness).
 * Steel, leather, wood, cloth, chain mail and so on are drawn by the shader from the place on the thing itself,
 * so there are no pictures to load. Each model is made once and kept: every later build only borrows
 * its geometry and materials, so whoever shows it must not dispose them. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;
  const PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const bump = (x, w) => Math.exp(-x * x / (w * w));
  // A smooth line through [place, value] pairs.
  function through(keys) {
    return (x) => {
      const n = keys.length;
      if (x <= keys[0][0]) return keys[0][1];
      if (x >= keys[n - 1][0]) return keys[n - 1][1];
      let i = 0; while (x > keys[i + 1][0]) i++;
      const [x1, y1] = keys[i], [x2, y2] = keys[i + 1], [x0, y0] = keys[i - 1] || keys[i], [x3, y3] = keys[i + 2] || keys[i + 1];
      const h = x2 - x1, k = (x - x1) / h, m1 = (y2 - y0) / (x2 - x0) * h, m2 = (y3 - y1) / (x3 - x1) * h, k2 = k * k, k3 = k2 * k;
      return (2 * k3 - 3 * k2 + 1) * y1 + (k3 - 2 * k2 + k) * m1 + (3 * k2 - 2 * k3) * y2 + (k3 - k2) * m2;
    };
  }

  // ---------------------------------------------------------------------------
  // Surfaces

  // What metal mirrors: a dim hall with a few soft lamps. Hard contrast is what makes steel look like steel.
  let hall = null;
  function hallTexture() {
    if (hall) return hall;
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, 128);
    for (const [k, col] of [[0, '#f4f6ff'], [0.16, '#aab4cc'], [0.34, '#6c748c'], [0.49, '#aab2c6'], [0.53, '#40424f'], [0.72, '#1c1b25'], [1, '#46403a']]) sky.addColorStop(k, col);
    g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
    for (const [x, w, y, h, a] of [[10, 26, 14, 44, 1], [62, 12, 20, 40, 0.75], [112, 30, 12, 46, 1], [168, 12, 22, 36, 0.7], [212, 24, 14, 44, 0.95]]) {
      const l = g.createLinearGradient(x, 0, x + w, 0);
      l.addColorStop(0, 'rgba(255,250,240,0)'); l.addColorStop(0.3, 'rgba(255,250,240,' + a + ')'); l.addColorStop(0.7, 'rgba(255,250,240,' + a + ')'); l.addColorStop(1, 'rgba(255,250,240,0)');
      g.fillStyle = l; g.fillRect(x, y, w, h);
    }
    hall = new THREE.CanvasTexture(c);
    hall.mapping = THREE.EquirectangularReflectionMapping;
    hall.colorSpace = THREE.SRGBColorSpace;
    return hall;
  }

  // Each surface sets: H height in metres, c color, rough, metal. p = place on the thing, near(f) fades detail finer than a pixel.
  const SURFACE = {
    steel: `float s = rdcFbm(p * vec3(150.0, 9.0, 150.0)), w = rdcFbm(p * 13.0), d = rdcNoise(p * 58.0);
      H = s * 0.0005 * near(150.0) + d * 0.0007 * near(58.0);
      c *= 0.72 + 0.5 * w; rough += 0.3 * smoothstep(0.42, 0.75, w) + 0.12 * (s - 0.4);
      float r = smoothstep(0.56, 0.74, rdcFbm(p * 21.0 + 7.0)); c = mix(c, uTwo, 0.45 * r); rough += 0.25 * r; metal -= 0.35 * r;`,
    iron: `float d = rdcNoise(p * 42.0) + 0.5 * rdcNoise(p * 95.0), w = rdcFbm(p * 15.0);
      H = d * 0.0022 * near(60.0); c *= 0.6 + 0.65 * w; rough += 0.25 * (w - 0.4);
      float r = smoothstep(0.46, 0.7, rdcFbm(p * 17.0 + 3.0)); c = mix(c, uTwo, 0.6 * r); rough += 0.3 * r; metal -= 0.5 * r;`,
    gold: `float d = rdcNoise(p * 52.0), w = rdcFbm(p * 18.0);
      H = d * 0.0012 * near(52.0); c = mix(c, uTwo, 0.42 * smoothstep(0.45, 0.8, w)); rough += 0.2 * w - 0.07;`,
    leather: `float g = rdcNoise(p * 150.0), l = rdcNoise(p * 62.0), w = rdcFbm(p * 11.0), k = 1.0 - abs(2.0 * rdcFbm(p * 34.0 + 3.0 * rdcFbm(p * 16.0)) - 1.0);
      H = g * 0.0008 * near(150.0) + l * 0.0014 * near(62.0) - 0.0006 * smoothstep(0.88, 1.0, k) * near(70.0);
      c *= 0.55 + 0.85 * w; c = mix(c, uTwo, 0.5 * smoothstep(0.5, 0.75, rdcFbm(p * 9.0 + 5.0))); c *= 1.0 - 0.16 * smoothstep(0.88, 1.0, k); rough += 0.2 * (w - 0.5);`,
    wood: `vec3 q = p * vec3(62.0, 5.0, 62.0); float g = rdcFbm(q), f = rdcNoise(p * vec3(210.0, 12.0, 210.0));
      H = g * 0.003 * near(62.0) + f * 0.0008 * near(210.0); c = mix(c * 0.45, uTwo, smoothstep(0.25, 0.68, g)); c *= 0.8 + 0.4 * f; rough += 0.15 * (0.5 - g);`,
    cloth: `float a = sin(p.y * 900.0) * sin((p.x + p.z) * 900.0), w = rdcFbm(p * 9.0), l = rdcNoise(p * 85.0);
      H = a * 0.0002 * near(400.0) + l * 0.0008 * near(85.0); c *= 0.72 + 0.55 * w;
      sheen = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.2) * 0.8;`,
    // Rings in rows, every second row shifted: the place comes from uv, counted in rings.
    mail: `vec2 q = vUvQ; float row = floor(q.y), n = near2(q) ; q.x += 0.5 * mod(row, 2.0); vec2 f = fract(q) - 0.5; f.y *= 0.82;
      float r = length(f), ring = smoothstep(0.2, 0.0, abs(r - 0.36));
      vec2 f2 = vec2(abs(f.x) - 0.5, f.y - 0.41 * sign(f.y)); float ring2 = 0.8 * smoothstep(0.2, 0.0, abs(length(f2) - 0.36)), h = max(ring, ring2);
      H = h * 0.0042 * n; c *= mix(0.66, 0.22 + 0.95 * h, n) * (0.8 + 0.5 * rdcFbm(p * 14.0)); rough += 0.2 * (1.0 - h) * n; metal *= mix(1.0, 0.4 + 0.6 * h, n);`,
    // Fish scales, the lower edge of each over the next row; a cold light lives between them.
    scale: `vec2 q = vUvQ; float n = near2(q), row = floor(q.y); q.x += 0.5 * mod(row, 2.0); vec2 f = fract(q); f.x -= 0.5;
      float e = length(vec2(f.x, max(0.0, 0.55 - f.y) * 1.0)) , edge = smoothstep(0.34, 0.52, e), id = rdcHash(vec3(floor(q), 3.0));
      H = (1.0 - edge) * (0.004 + 0.004 * (1.0 - f.y)) * n; c = mix(c, uTwo, id * 0.75); c *= mix(0.8, (0.25 + 0.95 * (1.0 - edge)) * (0.7 + 0.5 * f.y), n);
      glow = uGlow * edge * n * (0.35 + 0.65 * smoothstep(0.35, 0.65, rdcNoise(vec3(vUvQ * 0.35, uTime * 0.35))));`,
    // Volcanic glass: dark within, light in the thin edges and in veins deep inside.
    glass: `float v = 1.0 - abs(2.0 * rdcFbm(p * vec3(26.0, 9.0, 26.0) + 4.0) - 1.0), t = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 1.6);
      H = 0.0; c = mix(c, uTwo, 0.35 * rdcFbm(p * 20.0)); glow = uGlow * (0.05 + 0.8 * t + 1.6 * smoothstep(0.9, 1.0, v) * (0.7 + 0.3 * sin(uTime * 1.7 + p.y * 14.0)));`,
    gem: `float t = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 1.5); H = 0.0; glow = uGlow * (0.3 + 0.9 * t + 0.15 * sin(uTime * 1.5));`,
    plain: 'H = 0.0;',
  };

  const kept = { mats: new Map(), models: new Map() };
  // o: color, two (dirt, rust, second color), rough, metal, env, glow (hex), glowBy, flat
  function mat(kind, o) {
    const oct = RDC.Mat.quality === 'low' ? 2 : 3, key = kind + oct + JSON.stringify(o);
    if (kept.mats.has(key)) return kept.mats.get(key);
    const m = new THREE.MeshStandardMaterial({ color: o.color, roughness: o.rough, metalness: o.metal || 0, envMap: hallTexture(), envMapIntensity: o.env || 1, vertexColors: true, flatShading: !!o.flat });
    const two = { value: new THREE.Color(o.two || o.color) }, glow = { value: new THREE.Color(o.glow || 0).multiplyScalar(o.glowBy || 1) };
    m.onBeforeCompile = (s) => {
      s.uniforms.uTwo = two; s.uniforms.uGlow = glow; s.uniforms.uTime = RDC.Mat.shared.uTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aAt;\nvarying vec3 vAt; varying vec2 vUvQ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vUvQ = aAt;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\n#define RDC_OCT ' + oct + '\nvarying vec3 vAt; varying vec2 vUvQ; uniform vec3 uTwo, uGlow; uniform float uTime;\n' + RDC.Mat.glsl.NOISE_GLSL)
        // The surface is worked out once, before the parts of the standard shader that need it.
        .replace('#include <color_fragment>', '#include <color_fragment>\n#define near(f) (1.0 - smoothstep(0.25, 0.9, px * f))\n#define near2(q) (1.0 - smoothstep(0.16, 0.5, max(length(dFdx(q)), length(dFdy(q)))))\n' +
          'vec3 p = vAt, c = diffuseColor.rgb, glow = vec3(0.0); float px = max(length(dFdx(vAt)), length(dFdy(vAt))), H = 0.0, rough = roughness, metal = metalness, sheen = 0.0;')
        .replace('#include <roughnessmap_fragment>', '').replace('#include <metalnessmap_fragment>', '')
        .replace('#include <normal_fragment_maps>', '{\n' + SURFACE[kind] + '\n}\ndiffuseColor.rgb = c;\nfloat roughnessFactor = clamp(rough, 0.06, 1.0), metalnessFactor = clamp(metal, 0.0, 1.0);\n' +
          'normal = rdcPerturb(-vViewPosition, normal, vec2(dFdx(H), dFdy(H)), faceDirection);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow + c * (sheen + 0.1 + 0.25 * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0));   // a thin rim lifts dark things off a dark cave');
    };
    m.customProgramCacheKey = () => 'rdc-gear-' + kind + oct;
    kept.mats.set(key, m);
    return m;
  }

  // ---------------------------------------------------------------------------
  // Shapes. Every one is a BufferGeometry with position, normal and uv.

  function skin(pos, uv, idx) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    return g;
  }
  // The skin of a closed body must look outwards: its volume tells.
  function outward(g) {
    const p = g.attributes.position.array, x = g.index.array;
    let vol = 0;
    for (let i = 0; i < x.length; i += 3) {
      const a = x[i] * 3, b = x[i + 1] * 3, c = x[i + 2] * 3;
      vol += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
    }
    if (vol < 0) for (let i = 0; i < x.length; i += 3) { const t = x[i + 1]; x[i + 1] = x[i + 2]; x[i + 2] = t; }
    g.computeVertexNormals();
    return g;
  }
  // Rings of the same number of points, joined. sharp: true, or (j) => is there an edge along point j. Both ends are closed.
  function loft(rings, sharp) {
    const n = rings[0].length, mid = (r) => { const c = V(0, 0, 0); for (const p of r) c.add(p); c.multiplyScalar(1 / n); return r.map(() => c); };
    const edge = (j) => sharp === true || !!(sharp && sharp(j % n));
    // The end faces get their own points, so the rim stays crisp.
    const sets = [[rings, edge], [[mid(rings[0]), rings[0]], () => false], [[rings[rings.length - 1], mid(rings[rings.length - 1])], () => false]];
    const pos = [], uv = [], idx = [];
    for (const [list, cut] of sets) {
      const m = list.length, col = (j) => { const at = pos.length / 3; for (let i = 0; i < m; i++) { const p = list[i][j % n]; pos.push(p.x, p.y, p.z); uv.push(j / n, i / (m - 1)); } return at; };
      const first = col(0); let left = first;
      for (let j = 0; j < n; j++) {
        const right = j === n - 1 && !cut(0) ? first : col(j + 1);
        for (let i = 0; i < m - 1; i++) idx.push(left + i, right + i, left + i + 1, right + i, right + i + 1, left + i + 1);
        left = j < n - 1 && cut(j + 1) ? col(j + 1) : right;
      }
    }
    return outward(skin(pos, uv, idx));
  }
  // A sheet f(u, v) of nu × nv squares, thick metres deep (inwards). out(p) points roughly outwards. Returns the outer face and the rest.
  function shell(f, nu, nv, thick, out) {
    const P = [], N = [], at = (i, j) => i * (nv + 1) + j, e = 1e-3, away = out || ((p) => V(p.x, 0, p.z));
    let side = 0;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv, p = f(u, v), a = f(Math.min(1, u + e), v).sub(f(Math.max(0, u - e), v)), b = f(u, Math.min(1, v + e)).sub(f(u, Math.max(0, v - e))), n = a.cross(b);
      if (n.lengthSq() < 1e-16) n.copy(N[N.length - 1] || away(p)); else n.normalize();
      P.push(p); N.push(n); side += n.dot(away(p));
    }
    const s = side < 0 ? -1 : 1;
    for (const n of N) n.multiplyScalar(s);
    const Q = P.map((p, i) => p.clone().addScaledVector(N[i], -(typeof thick === 'function' ? thick(p) : thick)));
    const face = (pts, turn) => {
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = pts[at(i, j)]; pos.push(p.x, p.y, p.z); uv.push(i / nu, j / nv); }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); if (turn) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
      const g = skin(pos, uv, idx); g.computeVertexNormals(); return g;
    };
    const rim = () => {
      const pos = [], uv = [], idx = [];
      const run = (list, turn) => { const o = pos.length / 3; list.forEach((k, i) => { for (const [p, w] of [[P[k], 1], [Q[k], 0]]) { pos.push(p.x, p.y, p.z); uv.push(i / (list.length - 1), w); } }); for (let i = 0; i < list.length - 1; i++) { const a = o + i * 2; if (turn) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } };
      const U = [...Array(nu + 1).keys()], W = [...Array(nv + 1).keys()];
      run(U.map(i => at(i, 0)), s < 0); run(U.map(i => at(i, nv)), s > 0); run(W.map(j => at(0, j)), s > 0); run(W.map(j => at(nu, j)), s < 0);
      const g = skin(pos, uv, idx); g.computeVertexNormals(); return g;
    };
    return { outer: face(P, s < 0), inner: face(Q, s > 0), rim: rim() };
  }
  // A round bar along points; r = number or r(t); flat = [across, over] squeezes it.
  function rope(pts, r, seg, n, o) {
    o = o || {};
    const curve = new THREE.CatmullRomCurve3(pts, !!o.closed, 'centripetal'), R = typeof r === 'function' ? r : () => r, [fa, fb] = o.flat || [1, 1], rings = [];
    // The frame leans on one given side, so a flat strap never twists by itself.
    const lean = o.lean || V(0, 0, 1);
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, p = curve.getPoint(t), T = curve.getTangent(t), A = V(0, 0, 0).crossVectors(T, lean);
      if (A.lengthSq() < 1e-6) A.set(1, 0, 0); A.normalize();
      const B = V(0, 0, 0).crossVectors(A, T), k = R(t), ring = [];
      for (let j = 0; j < n; j++) { const a = j / n * 2 * PI + (o.turn || 0); ring.push(p.clone().addScaledVector(A, Math.cos(a) * k * fa).addScaledVector(B, Math.sin(a) * k * fb)); }
      rings.push(ring);
    }
    return loft(rings, o.sharp);
  }
  // A turned part; the outline may run up or down, the skin looks outwards either way.
  const lathe = (prof, n) => new THREE.LatheGeometry((prof.reduce((a, p, i) => i ? a + (p[1] - prof[i - 1][1]) * (p[0] + prof[i - 1][0]) : 0, 0) < 0 ? prof.slice().reverse() : prof).map(p => new THREE.Vector2(Math.max(p[0], 0.0001), p[1])), n || 24);
  const ball = (r, n) => new THREE.SphereGeometry(r, n || 14, Math.ceil((n || 14) * 0.7));
  const facets = (g) => { const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); return f; };
  // A cut stone that looks along +z.
  const stone = (n) => { const g = facets(lathe([[0, -0.55], [0.72, -0.3], [1, 0], [0.92, 0.18], [0.6, 0.42], [0, 0.46]], n || 8)); g.rotateX(PI / 2); return g; };
  function outline(pts, depth, b, seg) {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.0001, depth - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: seg || 2 });
    g.translate(0, 0, b - depth / 2);
    return g;
  }
  const bar = (w, h, d, b) => outline([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, b || 0.004);

  // Collects parts; every material becomes one mesh.
  class Kit {
    constructor() { this.sets = new Map(); }
    // o: at [x, y, z], turn [x, y, z], size number or [x, y, z], tone (shade of the color), shade(p) the same by place, rings [a, b] (count of rings or scales)
    add(m, geom, o) {
      o = o || {};
      const s = o.size === undefined ? [1, 1, 1] : typeof o.size === 'number' ? [o.size, o.size, o.size] : o.size;
      const M = new THREE.Matrix4().compose(V(...(o.at || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.turn || [0, 0, 0]))), V(...s));
      if (o.on) M.premultiply(o.on);
      const g = geom.index ? geom.toNonIndexed() : geom.clone(), n = g.attributes.position.count, rings = o.rings || [1, 1], uv = g.attributes.uv, tone = new Float32Array(n * 3), at = new Float32Array(n * 2), p = V(0, 0, 0);
      g.applyMatrix4(M);
      for (let i = 0; i < n; i++) {
        p.fromBufferAttribute(g.attributes.position, i);
        tone.fill((o.tone === undefined ? 1 : o.tone) * (o.shade ? o.shade(p, uv.getX(i), uv.getY(i)) : 1), i * 3, i * 3 + 3);
        at[i * 2] = uv.getX(i) * rings[0]; at[i * 2 + 1] = uv.getY(i) * rings[1];
      }
      const part = { position: g.attributes.position.array, normal: g.attributes.normal.array, color: tone, aAt: at };
      if (M.determinant() < 0) for (const k in part) { const a = part[k], w = a.length / n; for (let i = 0; i < n; i += 3) for (let q = 0; q < w; q++) { const x = (i + 1) * w + q, y = (i + 2) * w + q, t = a[x]; a[x] = a[y]; a[y] = t; } }
      if (!this.sets.has(m)) this.sets.set(m, []);
      this.sets.get(m).push(part);
      return this;
    }
    // The same on the left and on the right.
    both(m, geom, o) { const flip = new THREE.Matrix4().makeScale(-1, 1, 1); this.add(m, geom, o); return this.add(m, geom, Object.assign({}, o, { on: o && o.on ? flip.multiply(o.on) : flip })); }
    // A sheet: outer face, lining and edge.
    sheet(m, sh, o, lining) { this.add(m, sh.outer, o); this.add(lining || m, sh.inner, { tone: 0.55 }); return this.add(m, sh.rim, { tone: (o && o.edge) || 1.15 }); }
    // Stitches along points of a surface.
    seam(m, pts, r) {
      const b = new THREE.OctahedronGeometry(1, 0), q = new THREE.Quaternion(), up = V(0, 1, 0);
      for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], d = pts[i + 1].clone().sub(a), l = d.length(); if (l < 1e-5) continue; q.setFromUnitVectors(up, d.normalize()); this.add(m, b, { on: new THREE.Matrix4().compose(a.clone().addScaledVector(d, l / 2), q, V(r, l * 0.36, r)) }); }
      return this;
    }
    build() {
      const parts = [];
      for (const [m, list] of this.sets) {
        const g = new THREE.BufferGeometry();
        for (const [k, w] of [['position', 3], ['normal', 3], ['color', 3], ['aAt', 2]]) {
          const all = new Float32Array(list.reduce((a, q) => a + q[k].length, 0)); let at = 0;
          for (const q of list) { all.set(q[k], at); at += q[k].length; }
          g.setAttribute(k, new THREE.BufferAttribute(all, w));
        }
        g.computeBoundingSphere();
        parts.push([g, m]);
      }
      return parts;
    }
  }

  // ---------------------------------------------------------------------------
  // Palette

  const P = {
    steel: () => mat('steel', { color: '#d6dce6', two: '#6a5546', rough: 0.25, metal: 1, env: 1.6 }),
    dark: () => mat('iron', { color: '#8d93a2', two: '#6e4630', rough: 0.4, metal: 0.95, env: 1.5 }),
    gold: () => mat('gold', { color: '#f2bf5e', two: '#6d4116', rough: 0.24, metal: 1, env: 1.4 }),
    brass: () => mat('gold', { color: '#c99a55', two: '#4c3318', rough: 0.34, metal: 1, env: 1.2 }),
    silver: () => mat('gold', { color: '#d5dbe6', two: '#4a4f60', rough: 0.24, metal: 1, env: 1.35 }),
    brown: () => mat('leather', { color: '#7a4a2a', two: '#a8713f', rough: 0.55, env: 0.85 }),
    black: () => mat('leather', { color: '#33262a', two: '#5a4038', rough: 0.5, env: 0.95 }),
    wood: () => mat('wood', { color: '#7a4c2a', two: '#b98650', rough: 0.55, env: 0.8 }),
    thread: () => mat('plain', { color: '#d8bd8c', rough: 0.85 }),
    ivory: () => mat('plain', { color: '#f1e6cd', rough: 0.32, env: 1.1 }),
    ink: () => mat('plain', { color: '#15131a', rough: 0.6 }),
    gem: (color, glow, by) => mat('gem', { color, glow: glow || color, glowBy: by || 0.8, rough: 0.07, metal: 0.1, env: 1.7, flat: true }),
  };

  // A blade along +y from y0 to y0 + len. half(t) = half width, thick(t) = half thickness at the ridge, groove = depth of the fuller 0…1.
  function blade(y0, len, half, thick, groove, bend, seg) {
    const rings = [], n = seg || 44;
    // One quarter, from the cutting edge inwards; the rest is its mirror image.
    const quarter = groove ? [[1, 0], [0.7, 0.62], [0.36, 1], [0.22, 1 - groove]] : [[1, 0], [0.7, 0.55]];
    for (let i = 0; i <= n; i++) {
      const t = i / n, w = half(t), d = thick(t), x0 = bend ? bend(t) : 0, y = y0 + len * t, ring = [], g = groove ? smooth(0.86, 0.7, t) : 0;
      const pt = (x, z) => ring.push(V(x0 + x * w, y, z * d));
      const q = groove ? quarter.map(([x, z], k) => k === 3 ? [x, lerp(1, z, g)] : [x, z]) : quarter;
      for (const [x, z] of q) pt(x, z);
      if (!groove) pt(0, 1);
      for (let k = q.length - 1; k > 0; k--) pt(-q[k][0], q[k][1]);
      for (const [x, z] of q) pt(-x, -z);
      if (!groove) pt(0, -1);
      for (let k = q.length - 1; k > 0; k--) pt(q[k][0], -q[k][1]);
      rings.push(ring);
    }
    return loft(rings, true);
  }
  // A grip along y with a strap wound around it.
  function grip(y0, y1, r, turns, flat) {
    const rings = [], n = Math.round(turns * 9), m = 18;
    for (let i = 0; i <= n; i++) {
      const t = i / n, ring = [], body = r(t);
      for (let j = 0; j < m; j++) { const a = j / m * 2 * PI, k = ((t * turns + j / m) % 1), over = body * (1 + 0.13 * (Math.pow(Math.sin(k * PI), 0.45) - 0.6)); ring.push(V(Math.cos(a) * over, lerp(y0, y1, t), Math.sin(a) * over * (flat || 0.8))); }
      rings.push(ring);
    }
    return loft(rings);
  }
  const at = (g, x, y, z) => { g.translate(x, y, z); return g; };

  // ---------------------------------------------------------------------------
  // Weapons

  const MODELS = {
    // An honest soldier's dagger: a fullered blade with old rust, an iron cross, a leather grip.
    dagger(k) {
      const steel = P.steel(), iron = P.dark(), t0 = 0.2;
      k.add(steel, blade(t0, 0.44, through([[0, 0.036], [0.12, 0.037], [0.55, 0.031], [0.82, 0.021], [0.94, 0.01], [1, 0.0004]]), through([[0, 0.0085], [0.7, 0.0068], [1, 0.0006]]), 0.55));
      k.add(iron, rope([V(-0.1, t0 + 0.022, 0), V(-0.06, t0 + 0.002, 0), V(0, t0 - 0.004, 0), V(0.06, t0 + 0.002, 0), V(0.1, t0 + 0.022, 0)], t => 0.0115 + 0.004 * bump(t - 0.5, 0.16), 28, 10, { flat: [1, 1.25] }));
      k.both(iron, ball(0.0165, 12), { at: [0.103, t0 + 0.025, 0] });
      k.add(iron, bar(0.05, 0.03, 0.036, 0.006), { at: [0, t0 - 0.002, 0] });
      k.add(P.brown(), grip(0.056, t0 - 0.014, through([[0, 0.0165], [0.5, 0.0195], [1, 0.0165]]), 8));
      for (const y of [0.056, t0 - 0.016]) k.add(P.brass(), new THREE.TorusGeometry(0.0165, 0.0038, 8, 20), { at: [0, y, 0], turn: [PI / 2, 0, 0], size: [1, 0.84, 1] });
      k.add(iron, lathe([[0, -0.031], [0.012, -0.03], [0.026, -0.018], [0.03, 0], [0.024, 0.017], [0.013, 0.026], [0, 0.027]], 20), { at: [0, 0.03, 0], size: [1, 1, 0.75] });
      k.add(P.brass(), lathe([[0, 0], [0.007, 0.001], [0.0085, 0.004], [0, 0.008]], 10), { at: [0, 0.0005, 0], turn: [PI, 0, 0] });
      k.tilt = 0.32;
    },

    // A miner's pick: a long ash haft, a forged head with a point on one side and a chisel on the other.
    pick(k) {
      const iron = P.dark(), hy = 0.575;
      k.add(P.wood(), rope([V(0.004, 0.0, 0), V(-0.004, 0.16, 0), V(0.003, 0.34, 0), V(0, 0.5, 0), V(0, 0.64, 0)], through([[0, 0.0235], [0.05, 0.0225], [0.2, 0.0185], [0.55, 0.0185], [0.85, 0.022], [1, 0.0245]]), 34, 14, { flat: [0.86, 1.12] }));
      // The head: one bent bar; its section turns from the thick eye into a point (left) and a flat edge (right).
      const rings = [], n = 46, curve = new THREE.CatmullRomCurve3([V(-0.285, hy - 0.115, 0), V(-0.2, hy - 0.035, 0), V(-0.1, hy + 0.003, 0), V(0, hy + 0.012, 0), V(0.1, hy + 0.003, 0), V(0.19, hy - 0.03, 0), V(0.262, hy - 0.088, 0)]);
      const tall = through([[0, 0.0012], [0.1, 0.011], [0.3, 0.021], [0.42, 0.027], [0.5, 0.031], [0.58, 0.027], [0.75, 0.02], [0.93, 0.0115], [1, 0.0016]]), wide = through([[0, 0.0012], [0.1, 0.0095], [0.3, 0.0165], [0.42, 0.026], [0.5, 0.034], [0.58, 0.026], [0.72, 0.0165], [0.9, 0.026], [1, 0.033]]);
      for (let i = 0; i <= n; i++) {
        const t = i / n, p = curve.getPoint(t), T = curve.getTangent(t), U = V(-T.y, T.x, 0), a = tall(t), b = wide(t), c = 0.62;
        rings.push([[1, c], [c, 1], [-c, 1], [-1, c], [-1, -c], [-c, -1], [c, -1], [1, -c]].map(([y, z]) => p.clone().addScaledVector(U, y * a).setZ(z * b)));
      }
      k.add(iron, loft(rings, true), { shade: (p) => 1 + 0.9 * smooth(0.19, 0.27, Math.abs(p.x)) });   // the ends are worn bright
      k.add(iron, lathe([[0.027, -0.035], [0.034, -0.032], [0.036, 0], [0.032, 0.03], [0.026, 0.034]], 18), { at: [0, hy - 0.022, 0], size: [0.95, 1, 1.05] });
      k.add(P.steel(), bar(0.012, 0.012, 0.03, 0.002), { at: [0, 0.641, 0] });   // the wedge
      for (const z of [-1, 1]) { k.add(iron, bar(0.019, 0.13, 0.006, 0.002), { at: [0, hy - 0.1, z * 0.0235] }); for (const y of [0.075, 0.135]) k.add(P.steel(), ball(0.0052, 8), { at: [0, hy - y, z * 0.0265] }); }
      k.add(P.brown(), grip(0.045, 0.2, () => 0.0235, 9, 1.05));
      for (const y of [0.045, 0.2]) k.add(P.thread(), new THREE.TorusGeometry(0.0225, 0.0032, 6, 18), { at: [0, y, 0], turn: [PI / 2, 0, 0] });
      k.tilt = 0.18;
    },

    // A war maul: a heavy eight-sided head bound in brass, a stone that weighs it down.
    hammer(k) {
      const iron = P.dark(), steel = P.steel(), brass = P.gold(), hy = 0.52, oct = (r, x, q) => [...Array(8).keys()].map(i => { const a = (i + 0.5) / 8 * 2 * PI, f = 1 / Math.cos(PI / 8); return V(x, hy + Math.sin(a) * r * f * (q || 1), Math.cos(a) * r * f); });
      k.add(P.wood(), rope([V(0, 0.03, 0), V(0, 0.3, 0), V(0, 0.65, 0)], through([[0, 0.021], [0.5, 0.019], [1, 0.023]]), 20, 14, { flat: [1, 1.1] }));
      const half = [[0, 0.066], [0.045, 0.066], [0.058, 0.06], [0.078, 0.06], [0.09, 0.078], [0.098, 0.083], [0.146, 0.083], [0.158, 0.074], [0.16, 0.07]];
      const prof = half.slice(1).reverse().map(([x, r]) => [-x, r]).concat(half);
      const parts = [];   // a ring for every bend, doubled so that each face stays flat
      for (let i = 0; i < prof.length - 1; i++) parts.push(loft([oct(prof[i][1], prof[i][0]), oct(prof[i + 1][1], prof[i + 1][0])], true));
      for (const [i, g] of parts.entries()) k.add(i === 0 || i === parts.length - 1 ? steel : iron, g, { tone: i < 2 || i > parts.length - 3 ? 1.25 : 1 });
      for (const s of [-1, 1]) {
        k.add(brass, loft([oct(0.0665, s * 0.026), oct(0.0705, s * 0.029), oct(0.0705, s * 0.041), oct(0.0665, s * 0.044)], true));
        k.add(steel, stone(8), { at: [s * 0.157, hy, 0], turn: [0, s * PI / 2, 0], size: [0.05, 0.05, 0.02] });
        for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI; k.add(brass, ball(0.0068, 8), { at: [s * 0.121, hy + Math.sin(a) * 0.083, Math.cos(a) * 0.083], size: [1, 1, 1] }); }
        k.add(brass, new THREE.TorusGeometry(0.031, 0.0055, 8, 22), { at: [0, hy, s * 0.068] });
        k.add(P.gem('#ff8a2a', '#ff6a10', 0.9), stone(8), { at: [0, hy, s * 0.066], turn: [0, s > 0 ? 0 : PI, 0], size: [0.028, 0.028, 0.02] });
        k.add(iron, bar(0.026, 0.15, 0.007, 0.002), { at: [0, hy - 0.135, s * 0.0235] });
        for (const y of [0.105, 0.15, 0.19]) k.add(brass, ball(0.0055, 8), { at: [0, hy - y, s * 0.027] });
      }
      k.add(iron, lathe([[0, 0.034], [0.012, 0.028], [0.026, 0.012], [0.033, 0], [0.033, -0.012]], 8), { at: [0, hy + 0.076, 0] });
      k.add(brass, lathe([[0.022, 0], [0.027, 0.003], [0.027, 0.018], [0.022, 0.021]], 18), { at: [0, 0.3, 0] });
      k.add(P.black(), grip(0.07, 0.3, () => 0.0235, 12, 1.06));
      k.add(brass, lathe([[0, -0.03], [0.014, -0.028], [0.028, -0.012], [0.03, 0.004], [0.024, 0.018], [0.026, 0.03], [0.022, 0.034]], 18), { at: [0, 0.036, 0] });
      k.tilt = 0.2;
    },

    // A gambler's stiletto: a blued wavy blade, silver leaves of clover for a guard, a real die for a pommel.
    luckDagger(k) {
      const silver = P.silver(), t0 = 0.215;
      const blue = mat('steel', { color: '#7fb4d8', two: '#2c4f8a', rough: 0.2, metal: 1, env: 1.55 }), wave = (t) => 0.0085 * Math.sin(t * PI * 5) * smooth(0, 0.15, t) * (1 - 0.7 * t);
      k.add(blue, blade(t0, 0.44, through([[0, 0.021], [0.08, 0.027], [0.5, 0.0235], [0.85, 0.0135], [1, 0.0004]]), through([[0, 0.0085], [0.8, 0.006], [1, 0.0006]]), 0.6, wave, 70));
      const glow = P.gem('#8ff0ff', '#3fd0ff', 1.5);   // small lucky signs in the fuller
      for (let i = 0; i < 6; i++) { const t = 0.12 + i * 0.105; for (const z of [-1, 1]) k.add(glow, stone(4), { at: [wave(t), t0 + 0.44 * t, z * 0.0035], turn: [0, z > 0 ? 0 : PI, 0], size: [0.0042, 0.0085, 0.004] }); }
      // Four leaves of clover: heart shapes around a stone.
      const leaf = []; for (let i = 0; i < 28; i++) { const a = i / 28 * 2 * PI, x = 16 * Math.pow(Math.sin(a), 3), y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a); leaf.push([x * 0.00155, (y + 17) * 0.00155]); }
      const green = mat('gold', { color: '#3fbf6a', two: '#0e5a34', rough: 0.22, metal: 0.75, env: 1.4 }), heart = outline(leaf, 0.016, 0.004), core = outline(leaf.map(([x, y]) => [x * 0.68, y * 0.68 + 0.007]), 0.021, 0.004);
      for (let i = 0; i < 4; i++) { const o = { at: [0, t0 - 0.006, 0], turn: [0, 0, i * PI / 2 + PI / 4] }; k.add(silver, heart, o); k.add(green, core, o); }
      for (const z of [-1, 1]) k.add(P.gem('#ffe9a0', '#ffb930', 0.8), stone(8), { at: [0, t0 - 0.006, z * 0.013], turn: [0, z > 0 ? 0 : PI, 0], size: [0.0125, 0.0125, 0.011] });
      k.add(P.black(), grip(0.078, t0 - 0.03, through([[0, 0.0135], [0.5, 0.0165], [1, 0.0135]]), 9));
      for (const y of [0.075, t0 - 0.034]) k.add(silver, new THREE.TorusGeometry(0.014, 0.004, 8, 20), { at: [0, y, 0], turn: [PI / 2, 0, 0] });
      // The die stands on a corner of its setting.
      const spin = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, PI / 5, 0)).setPosition(0, 0.04, 0), h = 0.0245;
      k.add(P.ivory(), outline([[-h, -h], [h, -h], [h, h], [-h, h]], h * 2, 0.005, 3), { on: spin });
      const pips = [[[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, 1], [-1, 1], [1, -1]], [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]];
      [[4, [0, 0, 0]], [2, [0, PI / 2, 0]], [1, [0, PI, 0]], [3, [0, -PI / 2, 0]], [5, [PI / 2, 0, 0]], [0, [-PI / 2, 0, 0]]].forEach(([n, r]) => { const face = spin.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...r))); for (const [x, y] of pips[n]) k.add(P.ink(), ball(0.0046, 10), { on: face, at: [x * 0.0125, y * 0.0125, h - 0.0002], size: [1, 1, 0.35] }); });
      k.add(silver, lathe([[0, 0.012], [0.008, 0.012], [0.02, 0.001], [0.016, -0.002]], 16), { at: [0, 0.0655, 0] });
      k.tilt = 0.32;
    },

    // Royal work of Lemuria: a broad golden leaf of a blade, a turquoise vein, wings for a guard.
    lemurianDagger(k) {
      const gold = P.gold(), pale = mat('steel', { color: '#ffce6e', two: '#a86a20', rough: 0.19, metal: 1, env: 1.6 }), sea = P.gem('#2fe0cf', '#14c8b4', 0.75), t0 = 0.215;
      k.add(pale, blade(t0, 0.44, through([[0, 0.022], [0.07, 0.026], [0.2, 0.031], [0.45, 0.046], [0.62, 0.043], [0.85, 0.021], [1, 0.0004]]), through([[0, 0.0105], [0.6, 0.0085], [1, 0.0006]]), 0.3));
      for (const z of [-1, 1]) {
        // The vein: stones in a golden frame that follow the middle of the blade.
        for (let i = 0; i < 7; i++) { const t = i / 6, y = t0 + 0.05 + 0.24 * t, w = 0.0062 - 0.003 * t; k.add(sea, stone(6), { at: [0, y, z * 0.0072], turn: [0, z > 0 ? 0 : PI, 0], size: [w, 0.0165 - 0.004 * t, 0.006] }); }
        for (const s of [-1, 1]) k.add(gold, rope([V(s * 0.0045, t0 + 0.022, z * 0.0095), V(s * 0.0105, t0 + 0.06, z * 0.0092), V(s * 0.0095, t0 + 0.2, z * 0.0082), V(s * 0.005, t0 + 0.3, z * 0.007), V(0, t0 + 0.335, z * 0.0062)], 0.0019, 26, 6));
        k.add(sea, stone(10), { at: [0, t0 - 0.004, z * 0.02], turn: [0, z > 0 ? 0 : PI, 0], size: [0.0195, 0.0195, 0.015] });
        k.add(gold, new THREE.TorusGeometry(0.021, 0.0042, 8, 24), { at: [0, t0 - 0.004, z * 0.018] });
      }
      k.add(gold, lathe([[0, -0.02], [0.022, -0.02], [0.027, -0.008], [0.027, 0.008], [0.022, 0.02], [0, 0.02]], 24), { at: [0, t0 - 0.004, 0], turn: [PI / 2, 0, 0], size: [1.05, 0.9, 1.05] });
      // Wings: three feathers on each side, the ends curl up.
      for (let i = 0; i < 3; i++) { const l = 0.118 - i * 0.026, y = t0 - 0.018 + i * 0.013; k.both(gold, rope([V(0.018, y, 0), V(0.018 + l * 0.45, y - 0.006, 0), V(0.018 + l * 0.85, y + 0.014, 0), V(0.018 + l, y + 0.046, 0), V(0.018 + l * 0.86, y + 0.058, 0)], through([[0, 0.0085], [0.4, 0.0095], [0.8, 0.006], [1, 0.0022]]), 26, 8, { flat: [1, 1.1 - i * 0.12] })); }
      k.both(sea, ball(0.0068, 10), { at: [0.121, t0 + 0.034, 0] });
      // The grip: a twisted golden rope between two rings.
      for (let i = 0; i < 4; i++) { const pts = []; for (let j = 0; j <= 14; j++) { const t = j / 14, a = t * 2 * PI * 1.5 + i * PI / 2, r = 0.0098 + 0.0024 * Math.sin(t * PI); pts.push(V(Math.cos(a) * r, lerp(0.07, t0 - 0.028, t), Math.sin(a) * r)); } k.add(i % 2 ? gold : mat('leather', { color: '#174f5c', two: '#2a8a90', rough: 0.4, env: 1 }), rope(pts, 0.0092, 34, 8)); }
      for (const y of [0.068, t0 - 0.03]) k.add(gold, new THREE.TorusGeometry(0.0175, 0.005, 8, 22), { at: [0, y, 0], turn: [PI / 2, 0, 0] });
      k.add(sea, facets(new THREE.IcosahedronGeometry(0.024, 0)), { at: [0, 0.032, 0] });
      for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4, c = Math.cos(a), s = Math.sin(a); k.add(gold, rope([V(c * 0.015, 0.064, s * 0.015), V(c * 0.028, 0.044, s * 0.028), V(c * 0.024, 0.018, s * 0.024), V(0, 0.002, 0)], through([[0, 0.0055], [0.6, 0.0042], [1, 0.003]]), 16, 6)); }
      k.tilt = 0.32;
    },

    // A sword knapped from the glass of a dragon's lair, held in black claws.
    dragonglass(k) {
      const glass = mat('glass', { color: '#1c1230', two: '#5a2f9a', glow: '#8a3dff', glowBy: 0.55, rough: 0.06, metal: 0.15, env: 2 }), iron = mat('iron', { color: '#6a627c', two: '#3a2c48', rough: 0.34, metal: 1, env: 1.6 }), t0 = 0.235;
      const rng = new RDC.Rng(31), half = through([[0, 0.03], [0.1, 0.034], [0.32, 0.038], [0.6, 0.044], [0.8, 0.034], [0.93, 0.015], [1, 0.0006]]), thick = through([[0, 0.0135], [0.6, 0.0115], [0.9, 0.007], [1, 0.0008]]);
      // Knapped: every ring is a little off, both edges are chipped, all faces are flat.
      const rings = [], n = 24;
      for (let i = 0; i <= n; i++) {
        const t = clamp(i / n + (i && i < n ? rng.range(-0.012, 0.012) : 0), 0, 1), w = half(t), d = thick(t), end = i === n ? 0 : 1, a = (1 - rng.range(0, 0.17) * end), b = (1 - rng.range(0, 0.17) * end), y = t0 + 0.52 * t, x = 0.016 * Math.sin(t * 2.6) * t;
        const q = () => rng.range(-0.14, 0.14) * end;
        rings.push([[a, 0], [0.55 + q(), 0.62 + q()], [q(), 1 + q()], [-0.55 + q(), 0.62 + q()], [-b, 0], [-0.55 + q(), -0.62 + q()], [q(), -1 + q()], [0.55 + q(), -0.62 + q()]].map(([u, z]) => V(x + u * w, y, z * d)));
      }
      k.add(glass, facets(loft(rings, true)));
      // Claws that hold the glass, wings of a guard, spikes.
      for (const z of [-1, 1]) for (const s of [-1, 0, 1]) k.add(iron, rope([V(s * 0.018, t0 - 0.02, z * 0.012), V(s * 0.026, t0 + 0.02, z * 0.021), V(s * 0.021, t0 + 0.055, z * 0.0175), V(s * 0.012, t0 + (s ? 0.082 : 0.1), z * 0.0125)], through([[0, 0.0095], [0.5, 0.0075], [1, 0.0008]]), 18, 7));
      k.both(iron, rope([V(0, t0 - 0.018, 0), V(0.05, t0 - 0.026, 0), V(0.1, t0 - 0.004, 0), V(0.128, t0 + 0.045, 0), V(0.124, t0 + 0.078, 0)], through([[0, 0.0165], [0.35, 0.0135], [0.7, 0.009], [1, 0.0008]]), 30, 8, { flat: [1, 1.05] }));
      for (const [x, y, l, a] of [[0.055, t0 - 0.03, 0.04, -2.7], [0.088, t0 - 0.018, 0.034, -2.25]]) k.both(iron, facets(new THREE.ConeGeometry(0.0085, l, 6)), { at: [x, y - 0.012, 0], turn: [0, 0, a] });
      const eye = P.gem('#c98aff', '#a040ff', 1.5);
      for (const z of [-1, 1]) { k.add(eye, stone(10), { at: [0, t0 - 0.018, z * 0.0155], turn: [0, z > 0 ? 0 : PI, 0], size: [0.0155, 0.0115, 0.012] }); k.add(P.ink(), ball(0.01, 8), { at: [0, t0 - 0.018, z * 0.0208], size: [0.13, 0.75, 0.13] }); }
      k.add(P.black(), grip(0.07, t0 - 0.036, through([[0, 0.0165], [0.45, 0.019], [1, 0.0165]]), 10));
      for (const y of [0.07, 0.145, t0 - 0.038]) k.add(iron, new THREE.TorusGeometry(0.0175, 0.0046, 6, 16), { at: [0, y, 0], turn: [PI / 2, 0, 0], size: [1, 0.85, 1] });
      for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4, c = Math.cos(a), s = Math.sin(a); k.add(iron, rope([V(c * 0.012, 0.066, s * 0.012), V(c * 0.029, 0.042, s * 0.029), V(c * 0.02, 0.014, s * 0.02), V(c * 0.006, 0.004, s * 0.006)], through([[0, 0.007], [0.6, 0.0052], [1, 0.001]]), 16, 6)); }
      k.add(eye, facets(new THREE.IcosahedronGeometry(0.022, 0)), { at: [0, 0.036, 0] });
      k.tilt = 0.28;
    },

    // ---------------------------------------------------------------------------
    // Armor

    vest(k) {
      const brown = P.brown(), dark = P.black(), brass = P.brass(), thread = P.thread(), lining = mat('cloth', { color: '#8d7a5e', rough: 0.95 });
      torsoPlates(k, brown, lining, { grow: 0, split: 0.075 });
      // Linen under the lacing.
      k.add(lining, shell((u, v) => torso(lerp(-0.2, 0.2, u), 0.04 + v * 0.7, -0.012), 6, 14, 0.003).outer, { tone: 0.8 });
      const hole = (s, h) => torso(s * 0.135, h, 0.004), rows = 6;
      for (let i = 0; i < rows; i++) {
        const h = 0.2 + i * 0.098;
        for (const s of [-1, 1]) {
          const p = hole(s, h); k.add(brass, new THREE.TorusGeometry(0.0062, 0.0024, 6, 12), { at: p.toArray(), turn: [0, s * 0.15, 0] });
          if (i < rows - 1) { const q = hole(-s, h + 0.098); k.add(thread, rope([p, p.clone().lerp(q, 0.5).add(V(0, 0, 0.008 + (s > 0 ? 0.004 : 0))), q], 0.0031, 8, 6)); }
        }
      }
      const top = hole(1, 0.2 + 0.098 * (rows - 1)), left = hole(-1, 0.2 + 0.098 * (rows - 1));
      k.add(thread, rope([left, left.clone().lerp(top, 0.5).add(V(0, 0.004, 0.01)), top], 0.0031, 8, 6));
      for (const s of [-1, 1]) k.add(thread, rope([s > 0 ? top : left, V(s * 0.02, top.y - 0.012, top.z + 0.016), V(s * 0.028, top.y - 0.052, top.z + 0.013), V(s * 0.024, top.y - 0.085, top.z + 0.01)], 0.0027, 14, 6));
      // Seams.
      for (const s of [-1, 1]) {
        k.seam(thread, line(26, t => torso(s * 0.19, 0.03 + t * 0.7, 0.002)), 0.0014);
        k.seam(thread, line(24, t => torso(s * lerp(0.62, 0.5, t), 0.18 + t * 0.62, 0.0018)), 0.0013);
        k.seam(thread, line(24, t => torso(PI + s * lerp(0.5, 0.42, t), 0.18 + t * 0.7, 0.0018)), 0.0013);
      }
      k.seam(thread, line(26, t => torso(PI, 0.16 + t * 0.7, 0.002)), 0.0014);
      belt(k, dark, brass, 0.13, 0.021);
      skirt(k, brown, brass, { n: 12, len: 0.135, w: 0.066, thread });
      // Shoulders: three lames of leather, one over the other.
      pauldrons(k, brown, brass, { n: 3, size: 1, edge: null, thread });
    },

    crystalMail(k) {
      const mail = mat('mail', { color: '#aebccf', two: '#4a5468', rough: 0.3, metal: 1, env: 1.6 }), dark = mat('leather', { color: '#2c3a52', two: '#47618a', rough: 0.5, env: 1 }), silver = P.silver(), ice = P.gem('#9fe0ff', '#3aa8ff', 0.7), lining = mat('cloth', { color: '#3a4258', rough: 0.95 });
      // Body and skirt of the shirt in one piece, open below.
      const shirt = shell((u, v) => { const a = u * 2 * PI + PI, h = lerp(-0.4, 0.99, v), p = torso(a, Math.max(0, h), 0.004 + 0.05 * smooth(0.1, -0.4, h)); p.y = Y0 + h * TALL + (v === 0 ? 0 : 0); if (h < 0) p.y += 0.006 * Math.sin(a * 9) * smooth(0, -0.4, h); return p; }, 72, 30, 0.004);
      k.sheet(mail, shirt, { rings: [64, 34] }, lining);
      sleeves(k, mail, lining, { len: 0.17, r: 0.058, out: 0.62, rings: [22, 11], trim: silver });
      yoke(k, mail, lining, { rings: [60, 6] });
      k.add(dark, rope(ringAt(24, a => torso(a, 1.02, -0.045).setY(Y0 + TALL + 0.032 - 0.012 * Math.cos(a))), 0.0125, 48, 8, { closed: true, flat: [1, 1.2] }));
      // Dagged hem: small silver drops.
      for (let i = 0; i < 26; i++) { const a = i / 26 * 2 * PI, p = torso(a, 0, 0.052); k.add(silver, stone(6), { at: [p.x, Y0 - 0.4 * TALL - 0.004, p.z], turn: [0, a, 0], size: [0.0075, 0.0125, 0.0055] }); }
      belt(k, dark, silver, 0.1, 0.02);
      // A heart of ice on the chest: crystals in a silver frame.
      const heart = torso(0, 0.7, 0.012);
      const plateOut = outline([[0, -0.085], [0.034, -0.045], [0.062, 0.012], [0.05, 0.05], [0.022, 0.044], [0, 0.06], [-0.022, 0.044], [-0.05, 0.05], [-0.062, 0.012], [-0.034, -0.045]], 0.016, 0.005);
      k.add(silver, plateOut, { at: [0, heart.y, heart.z], turn: [-0.05, 0, 0] });
      k.add(ice, stone(6), { at: [0, heart.y - 0.004, heart.z + 0.008], size: [0.022, 0.044, 0.02] });
      for (const s of [-1, 1]) { k.add(ice, stone(6), { at: [s * 0.033, heart.y + 0.014, heart.z + 0.006], turn: [0, 0, s * -0.7], size: [0.0105, 0.022, 0.013] }); k.add(ice, stone(6), { at: [s * 0.019, heart.y - 0.044, heart.z + 0.006], turn: [0, 0, s * 0.45], size: [0.007, 0.014, 0.009] }); }
      // Straps to the back, shards grown on the shoulders.
      for (const s of [-1, 1]) k.add(dark, rope([V(s * 0.045, heart.y + 0.04, heart.z + 0.002), torso(s * 0.36, 0.9, 0.009), torso(s * 0.7, 1.0, -0.012).add(V(0, 0.026, 0)), torso(PI - s * 0.36, 0.9, 0.009), torso(PI, 0.7, 0.008)], 0.0085, 30, 8, { flat: [1.2, 0.35], lean: V(0, 1, 0.4) }));
      const rng = new RDC.Rng(5);
      for (const s of [-1, 1]) for (let i = 0; i < 8; i++) {
        const big = i < 3, a = rng.range(-1, 1), l = big ? rng.range(0.05, 0.075) : rng.range(0.022, 0.04), w = l * rng.range(0.2, 0.27), x = s * (0.128 + rng.range(0, 0.05)), z = a * 0.045;
        k.add(ice, shard(), { at: [x, Y0 + TALL * 1.02 - Math.abs(x) * 0.28 + 0.028 + l * 0.35, z], turn: [a * 0.6, rng.range(0, 3), -s * rng.range(0.15, 0.75)], size: [w, l, w] });
      }
    },

    gamblerCoat(k) {
      k.size = 0.88;
      const red = mat('cloth', { color: '#8e1626', two: '#4a0a18', rough: 0.72, env: 0.9 }), satin = mat('cloth', { color: '#2a1424', two: '#120810', rough: 0.4, env: 1.2 }), gold = P.gold(), dark = P.black(), vestM = mat('leather', { color: '#26304a', two: '#3f5480', rough: 0.45, env: 1.1 }), white = mat('cloth', { color: '#e8e2d6', rough: 0.8 });
      // The waistcoat and a neckcloth inside the open coat.
      k.sheet(vestM, shell((u, v) => torso(lerp(-0.75, 0.75, u), lerp(0.02, 0.92, v), -0.014), 16, 16, 0.004), {}, dark);
      for (let i = 0; i < 5; i++) { const p = torso(0, 0.18 + i * 0.125, -0.012); k.add(gold, ball(0.0068, 10), { at: p.toArray(), size: [1, 1, 0.6] }); }
      for (let i = 0; i < 3; i++) {   // a neckcloth in three ruffles
        const y = Y0 + TALL * (0.8 + i * 0.075), w = 0.034 - i * 0.005;
        k.sheet(white, shell((u, v) => { const x = (u - 0.5) * 2, d = 1 - v; return V(x * w * (0.35 + 0.75 * d), y + 0.05 * v - 0.007 * (1 - x * x) * d, 0.094 - i * 0.004 + 0.012 * d - 0.012 * x * x + 0.0055 * d * Math.sin(u * PI * 7 + i)); }, 30, 6, 0.002, () => V(0, 0, 1)), { shade: (p, u, v) => 0.72 + 0.3 * (1 - v) + 0.14 * Math.sin(u * PI * 7 + i) });
      }
      k.sheet(white, shell((u, v) => { const a = lerp(-1.5, 1.5, u); return V(Math.sin(a) * 0.056, Y0 + TALL * 0.965 + v * 0.036 + 0.012 * Math.abs(a), Math.cos(a) * 0.05 + 0.018); }, 16, 4, 0.003), { tone: 0.95 });
      k.add(P.gem('#ff4a5e', '#e01030', 0.6), stone(8), { at: [0, Y0 + TALL * 0.965, 0.085], size: 0.0105 });
      // The coat: one sheet from edge to edge, narrow at the waist, wide and folded below.
      const body = (u, v) => {
        const h = lerp(-0.62, 1.0, v), gap = lerp(0.42, 0.3, smooth(-0.62, 0.3, h)) + 0.24 * smooth(0.45, 1, h), a = lerp(gap, 2 * PI - gap, u), low = smooth(0.12, -0.62, h), p = torso(a, Math.max(0, h), 0.009 + 0.085 * low);
        const f = 0.014 * low * (Math.sin(a * 9 + 1) + 0.5 * Math.sin(a * 17)); p.x += Math.sin(a) * f; p.z += Math.cos(a) * f; p.y = Y0 + h * TALL + 0.012 * low * Math.cos(a) * -1; return p;
      };
      k.sheet(red, shell(body, 84, 34, 0.005), { shade: (p, u) => 1 - 0.18 * (0.5 + 0.5 * Math.sin((u * 5.6 + 0.34) * 9 + 2.6)) * smooth(Y0 + 0.05, Y0 - 0.2, p.y) }, satin);
      yoke(k, red, satin, {});
      for (const u of [0, 1]) k.add(gold, rope(line(24, t => body(u, t * 0.985)), 0.0042, 40, 6));
      k.add(gold, rope(line(40, t => body(t, 0.004)), 0.0042, 90, 6));
      // Lapels: folded back, satin with a golden edge.
      for (const s of [-1, 1]) {
        const lap = shell((u, v) => { const h = lerp(0.42, 1.0, v), w = Math.sin(Math.min(1, v * 1.28) * PI * 0.5) * (v > 0.74 ? 1 - 0.45 * smooth(0.74, 0.8, v) : 1), a = 0.3 + 0.24 * smooth(0.45, 1, h) + u * 0.42 * w; return torso(s * a, h, 0.0125 + 0.006 * Math.sin(u * PI)); }, 10, 26, 0.003);
        k.sheet(satin, lap, {}, satin);
        k.add(gold, rope(line(20, t => { const v = t * 0.98, h = lerp(0.42, 1.0, v), w = Math.sin(Math.min(1, v * 1.28) * PI * 0.5) * (v > 0.74 ? 1 - 0.45 * smooth(0.74, 0.8, v) : 1); return torso(s * (0.3 + 0.24 * smooth(0.45, 1, h) + 0.42 * w), h, 0.0135); }), 0.0026, 44, 6));
        for (let i = 0; i < 4; i++) { const p = torso(s * 0.52, 0.02 + i * 0.12, 0.014 + 0.02 * smooth(0.1, 0, i * 0.12)); k.add(gold, lathe([[0, 0.006], [0.0075, 0.005], [0.0105, 0], [0.0085, -0.002]], 14), { at: p.toArray(), turn: [PI / 2, 0, -s * 0.0] }); }
        // Pockets with flaps, a hand of cards in the left one.
        const q = torso(s * 0.78, -0.0, 0.032).setY(Y0 - 0.032); k.add(red, bar(0.074, 0.03, 0.008, 0.003), { at: q.toArray(), turn: [-0.12, s * 0.72, 0], tone: 1.15 }); k.add(gold, bar(0.076, 0.004, 0.0105, 0.0015), { at: [q.x, q.y - 0.0145, q.z + 0.001], turn: [-0.12, s * 0.72, 0] });
        if (s > 0) for (let i = 0; i < 3; i++) { const on = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.1, 0.72, 0)).setPosition(q.x - 0.004, q.y + 0.012, q.z + 0.001 - i * 0.002); k.add(P.ivory(), bar(0.034, 0.054, 0.0018, 0.0006), { on, at: [(i - 1) * 0.013, 0.014, i * 0.0022], turn: [0, 0, (1 - i) * 0.24] }); k.add(i === 1 ? P.ink() : P.gem('#ff3040', '#c01020', 0.3), stone(4), { on, at: [(i - 1) * 0.0185, 0.027, i * 0.0022 + 0.001], turn: [0, 0, (1 - i) * 0.24], size: [0.0055, 0.0075, 0.0012] }); }
      }
      collar(k, red, satin, gold, { h: 0.075, flare: 0.03, gap: 0.75 });
      sleeves(k, red, satin, { len: 0.29, r: 0.05, out: 0.3, folds: true, cuff: satin, trim: gold });
    },

    chanceCloak(k) {
      k.size = 0.94;
      const green = mat('cloth', { color: '#1f6e56', two: '#0d3a30', rough: 0.8, env: 0.9 }), lining = mat('cloth', { color: '#a8823c', two: '#6a4a1c', rough: 0.55, env: 1 }), gold = P.gold();
      const S = cape({ y0: 0.0, y1: 0.47, hem: 0.2, folds: 11, deep: 0.021, gap0: 0.42, gap1: 0.16, seed: 1 });
      k.sheet(green, shell(S, 110, 34, 0.004), { shade: foldShade(S, 11) }, lining);
      for (const u of [0, 1]) k.add(gold, rope(line(26, t => S(u, t)), 0.0044, 50, 6));
      // A woven border along the hem: gold thread in diamonds.
      k.add(gold, rope(line(90, t => S(t, 0.0)), 0.004, 200, 6)); k.add(gold, rope(line(90, t => out(S(t, 0.1), 0.002)), 0.0018, 200, 5));
      for (let i = 0; i < 38; i++) { const p = out(S((i + 0.5) / 38, 0.05), 0.0015); k.add(i % 2 ? gold : P.gem('#ffe08a', '#e09a20', 0.35), stone(4), { at: p.toArray(), turn: [0, Math.atan2(p.x, p.z), 0], size: [0.006, 0.0095, 0.004] }); }
      // Shoulder cape with a cut edge, then the hood.
      const C = cape({ y0: 0.31, y1: 0.485, hem: 0.186, folds: 8, deep: 0.007, gap0: 0.3, gap1: 0.12, seed: 2, grow: 0.021 });
      const cut = (u, v) => { const p = C(u, v); p.y -= 0.022 * Math.abs(Math.sin(u * PI * 9)) * (1 - v); return p; };
      k.sheet(green, shell(cut, 108, 16, 0.004), { tone: 1.2 }, lining); k.add(gold, rope(line(108, t => cut(t, 0)), 0.0034, 216, 6));
      hood(k, green, lining, gold);
      // The clasp: a golden die between two leaves, on a chain.
      const z = 0.108, y = 0.452;
      const h = 0.0165, spin = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.5, 0.65, 0.2)).setPosition(0, y, z + 0.012);
      k.add(gold, outline([[-h, -h], [h, -h], [h, h], [-h, h]], h * 2, 0.0038, 3), { on: spin });
      [[[0, 0]], [[-1, -1], [1, 1], [-1, 1], [1, -1]], [[-1, -1], [0, 0], [1, 1]]].forEach((list, i) => { const face = spin.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...[[0, 0, 0], [0, -PI / 2, 0], [-PI / 2, 0, 0]][i]))); for (const [a, b] of list) k.add(P.ink(), ball(0.0034, 8), { on: face, at: [a * 0.0085, b * 0.0085, h - 0.0002], size: [1, 1, 0.35] }); });
      for (const s of [-1, 1]) { k.add(gold, lathe([[0, 0.006], [0.013, 0.004], [0.016, 0], [0.013, -0.003]], 16), { at: [s * 0.048, y + 0.004, z - 0.008], turn: [PI / 2, 0, 0] }); k.add(P.gem('#5affb0', '#10c878', 0.7), stone(8), { at: [s * 0.048, y + 0.004, z - 0.002], size: 0.0085 }); for (let i = 0; i < 3; i++) k.add(gold, new THREE.TorusGeometry(0.0052, 0.0017, 6, 12), { at: [s * (0.021 + i * 0.0078), y - 0.002 + i * 0.002, z + 0.004 - i * 0.003], turn: [i % 2 ? PI / 2 : 0.2, 0, 0], size: [1.2, 1, 1] }); }
    },

    cuirass(k) {
      const gold = P.gold(), blue = mat('leather', { color: '#14304e', two: '#25608a', rough: 0.45, env: 1.1 }), sea = P.gem('#2fe0cf', '#14c8b4', 0.75), lining = mat('leather', { color: '#4a2f22', two: '#6a4630', rough: 0.8 });
      // A chest forged after the body of a hero.
      const muscle = (a, h) => {
        const f = Math.atan2(Math.sin(a), Math.cos(a)), b = PI - Math.abs(f), x = Math.abs(f);
        const pec = 0.021 * bump(x - 0.43, 0.36) * smooth(0.52, 0.64, h) * (1 - smooth(0.74, 0.98, h)), abs = 0.0075 * bump(x - 0.2, 0.15) * Math.pow(Math.abs(Math.sin((h - 0.1) / 0.15 * PI)), 0.6) * smooth(0.1, 0.14, h) * smooth(0.56, 0.52, h);
        const rib = 0.006 * bump(x - 0.78, 0.2) * bump(h - 0.44, 0.16), mid = -0.0065 * bump(x, 0.055) * smooth(0.98, 0.8, h), back = 0.012 * bump(b - 0.42, 0.28) * bump(h - 0.74, 0.18) - 0.008 * bump(b, 0.09);
        return pec + abs + rib + mid + back;
      };
      torsoPlates(k, gold, lining, { grow: 0.004, relief: muscle, nu: 40, nv: 32, shade: (p, h, a) => 0.62 + 0.5 * clamp(muscle(a, h) / 0.012 + 0.35, 0, 1) });
      // Raised borders.
      const onto = (a, h, up) => torso(a, h, 0.004 + muscle(a, h) + up);
      for (const back of [0, 1]) {
        const A = (u, v) => plateAt(u, v, back), edge = (list) => k.add(gold, rope(list.map(([u, v]) => { const [a, h] = A(u, v); return onto(a, h, 0.001); }), 0.0052, 44, 6), { tone: 1.25 });
        edge(line(40, t => [lerp(-1, 1, t), 1])); for (const s of [-1, 1]) edge(line(22, t => [s, lerp(0.5, 1, t)]));
        k.add(gold, rope(line(40, t => onto((back ? PI : 0) + lerp(-PI / 2, PI / 2, t), 0.015, 0.002)), 0.0066, 44, 6), { tone: 1.2 });
      }
      // Scrolls on the chest around a stone of the sea.
      const c = onto(0, 0.77, 0.004);
      for (const s of [-1, 1]) for (const [dir, l] of [[1, 1], [-1, 0.72]]) {
        const pts = []; for (let i = 0; i <= 22; i++) { const t = i / 22, r = (0.024 - 0.02 * t) * l, a = t * PI * 3.1; const px = s * (0.05 * l + 0.008 - Math.cos(a) * r), py = dir * (0.014 + Math.sin(a) * r * 0.9 + 0.012 * l); const ang = Math.asin(clamp(px / 0.17, -1, 1)); pts.push(onto(ang, 0.77 + py / TALL, 0.0022)); }
        pts.unshift(onto(s * 0.1, 0.77 + dir * 0.012, 0.0022)); k.add(gold, rope(pts, through([[0, 0.0044], [0.7, 0.0034], [1, 0.0042]]), 44, 5), { tone: 1.3 });
      }
      k.add(gold, lathe([[0, 0.002], [0.022, 0.004], [0.03, 0.002], [0.034, -0.006]], 24), { at: c.toArray(), turn: [PI / 2, 0, 0], tone: 1.2 });
      k.add(sea, stone(10), { at: [c.x, c.y, c.z + 0.005], size: [0.022, 0.022, 0.017] });
      for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI; k.add(gold, ball(0.0036, 8), { at: [c.x + Math.cos(a) * 0.0285, c.y + Math.sin(a) * 0.0285, c.z + 0.004] }); }
      belt(k, blue, gold, 0.02, 0.019, sea);
      skirt(k, blue, gold, { n: 13, len: 0.15, w: 0.056, tips: gold });
      pauldrons(k, gold, gold, { n: 4, size: 1.12, edge: gold, gem: sea });
    },

    deepMantle(k) {
      const deep = mat('cloth', { color: '#231d5e', two: '#0e0c30', rough: 0.6, env: 1.1 }), lining = mat('cloth', { color: '#145a78', two: '#0a2c48', rough: 0.45, env: 1.2 }), silver = P.silver(), pearl = P.gem('#c8f4ff', '#5ae0ff', 1.1), scales = mat('scale', { color: '#3d3f9e', two: '#2aa0b0', glow: '#28b8ff', glowBy: 0.8, rough: 0.24, metal: 0.65, env: 1.5 }), light = P.gem('#7ff0ff', '#28c8ff', 1.7);
      const S = cape({ y0: 0.0, y1: 0.5, hem: 0.215, folds: 9, deep: 0.024, gap0: 0.55, gap1: 0.18, seed: 5 });
      // The hem ends in points, like fins.
      const fin = (u, v) => { const p = S(u, v); p.y += 0.036 * (1 - Math.abs(Math.sin(u * PI * 9))) * Math.pow(1 - v, 3); return p; };
      k.sheet(deep, shell(fin, 108, 34, 0.004), { shade: foldShade(S, 9) }, lining);
      k.add(silver, rope(line(108, t => fin(t, 0)), 0.003, 216, 6)); for (const u of [0, 1]) k.add(silver, rope(line(26, t => fin(u, t)), 0.0038, 50, 6));
      // Living light: dots that climb the folds, bigger below.
      const rng = new RDC.Rng(8);
      for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const v = 0.05 + j * 0.075, u = (i + 0.5) / 9 + 0.012 * Math.sin(j * 1.3 + i), p = out(fin(u, v), 0.0012), r = 0.0056 - j * 0.0006 + rng.range(-0.0006, 0.0006); k.add(light, ball(1, 8), { at: p.toArray(), size: [r, r, r] }); }
      // A mantle of scales over the shoulders.
      const C = cape({ y0: 0.3, y1: 0.505, hem: 0.192, folds: 0, deep: 0, gap0: 0.32, gap1: 0.16, seed: 2, grow: 0.014 });
      const wave = (u, v) => { const p = C(u, v); p.y -= 0.02 * Math.abs(Math.sin(u * PI * 13)) * Math.pow(1 - v, 2); return p; };
      k.sheet(scales, shell(wave, 104, 18, 0.005), { rings: [30, 9] }, lining); k.add(silver, rope(line(104, t => wave(t, 0)), 0.0034, 208, 6));
      // A high collar like a fan of fins, with silver ribs.
      const fan = (u, v) => { const a = lerp(0.62, 2 * PI - 0.62, u), b = 1 - Math.abs(u - 0.5) * 2, r = 0.062 + v * (0.03 + 0.035 * b), tall = 0.05 + 0.085 * Math.pow(b, 0.8); return V(Math.sin(a) * r * 1.12, 0.49 + v * tall - 0.014 * v * Math.abs(Math.sin(u * PI * 8)), Math.cos(a) * r - 0.006); };
      k.sheet(deep, shell(fan, 64, 10, 0.0045), { tone: 1.2 }, scales);
      for (let i = 0; i <= 8; i++) { const u = i / 8; k.add(silver, rope(line(8, t => { const p = fan(clamp(u, 0.003, 0.997), t * 1.0); return out(p, 0.001); }), through([[0, 0.0044], [1, 0.0022]]), 12, 6)); const p = fan(clamp(u, 0.003, 0.997), 1); k.add(pearl, ball(0.0052, 10), { at: p.toArray() }); }
      // The clasp: a shell with a pearl that shines.
      const y = 0.462, z = 0.112;
      for (let i = -3; i <= 3; i++) k.add(silver, rope([V(0, y - 0.026, z + 0.004), V(Math.sin(i * 0.36) * 0.026, y - 0.026 + Math.cos(i * 0.36) * 0.03, z + 0.012), V(Math.sin(i * 0.36) * 0.043, y - 0.026 + Math.cos(i * 0.36) * 0.05, z + 0.004)], through([[0, 0.003], [0.7, 0.0076], [1, 0.0056]]), 12, 7));
      k.add(pearl, ball(0.0135, 16), { at: [0, y - 0.012, z + 0.02] });
      for (const s of [-1, 1]) k.add(silver, rope([V(s * 0.032, y, z), V(s * 0.06, y - 0.016, z + 0.0), V(s * 0.09, y + 0.004, z - 0.016)], 0.0036, 16, 6));
    },
  };

  // ---------------------------------------------------------------------------
  // The body armor is worn on. a = angle (0 in front), h = 0 at the waist … 1 at the shoulders.

  const Y0 = 0.15, TALL = 0.4;
  const WIDE = through([[0, 0.128], [0.16, 0.12], [0.42, 0.142], [0.68, 0.168], [0.85, 0.165], [1, 0.14]]), DEEP = through([[0, 0.092], [0.16, 0.088], [0.42, 0.1], [0.68, 0.112], [0.85, 0.1], [1, 0.07]]);
  function torso(a, h, grow) {
    const s = Math.sin(a), c = Math.cos(a), e = 2.35, k = Math.pow(Math.pow(Math.abs(s), e) + Math.pow(Math.abs(c), e), -1 / e), g = grow || 0;
    return V(s * k * (WIDE(h) + g), Y0 + h * TALL, c * k * (DEEP(h) + g));
  }
  const line = (n, f) => [...Array(n + 1).keys()].map(i => f(i / n));
  const ringAt = (n, f) => [...Array(n).keys()].map(i => f(i / n * 2 * PI));
  const out = (p, d) => { const l = Math.hypot(p.x, p.z) || 1; p.x += p.x / l * d; p.z += p.z / l * d; return p; };
  const shard = () => facets(lathe([[0, -1], [0.75, -0.75], [1, 0.25], [0, 1]], 6));

  // A front or a back plate: u -1…1 across, v 0…1 up, with room for the arms and the neck. Gives [a, h].
  function plateAt(u, v, back) {
    const x = Math.abs(u), top = lerp(back ? 0.93 : 0.8, 1.0, smooth(0.2, 0.68, x)), h = v * top, arm = lerp(PI / 2, 0.86, smooth(0.5, 0.76, h));
    return [(back ? PI : 0) + u * arm, h];
  }
  function torsoPlates(k, m, lining, o) {
    const nu = o.nu || 28, nv = o.nv || 22, relief = o.relief || (() => 0), f = (u, v, back) => { const [a, h] = plateAt(u, v, back); return torso(a, h, o.grow + relief(a, h)); };
    const shade = o.shade && ((back, from, to) => (p, u, v) => { const [a, h] = plateAt(lerp(from, to, u), v, back); return o.shade(p, h, a); });
    const put = (back, from, to, n) => k.sheet(m, shell((u, v) => f(lerp(from, to, u), v, back), n, nv, 0.0085), { shade: shade && shade(back, from, to) }, lining);
    if (o.split) for (const s of [-1, 1]) put(0, s * o.split, s, nu / 2); else put(0, -1, 1, nu);
    put(1, -1, 1, nu);
    // Straps over the shoulders join front and back.
    for (const s of [-1, 1]) {
      const strap = (u, v) => { const w = lerp(0.62, 0.99, u), p = f(s * w, 1, 0), q = f(s * w, 1, 1), t = v * PI, z = lerp(p.z, q.z, 0.5 - 0.5 * Math.cos(t)); return V(lerp(p.x, q.x, v), lerp(p.y, q.y, v) + Math.sin(t) * (0.044 - 0.014 * u), z); };
      k.sheet(m, shell(strap, 8, 16, 0.0085, () => V(0, 1, 0)), { shade: o.shade ? () => 0.95 : undefined }, lining);
    }
  }
  function belt(k, m, metal, h, half, gem) {
    const f = (u, v) => torso(u * 2 * PI + PI, h + (v - 0.5) * half * 2 / TALL, 0.0125);
    k.sheet(m, shell(f, 60, 4, 0.007), { tone: 0.9 });
    const p = torso(0, h, 0.0165), w = half * 1.5;
    if (gem) { k.add(metal, lathe([[0, 0.006], [w * 0.9, 0.005], [w * 1.15, 0], [w * 1.1, -0.006]], 20), { at: p.toArray(), turn: [PI / 2, 0, 0] }); k.add(gem, stone(8), { at: [p.x, p.y, p.z + 0.005], size: [w * 0.62, w * 0.62, 0.011] }); }
    else {
      k.add(metal, rope([V(-w, p.y - w * 0.85, p.z), V(w, p.y - w * 0.85, p.z), V(w, p.y + w * 0.85, p.z), V(-w, p.y + w * 0.85, p.z)], 0.0044, 44, 7, { closed: true }));
      k.add(metal, rope([V(-w, p.y, p.z + 0.002), V(0, p.y, p.z + 0.006), V(w * 1.05, p.y, p.z + 0.003)], 0.003, 8, 6));
      k.add(m, rope([torso(0.16, h, 0.016), torso(0.5, h - 0.01, 0.021), torso(0.72, h - 0.05, 0.022), torso(0.76, h - 0.16, 0.024)], through([[0, half * 0.75], [0.9, half * 0.7], [1, half * 0.3]]), 22, 8, { flat: [1, 0.22], lean: V(0.5, 0, 1) }), { tone: 1.1 });
    }
    for (const s of [-1, 1]) for (const a of [0.42, 1.0, 1.7, 2.4]) { const q = torso(s * a, h, 0.0135); k.add(metal, ball(0.0046, 8), { at: q.toArray() }); }
  }
  // Strips of leather that hang from the waist.
  function skirt(k, m, metal, o) {
    for (const row of [1, 0]) for (let i = 0; i < o.n; i++) {
      const a = (i + (row ? 0.5 : 0)) / o.n * 2 * PI, p = torso(a, 0.03, row ? -0.004 : 0.004), n = V(Math.sin(a) * DEEP(0), 0, Math.cos(a) * WIDE(0)).normalize(), len = o.len * (row ? 0.92 : 1), flare = 0.2 + 0.04 * Math.sin(i * 2.4);
      const on = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-flare, Math.atan2(n.x, n.z), 0, 'YXZ')).setPosition(p), w = o.w / 2;
      const strip = shell((u, v) => { const x = (u - 0.5) * 2, tip = 0.02 * (1 - x * x); return V(x * w * lerp(1.04, 0.9, v), -v * (len - 0.02) - v * tip, 0.004 * (1 - x * x) + 0.007 * Math.sin(v * 2.6)); }, row ? 2 : 4, row ? 4 : 7, 0.005, () => V(0, 0, 1));
      const place = { on, tone: row ? 0.7 : 0.95 + 0.12 * Math.sin(i * 5.1) };
      k.add(m, strip.outer, place); k.add(m, strip.inner, { on, tone: 0.45 }); k.add(m, strip.rim, { on, tone: 1.2 });
      if (row) continue;
      if (o.thread) for (const s of [-1, 1]) k.seam(o.thread, line(9, t => V(s * w * lerp(0.84, 0.72, t), -0.012 - t * (len - 0.034), 0.0035 + 0.007 * Math.sin(t * 2.4)).applyMatrix4(on)), 0.0012);
      k.add(metal, ball(0.0056, 8), { on, at: [0, -len * 0.62, 0.0105], size: [1, 1, 0.6] });
      if (o.tips) { k.add(o.tips, outline([[-w * 0.9, 0.012], [w * 0.9, 0.012], [w * 0.84, -0.014], [0, -0.032], [-w * 0.84, -0.014]], 0.008, 0.0025), { on, at: [0, -len + 0.024, 0.004] }); k.add(o.tips, bar(w * 1.94, 0.006, 0.009, 0.002), { on, at: [0, -len * 0.38, 0.0075] }); }
    }
  }
  // A cap over the shoulder and narrow plates below it, each from under the one above.
  function pauldrons(k, m, metal, o) {
    const S = o.size, C = V(0.112, Y0 + TALL - 0.012, 0), T = 0.62, up = V(Math.sin(T), Math.cos(T), 0), side = V(Math.cos(T), -Math.sin(T), 0);
    // b = angle from the top of the cap, a = around it (0 = down the arm)
    const cap = (a, b, big) => C.clone().addScaledVector(up, Math.cos(b) * 0.062 * S * big).addScaledVector(side, Math.sin(b) * Math.cos(a) * 0.066 * S * big).add(V(0, 0, Math.sin(b) * Math.sin(a) * 0.08 * S * big));
    const away = (p) => p.clone().sub(C);
    for (let i = o.n - 1; i >= 0; i--) {
      const big = 1 - 0.012 * i, f = i ? (u, v) => cap(lerp(-1.45, 1.45, u), lerp(1.2, 1.5, v) + 0.27 * i - 0.12 * Math.pow(Math.abs(u - 0.5) * 2, 2) * i, big + 0.05 * v) : (u, v) => cap(u * 2 * PI, lerp(0.02, 1.34, v), 1.02 + 0.03 * smooth(0.8, 1, v));
      const sh = shell(f, i ? 20 : 32, i ? 4 : 9, 0.005, away);
      k.both(m, sh.outer, { tone: 1.02 - i * 0.05, shade: (p, u, v) => 0.82 + 0.25 * v }); k.both(m, sh.inner, { tone: 0.45 }); k.both(m, sh.rim, { tone: 1.2 });
      if (o.edge) k.both(o.edge, rope(line(i ? 18 : 30, t => f(t, 1)), 0.0038, i ? 26 : 44, 6), { tone: 1.25 });
      if (o.thread) for (const on of [new THREE.Matrix4(), new THREE.Matrix4().makeScale(-1, 1, 1)]) k.seam(o.thread, line(i ? 18 : 34, t => { const p = f(i ? lerp(0.04, 0.96, t) : t, 0.86); return p.addScaledVector(away(p).normalize(), 0.0012); }).map(p => p.applyMatrix4(on)), 0.0013);
      if (i) for (const u of [0.08, 0.92]) k.both(metal, ball(0.005, 8), { at: f(u, 0.5).toArray() });
    }
    // A stone or a stud in the middle of the cap.
    const p = cap(0.5, 0.55, 1.03), n = away(p).normalize(), on = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n)).setPosition(p);
    if (o.gem) { k.both(metal, new THREE.TorusGeometry(0.018, 0.0045, 8, 22), { on, tone: 1.2 }); k.both(o.gem, stone(8), { on, size: 0.0165 }); }
    else k.both(metal, ball(0.0095, 12), { on, size: [1, 1, 0.6] });
  }
  // Closes the top of a shirt or a coat from the shoulders to the neck.
  function yoke(k, m, lining, o) {
    k.sheet(m, shell((u, v) => { const a = u * 2 * PI + PI, p = torso(a, 1, 0.006), q = V(Math.sin(a) * 0.062, Y0 + TALL + 0.034 - 0.02 * Math.max(0, Math.cos(a)), Math.cos(a) * 0.052 - 0.004); p.lerp(q, v); p.y = lerp(Y0 + TALL * 0.985, q.y, Math.sin(v * PI / 2)); return p; }, 48, 6, 0.004, () => V(0, 1, 0)), { rings: o.rings }, lining);
  }
  function sleeves(k, m, lining, o) {
    const from = V(0.128, Y0 + TALL * 0.93, 0), way = V(Math.sin(o.out), -Math.cos(o.out), 0.1).normalize(), side = V(way.y, -way.x, 0).normalize().negate(), front = V(0, 0, 0).crossVectors(way, side).normalize();
    const f = (u, v) => {
      const a = u * 2 * PI + PI / 2, t = v * o.len, open = smooth(0, 0.16, v), wide = o.r * (0.55 + 0.45 * open) * (o.folds ? 1 - 0.12 * smooth(0.1, 0.55, v) + 0.16 * smooth(0.6, 1, v) : 1 + 0.1 * v), f = o.folds ? 0.0035 * Math.sin(v * 26 + 1.5 * Math.sin(a)) * smooth(0.1, 0.3, v) : 0.002 * Math.sin(a * 4) * v;
      return from.clone().addScaledVector(way, t).addScaledVector(side, Math.sin(a) * (wide + f) * 0.92).addScaledVector(front, Math.cos(a) * (wide + f)).add(V(-0.02 * (1 - open), 0.018 * open * (1 - v), (o.folds ? 0.035 : 0.01) * v * v));
    };
    const mid = (v) => { const c = V(0, 0, 0); for (let i = 0; i < 8; i++) c.add(f(i / 8, v)); return c.multiplyScalar(1 / 8); };
    const sh = shell(f, 28, 26, 0.004, (p) => p.clone().sub(from).addScaledVector(way, -p.clone().sub(from).dot(way)));
    k.both(m, sh.outer, { rings: o.rings }); k.both(lining, sh.inner, { tone: 0.5 }); k.both(m, sh.rim, {});
    if (o.cuff) {
      const c = mid(0.86), cuff = shell((u, v) => { const p = f(u, lerp(0.76, 0.985, v)); return p.add(p.clone().sub(mid(lerp(0.76, 0.985, v))).normalize().multiplyScalar(0.007 + 0.006 * (1 - v))); }, 28, 5, 0.005, (p) => p.clone().sub(c));
      k.both(o.cuff, cuff.outer, {}); k.both(o.cuff, cuff.inner, { tone: 0.6 }); k.both(o.cuff, cuff.rim, {});
      for (const v of [0.76, 0.985]) k.both(o.trim, rope(line(27, t => { const p = f(t * 27 / 28, v); return p.add(p.clone().sub(mid(v)).normalize().multiplyScalar(v < 0.8 ? 0.0135 : 0.008)); }).slice(0, 28), 0.0032, 60, 6, { closed: true, lean: way }));
      for (let i = 0; i < 3; i++) { const p = f(0.9, 0.8 + i * 0.065); p.add(p.clone().sub(mid(0.8 + i * 0.065)).normalize().multiplyScalar(0.013)); k.both(o.trim, ball(0.0062, 10), { at: p.toArray() }); }
    } else if (o.trim) k.both(o.trim, rope(line(27, t => f(t * 27 / 28, 1)), 0.0036, 60, 6, { closed: true, lean: way }));
  }
  function collar(k, m, lining, trim, o) {
    const f = (u, v) => { const a = lerp(o.gap, 2 * PI - o.gap, u), b = 1 - Math.abs(u - 0.5) * 2, r = 0.06 + o.flare * v; return V(Math.sin(a) * r * 1.12, Y0 + TALL + 0.012 + v * o.h * (0.72 + 0.28 * b), Math.cos(a) * r - 0.004); };
    k.sheet(m, shell(f, 36, 8, 0.005), { tone: 1.1 }, lining);
    k.add(trim, rope(line(36, t => f(t, 1)), 0.0036, 70, 6)); for (const u of [0, 1]) k.add(trim, rope(line(6, t => f(u, t)), 0.0036, 12, 6));
  }
  // A cape around the shoulders, open in front. u goes round, v up. gap0 at the hem, gap1 at the neck (angles).
  function cape(o) {
    const wide = through([[0, o.hem], [0.45, o.hem * 0.9], [0.74, 0.17], [0.87, 0.142], [0.95, 0.1], [1, 0.066]]), deep = through([[0, o.hem * 0.86], [0.45, o.hem * 0.7], [0.74, 0.114], [0.87, 0.098], [0.95, 0.078], [1, 0.056]]), whole = 0.5;
    return (u, v) => {
      const y = lerp(o.y0, o.y1, v), t = clamp(y / whole, 0, 1), a = lerp(lerp(o.gap0, o.gap1, v), 2 * PI - lerp(o.gap0, o.gap1, v), u), low = Math.pow(1 - t, 0.8) * smooth(0.95, 0.6, t);
      const w = Math.sin(a * o.folds + o.seed), f = o.deep * low * (w + 0.45 * Math.sin(a * o.folds * 1.63 + o.seed * 2.1)), g = (o.grow || 0) + f, s = Math.sin(a), c = Math.cos(a);
      return V(s * (wide(t) + g), y + 0.01 * low * w * (v < 0.3 ? 1 : 0.5) + 0.012, c * (deep(t) + g));
    };
  }
  // The bottom of a fold gets less light.
  const foldShade = (S, n) => (p, u, v) => { const r = Math.hypot(p.x, p.z), q = S(clamp(u - 0.5 / n, 0, 1), v), w = S(clamp(u + 0.5 / n, 0, 1), v); return clamp(1 + (r - (Math.hypot(q.x, q.z) + Math.hypot(w.x, w.z)) / 2) * 16, 0.4, 1.35); };
  function hood(k, m, lining, trim) {
    const f = (u, v) => {   // u from ear to ear over the head, v from the face to the back
      const a = lerp(-1, 1, u) * lerp(2.35, PI, smooth(0.3, 0.75, v)), R = through([[0, 0.088], [0.35, 0.101], [0.7, 0.084], [0.92, 0.04], [1, 0.0004]])(v), low = smooth(1.3, 2.35, Math.abs(a)), z = lerp(0.092, -0.118, v) + 0.016 * Math.cos(a) * (1 - v) + 0.0;
      return V(Math.sin(a) * R * (0.94 - 0.1 * low), 0.575 + Math.cos(a) * R * 1.12 + 0.012 * bump(a, 0.5) * (1 - v) - 0.028 * v * v - 0.01 * low, z - 0.012 * low);
    };
    k.sheet(m, shell(f, 40, 20, 0.0055, (p) => V(p.x, p.y - 0.575, p.z < -0.05 ? p.z : 0)), { tone: 1.08 }, lining);
    k.add(trim, rope(line(40, t => f(t, 0)), 0.0046, 80, 7));
    // Loose cloth around the neck.
    for (const [r, y, w] of [[0.082, 0.498, 0.021], [0.073, 0.518, 0.017]]) k.add(m, rope(line(20, t => { const a = lerp(0.35, 2 * PI - 0.35, t); return V(Math.sin(a) * r * 1.18, y - 0.024 * Math.cos(a) * (Math.cos(a) > 0 ? 1.1 : 0.2), Math.cos(a) * r + 0.004); }), t => w * (0.75 + 0.25 * Math.sin(t * PI)) * (1 + 0.1 * Math.sin(t * 40)), 60, 10), { tone: 1.05 });
  }

  // ---------------------------------------------------------------------------

  function build(id) {
    const key = id + (RDC.Mat.quality === 'low' ? '-low' : '');
    if (!kept.models.has(key)) { const k = new Kit(); MODELS[id](k); const parts = k.build(); let low = 1; for (const [g] of parts) { g.computeBoundingBox(); low = Math.min(low, g.boundingBox.min.y); } for (const [g] of parts) { g.translate(0, -low, 0); g.computeBoundingSphere(); } kept.models.set(key, { parts, tilt: k.tilt || 0, size: k.size || 1 }); }
    const { parts, tilt, size } = kept.models.get(key), g = new THREE.Group(), lean = new THREE.Group();
    for (const [geom, m] of parts) lean.add(new THREE.Mesh(geom, m));
    if (tilt) { lean.position.set(0.3 * Math.sin(tilt), 0.3 * (1 - Math.cos(tilt)), 0); lean.rotation.z = tilt; }   // around its middle
    lean.scale.setScalar(size); g.add(lean);
    return g;
  }

  // One small step of getting these models ready: makes one of them, or the shader of one surface. false = nothing left to do.
  const ready = new Set();
  function warm(ids, cr) {
    for (const id of ids) {
      const key = id + (RDC.Mat.quality === 'low' ? '-low' : '');
      if (!kept.models.has(key)) { build(id); return true; }
      for (const [geom, m] of kept.models.get(key).parts) {
        const sort = m.customProgramCacheKey() + m.flatShading + cr.quality;
        if (!ready.has(sort)) { ready.add(sort); cr.warm({ group: new THREE.Mesh(geom, m) }); return true; }
      }
    }
    return false;
  }

  RDC.GearModels = { build, warm };
})(typeof window !== 'undefined' ? window : globalThis);
