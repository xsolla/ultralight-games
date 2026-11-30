// ============================================================================
// util.js — small stateless helpers: maths, easing, a seeded generator, value noise, colour parsing and
// the canvas-drawn glow textures. Loads after constants.js; THREE is only touched when a function is called.
// ============================================================================

const Util = {
  TAU: Math.PI * 2,
  RAD: Math.PI / 180,

  clamp: (x, lo, hi) => Math.max(lo, Math.min(hi, x)),
  lerp: (a, b, k) => a + (b - a) * k,
  smoothstep(a, b, x) { const t = Util.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); },

  // Contrast for a 0..1 value: p = 1 leaves it alone, above 1 pushes it away from the middle toward 0 and 1
  gain: (v, p) => v < 0.5 ? 0.5 * Math.pow(2 * v, p) : 1 - 0.5 * Math.pow(2 * (1 - v), p),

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

  // Integer lattice hash -> [0, 1)
  hash2(ix, iy, seed) {
    let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  },

  // Smooth value noise in [0, 1): one and two dimensions
  noise1(x, seed) {
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    const a = Util.hash2(i, 0, seed), b = Util.hash2(i + 1, 0, seed);
    return a + (b - a) * u;
  },
  noise2(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = Util.hash2(ix, iy, seed), b = Util.hash2(ix + 1, iy, seed);
    const c = Util.hash2(ix, iy + 1, seed), d = Util.hash2(ix + 1, iy + 1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  },

  // '#rrggbb' -> [r, g, b] in 0..1, display space (no linearisation: the custom shaders output it as is)
  rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  },
  css: c => `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`,

  // 12345 -> "12,345"
  fmt: n => Math.round(n).toLocaleString('en-US'),

  // Canvas-drawn textures for the additive glows. kind: 'dot' (soft disc), 'ring' (soft hoop), 'shadow'.
  texture(kind, size = 128) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), h = size / 2;
    if (kind === 'ring') {
      const grad = g.createRadialGradient(h, h, 0, h, h, h);
      grad.addColorStop(0, 'rgba(255,255,255,0.10)');
      grad.addColorStop(0.58, 'rgba(255,255,255,0.03)');
      grad.addColorStop(0.76, 'rgba(255,255,255,0.55)');
      grad.addColorStop(0.80, 'rgba(255,255,255,1)');
      grad.addColorStop(0.84, 'rgba(255,255,255,0.55)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
    } else if (kind === 'shadow') {
      const grad = g.createRadialGradient(h, h, 0, h, h, h);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.45, 'rgba(0,0,0,0.6)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
    } else {
      const grad = g.createRadialGradient(h, h, 0, h, h, h);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.18, 'rgba(255,255,255,0.85)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.28)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
    }
    g.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  },

  // THREE.Color from a display-space triple or hex string
  color(v) { return typeof v === 'string' ? new THREE.Color(v) : new THREE.Color().setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace); },
};
