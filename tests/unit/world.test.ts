import { describe, expect, it } from 'vitest';
import { idx, inBounds, isWalkable, coverAt, distance, tileAt } from '../../src/logic/grid';
import { generateMap } from '../../src/logic/mapgen';
import { makeRng } from '../../src/logic/rng';
import type { GameMap, Tile } from '../../src/logic/types';

const makeMap = (): GameMap => {
  const w = 6;
  const h = 6;
  const tiles: Tile[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      tiles.push({ ground: 'grass', height: 0, object: null, objHp: 0, cover: 0 });
    }
  }
  return { w, h, tiles, spawn: [{ x: 1, y: 1 }], alienSpawn: [{ x: 4, y: 4 }], pickups: [], missionName: 'тест' };
};

describe('rng', () => {
  it('детерминирован при одном seed', () => {
    const a = makeRng(42);
    const b = makeRng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });

  it('выдаёт значения в диапазоне', () => {
    const rng = makeRng(7);
    for (let i = 0; i < 500; i++) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      const ranged = rng.range(5, 9);
      expect(ranged).toBeGreaterThanOrEqual(5);
      expect(ranged).toBeLessThan(9);
      expect(rng.int(3)).toBeGreaterThanOrEqual(0);
      expect(rng.int(3)).toBeLessThan(3);
    }
  });

  it('chance(100) всегда true, chance(0) всегда false', () => {
    const rng = makeRng(1);
    for (let i = 0; i < 100; i++) {
      expect(rng.chance(100)).toBe(true);
      expect(rng.chance(0)).toBe(false);
    }
  });
});

describe('grid', () => {
  it('индексирует клетки построчно', () => {
    const map = makeMap();
    expect(idx(map, 0, 0)).toBe(0);
    expect(idx(map, 5, 0)).toBe(5);
    expect(idx(map, 1, 2)).toBe(13);
  });

  it('проверяет границы', () => {
    const map = makeMap();
    expect(inBounds(map, 0, 0)).toBe(true);
    expect(inBounds(map, 5, 5)).toBe(true);
    expect(inBounds(map, -1, 0)).toBe(false);
    expect(inBounds(map, 6, 0)).toBe(false);
  });

  it('блокирует непроходимые объекты', () => {
    const map = makeMap();
    expect(isWalkable(map, 2, 2)).toBe(true);
    map.tiles[idx(map, 2, 2)].object = 'tree';
    expect(isWalkable(map, 2, 2)).toBe(false);
    expect(tileAt(map, 2, 2)?.object).toBe('tree');
    expect(tileAt(map, 99, 99)).toBeNull();
  });

  it('считает дистанцию и укрытие', () => {
    expect(distance(0, 0, 3, 4)).toBe(5);
    const map = makeMap();
    map.tiles[idx(map, 2, 1)].object = 'crate';
    expect(coverAt(map, 1, 1)).toBeGreaterThan(0);
    expect(coverAt(map, 4, 4)).toBe(0);
  });
});

describe('mapgen', () => {
  it('генерирует большую карту 100×100 с точками высадки и артефактами', () => {
    const map = generateMap({ seed: 5 });
    expect(map.w).toBe(100);
    expect(map.h).toBe(100);
    expect(map.tiles).toHaveLength(10_000);
    expect(map.spawn.length).toBeGreaterThanOrEqual(4);
    expect(map.alienSpawn.length).toBeGreaterThanOrEqual(3);
    expect(map.pickups.length).toBeGreaterThanOrEqual(6);
    expect(map.missionName.length).toBeGreaterThan(3);
  });

  it('держит отряд и пришельцев в разумной близости на большой карте', () => {
    const map = generateMap({ seed: 9 });
    const squad = map.spawn[0];
    const nearest = Math.min(...map.alienSpawn.map((a) => Math.hypot(a.x - squad.x, a.y - squad.y)));
    expect(nearest).toBeGreaterThan(10);
    expect(nearest).toBeLessThan(45);
  });

  it('детерминирован по seed', () => {
    const a = generateMap({ seed: 11 });
    const b = generateMap({ seed: 11 });
    expect(a.tiles.map((t) => t.ground).join()).toBe(b.tiles.map((t) => t.ground).join());
    expect(a.tiles.map((t) => t.object).join()).toBe(b.tiles.map((t) => t.object).join());
  });

  it('точки высадки проходимы', () => {
    const map = generateMap({ seed: 3 });
    for (const point of map.spawn) {
      expect(isWalkable(map, point.x, point.y)).toBe(true);
    }
  });
});
