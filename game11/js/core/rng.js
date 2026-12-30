/* Rogue Dice Caves — seeded random numbers.
 * Every random choice in the game goes through Rng, so the same seed always
 * gives the same result. The state is one 32-bit number, easy to save.
 * New labyrinths and battles start from randomSeed(), which never repeats itself.
 * Classic script: everything hangs off the global RDC namespace. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});

  // 32-bit integer hash (murmur3 finalizer).
  function hash32(a) {
    a = a | 0;
    a = Math.imul(a ^ (a >>> 16), 0x85ebca6b);
    a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35);
    return (a ^ (a >>> 16)) >>> 0;
  }

  // Combine any number of integers (or strings) into one seed.
  function hashSeed() {
    let h = 0x9e3779b9;
    for (let i = 0; i < arguments.length; i++) {
      let v = arguments[i];
      if (typeof v === 'string') v = seedFromString(v);
      h = hash32(h ^ hash32(((v | 0) + Math.imul(i + 1, 0x632be5ab)) | 0));
    }
    return h >>> 0;
  }

  function seedFromString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  // A fresh seed for something that must be different every time ("Randomize").
  function randomSeed() { return 1 + Math.floor(Math.random() * 4294967294); }

  class Rng {
    constructor(seed) { this.state = (seed >>> 0) || 0x6d2b79f5; }

    // Independent stream for one subsystem, so adding a feature to one part
    // of the generator never shifts the random numbers of another part.
    static derive(seed, tag) { return new Rng(hashSeed(seed, tag)); }

    next() { // mulberry32
      let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
    int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
    chance(p) { return this.next() < p; }
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
    sign() { return this.next() < 0.5 ? -1 : 1; }
    // Weighted pick: weights is an array of numbers, returns an index.
    weighted(weights) {
      let sum = 0;
      for (const w of weights) sum += w;
      let r = this.next() * sum;
      for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r < 0) return i; }
      return weights.length - 1;
    }
  }

  RDC.hash32 = hash32;
  RDC.hashSeed = hashSeed;
  RDC.seedFromString = seedFromString;
  RDC.randomSeed = randomSeed;
  RDC.Rng = Rng;
})(typeof window !== 'undefined' ? window : globalThis);
