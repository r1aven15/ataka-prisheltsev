/** Линия обзора и туман войны. */
import { blocksSight, idx, inBounds, tileAt } from './grid';
import type { BattleState, GameMap } from './types';

/** Проверка прямой видимости по алгоритму Брезенхэма. */
export function hasLineOfSight(map: GameMap, from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  let x0 = from.x;
  let y0 = from.y;
  const x1 = to.x;
  const y1 = to.y;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  for (let guard = 0; guard < 256; guard++) {
    if (x0 === x1 && y0 === y1) return true;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
    if (x0 === x1 && y0 === y1) return true;
    if (!inBounds(map, x0, y0)) return false;
    if (blocksSight(tileAt(map, x0, y0))) return false;
  }
  return false;
}

export const SIGHT_RANGE = 13;

/** Пересчитывает видимость и накопленную разведку для отряда игрока. */
export function computeVisibility(state: BattleState): void {
  const { map, units } = state;
  state.visible = new Array(map.w * map.h).fill(false);

  for (const unit of units) {
    if (!unit.alive || unit.faction !== 'xcom') continue;
    const range = SIGHT_RANGE + (unit.stance === 'crouch' ? 0 : 1);
    for (let y = Math.max(0, unit.y - range); y <= Math.min(map.h - 1, unit.y + range); y++) {
      for (let x = Math.max(0, unit.x - range); x <= Math.min(map.w - 1, unit.x + range); x++) {
        if (Math.hypot(x - unit.x, y - unit.y) > range) continue;
        if (!hasLineOfSight(map, unit, { x, y })) continue;
        const i = idx(map, x, y);
        state.visible[i] = true;
        state.explored[i] = true;
      }
    }
  }

  for (const alien of units) {
    if (!alien.alive || alien.faction !== 'alien') continue;
    if (state.visible[idx(map, alien.x, alien.y)]) {
      alien.lastKnown = { x: alien.x, y: alien.y };
    }
  }
}

/** Видит ли юнит другого юнита. */
export function canSee(state: BattleState, viewerId: string, targetId: string): boolean {
  const viewer = state.units.find((u) => u.id === viewerId);
  const target = state.units.find((u) => u.id === targetId);
  if (!viewer || !target || !target.alive) return false;
  const range = SIGHT_RANGE + (viewer.stance === 'crouch' ? 0 : 1);
  if (Math.hypot(viewer.x - target.x, viewer.y - target.y) > range) return false;
  return hasLineOfSight(state.map, viewer, target);
}
