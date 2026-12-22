import { describe, expect, it } from 'vitest';
import { createBattle, damageCoverNear } from '../../src/logic/battle';
import { coverAt } from '../../src/logic/grid';
import type { BattleState, GameMap, Soldier, Tile } from '../../src/logic/types';

const soldier = (id: string): Soldier => ({
  id,
  name: `Боец ${id}`,
  rank: 'рядовой',
  rankId: 'private',
  stats: { hp: 40, tu: 70, energy: 100, aim: 70, reaction: 80, strength: 30 },
  missions: 0,
  kills: 0,
  weaponId: 'rifle',
  armorId: 'armor_kevlar',
  items: [],
  alive: true
});

const mapWithCrate = (): GameMap => {
  const w = 20;
  const h = 10;
  const tiles: Tile[] = Array.from({ length: w * h }, () => ({ ground: 'grass' as const, height: 0, object: null, objHp: 0, cover: 0 }));
  tiles[5 * w + 3] = { ground: 'grass', height: 0, object: 'crate', objHp: 28, cover: 10 };
  return {
    w,
    h,
    tiles,
    spawn: [{ x: 2, y: 5 }],
    alienSpawn: [{ x: 8, y: 5 }],
    missionName: 'Полигон',
    pickups: []
  };
};

const battle = (): BattleState =>
  createBattle({ seed: 3, soldiers: [soldier('s-1')], alienIds: ['grey'], map: mapWithCrate() });

describe('разрушаемые укрытия', () => {
  it('первое попадание крошит укрытие, второе — сносит', () => {
    const state = battle();
    const target = state.units.find((u) => u.faction === 'xcom')!;
    expect(coverAt(state.map, target.x, target.y)).toBeGreaterThan(0);

    expect(damageCoverNear(state, target, 14)).toBe('damaged');
    const crate = state.map.tiles[5 * state.map.w + 3];
    expect(crate.object).toBe('crate');
    expect(crate.objHp).toBe(14);

    expect(damageCoverNear(state, target, 14)).toBe('destroyed');
    expect(crate.object).toBeNull();
    expect(coverAt(state.map, target.x, target.y)).toBe(0);
  });

  it('без укрытия рядом ничего не происходит', () => {
    const state = battle();
    const target = state.units.find((u) => u.faction === 'xcom')!;
    target.x = 12;
    target.y = 2;
    expect(damageCoverNear(state, target)).toBeNull();
  });
});
