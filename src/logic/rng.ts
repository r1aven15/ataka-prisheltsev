/** Детерминированный генератор случайных чисел (mulberry32). */
export interface Rng {
  next: () => number;
  int: (max: number) => number;
  range: (min: number, max: number) => number;
  chance: (percent: number) => boolean;
  pick: <T>(items: T[]) => T;
}

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (max) => Math.floor(next() * max),
    range: (min, max) => min + next() * (max - min),
    chance: (percent) => next() * 100 < percent,
    pick: (items) => items[Math.floor(next() * items.length) % items.length]
  };
}
