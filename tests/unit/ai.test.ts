import { describe, expect, it } from 'vitest';
import { bestApproachPath, bestRetreatPath, bestTargetFor, createBattle } from '../../src/logic/battle';
import { coverAt, distance } from '../../src/logic/grid';
import type { BattleState, BattleUnit, GameMap, Soldier, Tile } from '../../src/logic/types';

const soldier = (id: string, hp = 40): Soldier => ({
  id,
  name: `Боец ${id}`,
  rank: 'рядовой',
  rankId: 'private',
  stats: { hp, tu: 70, energy: 100, aim: 70, reaction: 80, strength: 30 },
  missions: 0,
  kills: 0,
  weaponId: 'rifle',
  armorId: 'armor_kevlar',
  items: [],
  alive: true
});

const coverMap = (): GameMap => {
  const w = 20;
  const h = 12;
  const tiles: Tile[] = Array.from({ length: w * h }, () => ({ ground: 'grass' as const, height: 0, object: null, objHp: 0, cover: 0 }));
  tiles[3 * w + 7].object = 'crate';
  tiles[1 * w + 5].object = 'crate';
  tiles[6 * w + 3].object = 'crate';
  return {
    w,
    h,
    tiles,
    spawn: [{ x: 2, y: 5 }, { x: 3, y: 5 }],
    alienSpawn: [{ x: 8, y: 5 }],
    missionName: 'Полигон',
    pickups: []
  };
};

const battle = (): BattleState => createBattle({ seed: 11, soldiers: [soldier('s-1'), soldier('s-2')], alienIds: ['grey'], map: coverMap() });
const alienOf = (state: BattleState): BattleUnit => state.units.find((u) => u.faction === 'alien')!;
const soldiersOf = (state: BattleState): BattleUnit[] => state.units.filter((u) => u.faction === 'xcom');

describe('ИИ пришельцев', () => {
  it('на подходе выбирает клетку в укрытии, а не просто ближайшую', () => {
    const state = battle();
    const alien = alienOf(state);
    alien.x = 2;
    alien.y = 2;
    alien.tu = 100;
    const path = bestApproachPath(state, alien, { x: 10, y: 2 });
    expect(path).not.toBeNull();
    const last = path![path!.length - 1];
    expect(coverAt(state.map, last.x, last.y)).toBeGreaterThan(0);
    expect(distance(last.x, last.y, 10, 2)).toBeLessThan(distance(2, 2, 10, 2));
  });

  it('раненый отходит от угрозы, а не стоит на месте', () => {
    const state = battle();
    const alien = alienOf(state);
    const [threat] = soldiersOf(state);
    alien.x = 5;
    alien.y = 5;
    alien.tu = 100;
    threat.x = 5;
    threat.y = 9;
    const before = distance(alien.x, alien.y, threat.x, threat.y);
    const path = bestRetreatPath(state, alien, threat);
    expect(path).not.toBeNull();
    const last = path![path!.length - 1];
    expect(last.y).toBeLessThan(5);
    expect(distance(last.x, last.y, threat.x, threat.y)).toBeGreaterThan(before);
  });

  it('целится в открытого бойца, а не в того, кто за укрытием', () => {
    const state = battle();
    const alien = alienOf(state);
    const [open, covered] = soldiersOf(state);
    alien.x = 5;
    alien.y = 5;
    open.x = 7;
    open.y = 5;
    covered.x = 3;
    covered.y = 5;
    expect(bestTargetFor(state, alien)?.id).toBe(open.id);

    covered.hp = 10;
    expect(bestTargetFor(state, alien)?.id).toBe(covered.id);
  });
});
