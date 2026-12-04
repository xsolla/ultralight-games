// ============================================================================
// util.js — small stateless helpers: maths, easing, a seeded generator, value noise, colours and the
// canvas-drawn glow texture. Loads after constants.js; THREE is only touched when a function is called.
// ============================================================================

const Util = {
  TAU: Math.PI * 2,
  RAD: Math.PI / 180,

  clamp: (x, lo, hi) => Math.max(lo, Math.min(hi, x)),
  lerp: (a, b, k) => a + (b - a) * k,
  // Works for a > b too: then it falls from 1 to 0 as x grows
  smoothstep(a, b, x) { const t = Util.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); },

  // Frame-rate independent approach of cur to target at `rate` per second
  damp: (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt)),

  linear: k => k,
  easeIn: k => k * k,
  easeOut: k => 1 - Math.pow(1 - k, 3),
  easeInOut: k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2,

  // Deterministic generator (mulberry32): the same seed gives the same sequence
  rng(seed) {
    return () => {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  },

  // Shuffles the list in place with the given generator and returns it
  shuffle(list, rnd) {
    for (let i = list.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [list[i], list[j]] = [list[j], list[i]]; }
    return list;
  },

  // Integer lattice hash -> [0, 1)
  hash3(ix, iy, iz, seed) {
    let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(iz | 0, 0x1b873593) ^ Math.imul(seed | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  },
  hash2: (ix, iy, seed) => Util.hash3(ix, iy, 0, seed),

  // Smooth value noise in [0, 1): one, two and three dimensions
  noise1(x, seed) {
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    const a = Util.hash3(i, 0, 0, seed), b = Util.hash3(i + 1, 0, 0, seed);
    return a + (b - a) * u;
  },
  noise2(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = Util.hash3(ix, iy, 0, seed), b = Util.hash3(ix + 1, iy, 0, seed);
    const c = Util.hash3(ix, iy + 1, 0, seed), d = Util.hash3(ix + 1, iy + 1, 0, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  },
  noise3(x, y, z, seed) {
    const iz = Math.floor(z), fz = z - iz, w = fz * fz * (3 - 2 * fz);
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const layer = k => {
      const a = Util.hash3(ix, iy, k, seed), b = Util.hash3(ix + 1, iy, k, seed);
      const c = Util.hash3(ix, iy + 1, k, seed), d = Util.hash3(ix + 1, iy + 1, k, seed);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const lo = layer(iz), hi = layer(iz + 1);
    return lo + (hi - lo) * w;
  },
  // Three octaves of it, -1..1
  fbm3(x, y, z, seed) {
    return (Util.noise3(x, y, z, seed) - 0.5) * 1.14 + (Util.noise3(x * 2.1, y * 2.1, z * 2.1, seed + 17) - 0.5) * 0.57
      + (Util.noise3(x * 4.3, y * 4.3, z * 4.3, seed + 43) - 0.5) * 0.29;
  },

  // '#rrggbb' -> [r, g, b] in 0..1, display space (no linearisation: the custom shaders output it as is)
  rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  },
  // Hue, saturation, lightness (each 0..1) -> the same kind of triple
  hsl(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const f = n => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return [f(0), f(8), f(4)];
  },

  // Such a triple as a css colour
  css: c => `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`,

  // 12345 -> "12,345"
  fmt: n => Math.round(n).toLocaleString('en-US'),

  // Canvas-drawn soft disc for the additive glows
  texture(size = 128) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), h = size / 2;
    const grad = g.createRadialGradient(h, h, 0, h, h, h);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.14, 'rgba(255,255,255,0.7)');
    grad.addColorStop(0.42, 'rgba(255,255,255,0.2)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  },

  // THREE.Color from a display-space triple or hex string
  color(v) { return typeof v === 'string' ? new THREE.Color(v) : new THREE.Color().setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace); },
};
