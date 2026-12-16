/**
 * Deterministic pseudo-random source.
 *
 * mulberry32: small, dependency-free, and good enough to vary a fuzz walk. What
 * matters here is repeatability, not cryptographic strength, so the same seed
 * must always yield the same sequence.
 */

export interface RandomSource {
  /** Next float in [0, 1). */
  next(): number;
  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  /** Pick one element, or undefined for an empty array. */
  pick<T>(values: readonly T[]): T | undefined;
  /** Seed this source was created from. */
  readonly seed: number;
}

function toUint32(value: number): number {
  const magnitude = Math.floor(Math.abs(value));
  return Number.isFinite(magnitude) ? magnitude >>> 0 : 0;
}

export function createRandom(seed: number): RandomSource {
  // Seed 0 would produce a degenerate first step, so fold in a constant.
  let state = (toUint32(seed) || 0x9e3779b9) >>> 0;

  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(min: number, max: number): number {
    if (max < min) {
      throw new RangeError(`int: max (${max}) must be >= min (${min})`);
    }
    return min + Math.floor(next() * (max - min + 1));
  }

  function pick<T>(values: readonly T[]): T | undefined {
    if (values.length === 0) return undefined;
    return values[int(0, values.length - 1)];
  }

  return { next, int, pick, seed };
}

/**
 * FNV-1a mix of a label with the run seed, so per-element choices stay
 * deterministic while differing from each other.
 */
export function deriveSeed(base: number, label: string): number {
  let hash = (0x811c9dc5 ^ toUint32(base)) >>> 0;
  for (let i = 0; i < label.length; i++) {
    hash ^= label.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
