import { describe, expect, it } from 'vitest';
import { BIOMES, BIOME_ORDER, biomeForMission, visibilityPenalty } from '../../src/logic/biomes';
import { isWalkable } from '../../src/logic/grid';
import { generateMap, reachableFrom } from '../../src/logic/mapgen';
import { idx } from '../../src/logic/grid';
import type { Biome } from '../../src/logic/types';

describe('биомы', () => {
  it('у каждого биома есть название, погода и палитра', () => {
    for (const id of BIOME_ORDER) {
      const biome = BIOMES[id];
      expect(biome.name.length).toBeGreaterThan(2);
      expect(biome.note.length).toBeGreaterThan(3);
      expect(Object.keys(biome.tint).length).toBeGreaterThan(0);
      expect(biome.fogDensity).toBeGreaterThan(0);
    }
  });

  it('биом миссии детерминирован и перебирает все шесть', () => {
    const seen = new Set<Biome>();
    for (let i = 0; i < 6; i++) {
      const first = biomeForMission(7, i);
      expect(biomeForMission(7, i)).toBe(first);
      seen.add(first);
    }
    expect(seen.size).toBe(6);
  });

  it('погода режет обзор только там, где заявлена', () => {
    expect(visibilityPenalty('forest')).toBeGreaterThan(0);
    expect(visibilityPenalty('desert')).toBeGreaterThan(visibilityPenalty('forest'));
    expect(visibilityPenalty(undefined)).toBe(0);
  });
});

describe('генерация карт по биомам', () => {
  for (const biome of BIOME_ORDER) {
    it(`${biome}: карта 100×100, высадка и враги на месте`, () => {
      const map = generateMap({ seed: 42, biome });
      expect(map.w).toBe(100);
      expect(map.h).toBe(100);
      expect(map.biome).toBe(biome);
      expect(map.weather).toBe(BIOMES[biome].weather);
      expect(map.spawn.length).toBeGreaterThanOrEqual(4);
      expect(map.alienSpawn.length).toBeGreaterThanOrEqual(3);
      expect(map.pickups.length).toBeGreaterThanOrEqual(6);
      for (const point of map.spawn) expect(isWalkable(map, point.x, point.y)).toBe(true);
    });

    it(`${biome}: все враги достижимы от высадки`, () => {
      for (const seed of [1, 7, 13]) {
        const map = generateMap({ seed, biome });
        const reach = reachableFrom(map, map.spawn[0]);
        for (const alien of map.alienSpawn) {
          expect(reach.has(idx(map, alien.x, alien.y))).toBe(true);
        }
      }
    });
  }

  it('поверхности отличают биомы друг от друга', () => {
    const forest = generateMap({ seed: 5, biome: 'forest' });
    const desert = generateMap({ seed: 5, biome: 'desert' });
    const arctic = generateMap({ seed: 5, biome: 'arctic' });
    const ufo = generateMap({ seed: 5, biome: 'ufo' });
    expect(forest.tiles.some((t) => t.ground === 'grass')).toBe(true);
    expect(desert.tiles.some((t) => t.ground === 'sand')).toBe(true);
    expect(arctic.tiles.some((t) => t.ground === 'snow')).toBe(true);
    expect(ufo.tiles.some((t) => t.ground === 'metal')).toBe(true);
    expect(desert.tiles.some((t) => t.ground === 'grass')).toBe(false);
  });

  it('карта без указания биома остаётся лесной', () => {
    const map = generateMap({ seed: 9 });
    expect(map.biome).toBe('forest');
  });
});
