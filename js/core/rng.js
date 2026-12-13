/**
 * Deterministic Seeded PRNG (Mulberry32) and Top-K Softmax sampling utilities.
 * Ensures every Battle Seed (e.g., CHU-7492) reproduces identical maps, rosters, and deployments.
 */

export function hashSeedString(seedStr) {
  let h = 2166136261 >>> 0;
  const str = String(seedStr || 'CHU-2026');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeedCode(prefix = 'CHU') {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${num}`;
}

export class SeededRNG {
  constructor(seedInput) {
    this.seedString = String(seedInput || createSeedCode());
    this.state = hashSeedString(this.seedString) || 0x9e3779b9;
  }

  /**
   * Mulberry32 core step returning a float in [0, 1).
   */
  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Float in [min, max).
   */
  range(min, max) {
    return min + this.next() * (max - min);
  }

  /**
   * Integer in [min, max] inclusive.
   */
  int(min, max) {
    return Math.floor(this.range(min, max + 1));
  }

  /**
   * Pick one item uniformly from an array.
   */
  pick(list) {
    if (!list || list.length === 0) return null;
    return list[Math.floor(this.next() * list.length)];
  }

  /**
   * Fisher-Yates shuffle returning a new array.
   */
  shuffle(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /**
   * Fork a deterministic child RNG for sub-systems (e.g., map vs roster vs placement).
   */
  fork(salt) {
    return new SeededRNG(`${this.seedString}:${salt}`);
  }
}

/**
 * Top-K Softmax sampling over scored candidates: [{ item, score }].
 * Higher temperature => more exploration; lower temperature => greedier selection.
 */
export function topKSoftmaxSample(candidates, rng, k = 5, temperature = 1.0) {
  if (!candidates || candidates.length === 0) return null;
  const sorted = candidates.slice().sort((a, b) => b.score - a.score);
  const top = sorted.slice(0, Math.max(1, Math.min(k, sorted.length)));

  const maxScore = top[0].score;
  const temp = Math.max(0.05, temperature);
  const weights = top.map((c) => Math.exp((c.score - maxScore) / temp));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let roll = rng.next() * totalWeight;
  for (let i = 0; i < top.length; i++) {
    roll -= weights[i];
    if (roll <= 0) {
      return top[i].item;
    }
  }
  return top[top.length - 1].item;
}
