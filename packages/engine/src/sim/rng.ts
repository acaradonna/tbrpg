export type RngState = {
  /**
   * Original seed used to create this RNG.
   * Not required for replay (state is sufficient), but useful for debugging/logging.
   */
  seed: number;
  /** Internal 32-bit state */
  state: number;
};

function fnv1a32(str: string): number {
  let h = 0x811c9dc5; // 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193); // 16777619
  }
  return h >>> 0;
}

function normalizeSeed(seed: number | string): number {
  if (typeof seed === "number") return seed >>> 0;
  return fnv1a32(seed);
}

/**
 * Mulberry32 step function.
 * Returns [uint32Output, nextState].
 */
export function mulberry32Next(state: number): [number, number] {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const out = (t ^ (t >>> 14)) >>> 0;
  return [out, nextState];
}

export function createRngState(seed: number | string): RngState {
  const n = normalizeSeed(seed);
  // Use the seed as initial state so the first call is fully determined by seed.
  return { seed: n, state: n };
}

export function rngNextUint32(rng: RngState): [number, RngState] {
  const [out, nextState] = mulberry32Next(rng.state);
  return [out, { ...rng, state: nextState }];
}

export function rngNextFloat01(rng: RngState): [number, RngState] {
  const [u, next] = rngNextUint32(rng);
  return [u / 0x100000000, next]; // 2^32
}

export function rngNextIntInclusive(rng: RngState, min: number, max: number): [number, RngState] {
  if (!Number.isInteger(min) || !Number.isInteger(max)) {
    throw new Error(`rngNextIntInclusive expects integer bounds; got min=${min}, max=${max}`);
  }
  if (max < min) throw new Error(`rngNextIntInclusive expects max>=min; got min=${min}, max=${max}`);

  const range = max - min + 1;
  const [f, next] = rngNextFloat01(rng);
  const n = min + Math.floor(f * range);
  return [n, next];
}


