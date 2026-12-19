/** Помощники для работы с сеткой карты. */
import type { GameMap, Tile } from './types';

export const idx = (map: GameMap, x: number, y: number) => y * map.w + x;

export const inBounds = (map: GameMap, x: number, y: number) =>
  x >= 0 && y >= 0 && x < map.w && y < map.h;

export const tileAt = (map: GameMap, x: number, y: number): Tile | null =>
  inBounds(map, x, y) ? map.tiles[idx(map, x, y)] : null;

const BLOCKING: ReadonlySet<string> = new Set(['tree', 'rock', 'wall', 'ufo-wall', 'crate', 'barrel']);

export const isBlocking = (tile: Tile | null): boolean => !!tile?.object && BLOCKING.has(tile.object);

export const blocksSight = (tile: Tile | null): boolean => isBlocking(tile) || tile?.object === 'debris';

export const isWalkable = (map: GameMap, x: number, y: number): boolean => {
  const tile = tileAt(map, x, y);
  return !!tile && !isBlocking(tile);
};

/** Стоимость шага по очкам действия: 4 базово, +2 за подъём на уровень. */
export const stepCost = (from: Tile | null, to: Tile | null): number => {
  if (!from || !to) return 99;
  return 4 + Math.max(0, to.height - from.height) * 2;
};

export const distance = (ax: number, ay: number, bx: number, by: number): number =>
  Math.hypot(ax - bx, ay - by);

export const NEIGHBORS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2]
];

/** Укрытие: сколько блокирующих объектов вокруг клетки (0..40). */
export function coverAt(map: GameMap, x: number, y: number): number {
  let cover = 0;
  for (const [dx, dy] of NEIGHBORS) {
    if (isBlocking(tileAt(map, x + dx, y + dy))) cover += 10;
  }
  return Math.min(40, cover);
}
