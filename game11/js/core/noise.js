/* Rogue Dice Caves — seeded 3D gradient noise (improved Perlin) and fbm. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});

  function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function grad(h, x, y, z) {
    h &= 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : (h === 12 || h === 14 ? x : z);
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }

  class Noise3 {
    constructor(seed) {
      const rng = new RDC.Rng(RDC.hashSeed(seed, 'noise'));
      const p = new Uint8Array(256);
      for (let i = 0; i < 256; i++) p[i] = i;
      for (let i = 255; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        const t = p[i]; p[i] = p[j]; p[j] = t;
      }
      this.perm = new Uint8Array(512);
      for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    }

    // Range is roughly -1..1.
    noise(x, y, z) {
      const P = this.perm;
      let X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      x -= X; y -= Y; z -= Z;
      X &= 255; Y &= 255; Z &= 255;
      const u = fade(x), v = fade(y), w = fade(z);
      const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z;
      const B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
      return lerp(
        lerp(lerp(grad(P[AA], x, y, z), grad(P[BA], x - 1, y, z), u),
             lerp(grad(P[AB], x, y - 1, z), grad(P[BB], x - 1, y - 1, z), u), v),
        lerp(lerp(grad(P[AA + 1], x, y, z - 1), grad(P[BA + 1], x - 1, y, z - 1), u),
             lerp(grad(P[AB + 1], x, y - 1, z - 1), grad(P[BB + 1], x - 1, y - 1, z - 1), u), v),
        w);
    }

    fbm(x, y, z, octaves, lacunarity, gain) {
      const oct = octaves || 4, lac = lacunarity || 2.03, g = gain || 0.5;
      let amp = 1, f = 1, sum = 0, norm = 0;
      for (let i = 0; i < oct; i++) {
        sum += amp * this.noise(x * f + i * 17.13, y * f + i * 5.71, z * f + i * 11.37);
        norm += amp; amp *= g; f *= lac;
      }
      return sum / norm;
    }

    // Sharp crests, range 0..1. Good for cracks and chunky rubble.
    ridged(x, y, z, octaves) {
      const oct = octaves || 3;
      let amp = 1, f = 1, sum = 0, norm = 0;
      for (let i = 0; i < oct; i++) {
        const n = 1 - Math.abs(this.noise(x * f + i * 3.1, y * f, z * f - i * 7.7));
        sum += amp * n * n; norm += amp; amp *= 0.5; f *= 2.1;
      }
      return sum / norm;
    }
  }

  RDC.Noise3 = Noise3;
})(typeof window !== 'undefined' ? window : globalThis);
