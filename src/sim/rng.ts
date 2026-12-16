/** Mulberry32 PRNG whose state lives on the host object so the simulation stays serialisable. */
export function nextRand(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0
  let t = s.rng
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function gauss(s: { rng: number }): number {
  const u = Math.max(nextRand(s), 1e-9)
  const v = nextRand(s)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/** Log-normal sample with the given median: gives the long tail of delays. */
export function logNormal(s: { rng: number }, median: number, sigma: number): number {
  return median * Math.exp(sigma * gauss(s))
}

export function pick<T>(s: { rng: number }, items: readonly T[]): T {
  return items[Math.floor(nextRand(s) * items.length)]
}

export function weighted<T>(
  s: { rng: number },
  items: readonly T[],
  weights: readonly number[],
): T {
  const total = weights.reduce((a, b) => a + b, 0)
  let r = nextRand(s) * total
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]
    if (r <= 0) return items[i]
  }
  return items[items.length - 1]
}
