import { describe, expect, it } from 'vitest';
import { alienTurnStep, beginAlienTurn, commanderAbility, createBattle, shotChance } from '../../src/logic/battle';
import type { BattleState, GameMap, Soldier, Tile } from '../../src/logic/types';

const soldier = (id: string): Soldier => ({
  id,
  name: `Боец ${id}`,
  rank: 'рядовой',
  rankId: 'private',
  stats: { hp: 40, tu: 70, energy: 100, aim: 40, reaction: 80, strength: 30 },
  missions: 0,
  kills: 0,
  weaponId: 'rifle',
  armorId: 'armor_kevlar',
  items: [],
  alive: true
});

const openMap = (): GameMap => {
  const w = 20;
  const h = 12;
  const tiles: Tile[] = Array.from({ length: w * h }, () => ({ ground: 'grass' as const, height: 0, object: null, objHp: 0, cover: 0 }));
  return { w, h, tiles, spawn: [{ x: 2, y: 5 }, { x: 3, y: 5 }], alienSpawn: [{ x: 10, y: 5 }], missionName: 'Полигон', pickups: [] };
};

const battle = (alienIds: string[]): BattleState =>
  createBattle({ seed: 17, soldiers: [soldier('s-1'), soldier('s-2')], alienIds, map: openMap() });

describe('способности командиров пришельцев', () => {
  it('надзиратель даёт приказ ближним: меткость и очки действия', () => {
    const state = battle(['grey', 'overseer']);
    const overseer = state.units.find((u) => u.alienId === 'overseer')!;
    const grey = state.units.find((u) => u.alienId === 'grey')!;
    overseer.x = 5;
    overseer.y = 5;
    grey.x = 6;
    grey.y = 5;
    grey.tu = 0;
    const target = state.units.find((u) => u.faction === 'xcom')!;
    target.x = 19;
    target.y = 5;
    grey.aim = 20;
    const chanceBefore = shotChance(state, grey.id, target.id, 'snap');

    expect(commanderAbility(state, overseer)).toBe(true);
    expect(grey.aimBonus).toBe(12);
    expect(grey.tu).toBe(10);
    expect(overseer.abilityCooldown).toBe(3);
    expect(chanceBefore).toBeLessThan(95);
    expect(shotChance(state, grey.id, target.id, 'snap')).toBeGreaterThan(chanceBefore);

    expect(commanderAbility(state, overseer)).toBe(false);
    expect(overseer.abilityCooldown).toBe(2);
  });

  it('королева бьёт психическим криком по морали отряда', () => {
    const state = battle(['queen']);
    const queen = state.units.find((u) => u.alienId === 'queen')!;
    queen.x = 5;
    queen.y = 5;
    const squad = state.units.filter((u) => u.faction === 'xcom');
    squad[0].x = 6;
    squad[0].y = 5;
    squad[1].x = 9;
    squad[1].y = 5;
    const before = squad.map((u) => u.morale);

    expect(commanderAbility(state, queen)).toBe(true);
    expect(squad[0].morale).toBe(before[0] - 18);
    expect(squad[1].morale).toBe(before[1] - 18);
    expect(queen.abilityCooldown).toBe(3);
  });

  it('в свой ход командиры применяют способности автоматически', () => {
    const state = battle(['grey', 'overseer', 'queen']);
    const squad = state.units.filter((u) => u.faction === 'xcom');
    squad[0].x = 8;
    squad[0].y = 5;
    squad[1].x = 9;
    squad[1].y = 5;
    for (const alien of state.units.filter((u) => u.faction === 'alien')) {
      alien.x = 10;
      alien.y = 5;
      alien.tu = alien.maxTu;
    }
    beginAlienTurn(state);
    let guard = 0;
    while (alienTurnStep(state) && guard++ < 10) {
      /* пришельцы ходят по одному */
    }
    const text = state.log.join(' ');
    expect(text).toMatch(/приказ по сети|психический крик/);
  });

  it('обычный пришелец способностей не имеет', () => {
    const state = battle(['grey']);
    const grey = state.units.find((u) => u.alienId === 'grey')!;
    expect(commanderAbility(state, grey)).toBe(false);
  });
});
