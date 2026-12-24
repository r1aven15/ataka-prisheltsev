/** Контраст подсветки хода: на снегу и светлом полу нужен тёмный контур. */
import type { Biome } from './types';

export interface ReachStyle {
  fill: number;
  fillOpacity: number;
  border: number;
  borderOpacity: number;
}

export function reachStyle(biome?: Biome): ReachStyle {
  if (biome === 'arctic') {
    return { fill: 0x1a5fb4, fillOpacity: 0.38, border: 0x0a2f5c, borderOpacity: 0.8 };
  }
  return { fill: 0x5cf0d2, fillOpacity: 0.14, border: 0x5cf0d2, borderOpacity: 0.4 };
}
