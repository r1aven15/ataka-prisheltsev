/** Поиск пути A* и карта достижимых клеток с ценой в очках действия. */
import { distance, idx, isWalkable, NEIGHBORS, stepCost, tileAt } from './grid';
import type { GameMap } from './types';

export interface ReachNode {
  cost: number;
  prev: number | null;
}

export type ReachMap = Map<number, ReachNode>;

export interface PathPoint {
  x: number;
  y: number;
  cost: number;
}

/** Алгоритм Дейкстры: все клетки, куда можно дойти за maxTu очков. */
export function reachable(map: GameMap, from: { x: number; y: number }, maxTu: number, blocked?: Set<number>): ReachMap {
  const start = idx(map, from.x, from.y);
  const result: ReachMap = new Map([[start, { cost: 0, prev: null }]]);
  const queue: number[] = [start];

  while (queue.length) {
    queue.sort((a, b) => (result.get(a)!.cost - result.get(b)!.cost));
    const current = queue.shift()!;
    const node = result.get(current)!;
    const cx = current % map.w;
    const cy = Math.floor(current / map.w);
    const fromTile = tileAt(map, cx, cy);

    for (const [dx, dy, mult] of NEIGHBORS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!isWalkable(map, nx, ny)) continue;
      const nIdx = idx(map, nx, ny);
      if (blocked?.has(nIdx)) continue;
      // Диагональ запрещена, если обе смежные клетки заняты — иначе юниты «срезают» углы.
      if (dx !== 0 && dy !== 0) {
        if (!isWalkable(map, cx + dx, cy) || !isWalkable(map, cx, cy + dy)) continue;
      }
      const cost = node.cost + stepCost(fromTile, tileAt(map, nx, ny)) * mult;
      if (cost > maxTu) continue;
      const known = result.get(nIdx);
      if (!known || cost < known.cost) {
        result.set(nIdx, { cost, prev: current });
        queue.push(nIdx);
      }
    }
  }
  return result;
}

/** Восстанавливает путь по карте достижимости. */
export function pathTo(map: GameMap, reach: ReachMap, target: { x: number; y: number }): PathPoint[] {
  const targetIdx = idx(map, target.x, target.y);
  if (!reach.has(targetIdx)) return [];
  const points: PathPoint[] = [];
  let cursor: number | null = targetIdx;
  while (cursor !== null) {
    const node: ReachNode = reach.get(cursor)!;
    points.push({ x: cursor % map.w, y: Math.floor(cursor / map.w), cost: node.cost });
    cursor = node.prev;
  }
  return points.reverse();
}

/** Прямой A* без ограничения по TU — используется ИИ. */
export function findPath(map: GameMap, from: { x: number; y: number }, to: { x: number; y: number }, maxTu = 999): PathPoint[] {
  return pathTo(map, reachable(map, from, maxTu), to);
}

/** Эвристика для оценки «сколько ещё идти» (для ИИ). */
export const pathDistance = (a: { x: number; y: number }, b: { x: number; y: number }): number => distance(a.x, a.y, b.x, b.y);
