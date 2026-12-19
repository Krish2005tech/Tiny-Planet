// Deterministic randomness. Generation code must use ONLY these helpers
// (never Math.random) so the same seed gives the same planet on every device.

/**
 * cyrb128: fast 128-bit string hash (public domain, bryc).
 * Returns four 32-bit unsigned ints.
 */
export function cyrb128(str) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** Hash any seed (string or number) to a 32-bit unsigned int. */
export function hashSeed(seed) {
  return cyrb128(String(seed))[0];
}

/** mulberry32: tiny, fast, good-enough 32-bit PRNG. Returns floats in [0, 1). */
export function mulberry32(a) {
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Create a seeded RNG with helpers.
 * `label` derives an independent stream from the same seed, so e.g. adding
 * more random calls to the cloud system never shifts the plate layout.
 */
export function createRng(seed, label = '') {
  const next = mulberry32(hashSeed(`${seed}::${label}`));
  const rng = {
    next,
    /** Float in [min, max). */
    range: (min, max) => min + (max - min) * next(),
    /** Integer in [min, max] inclusive. */
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    /** Standard normal via Box–Muller. */
    normal() {
      const u = 1 - next();
      const v = next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    /** Uniform random unit vector written into `out` ([x, y, z]). */
    unitVector(out = [0, 0, 0]) {
      const z = 2 * next() - 1;
      const t = 2 * Math.PI * next();
      const r = Math.sqrt(1 - z * z);
      out[0] = r * Math.cos(t);
      out[1] = r * Math.sin(t);
      out[2] = z;
      return out;
    },
  };
  return rng;
}

/** A fresh, human-friendly random seed (non-deterministic by design: UI dice only). */
export function randomSeedString() {
  return Math.floor(Math.random() * 0xffffffff).toString(36);
}
