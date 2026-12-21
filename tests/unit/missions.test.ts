import { describe, expect, it } from 'vitest';
import { checkOutcome, createBattle, tickObjective } from '../../src/logic/battle';
import { bossFor, campaignComplete, missionFor, objectiveComplete, refreshObjective } from '../../src/logic/missions';
import type { BattleState, GameMap, MissionType, Soldier } from '../../src/logic/types';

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

const openMap = (): GameMap => ({
  w: 24,
  h: 10,
  tiles: Array.from({ length: 24 * 10 }, () => ({ ground: 'grass' as const, height: 0, object: null, objHp: 0, cover: 0 })),
  spawn: [{ x: 2, y: 2 }, { x: 2, y: 3 }],
  alienSpawn: [{ x: 18, y: 2 }],
  missionName: 'Полигон',
  pickups: [
    { x: 5, y: 2, kind: 'alloy' },
    { x: 6, y: 2, kind: 'elerium' },
    { x: 7, y: 2, kind: 'stim' }
  ]
});

const battleOf = (missionType: MissionType, alienIds = ['grey']): BattleState =>
  createBattle({ seed: 7, soldiers: [soldier('s-1'), soldier('s-2')], alienIds, map: openMap(), missionType });

const soldierUnit = (state: BattleState) => state.units.find((u) => u.faction === 'xcom')!;

describe('цели операций', () => {
  it('тип миссии чередуется, каждая восьмая — командир', () => {
    const types = Array.from({ length: 7 }, (_, i) => missionFor(3, i));
    expect(new Set(types).size).toBe(7);
    expect(missionFor(3, 7)).toBe('boss');
    expect(missionFor(3, 15)).toBe('boss');
    expect(bossFor(7)).toBe('overseer');
    expect(bossFor(15)).toBe('queen');
  });

  it('зачистка: победа после уничтожения всех пришельцев', () => {
    const state = battleOf('eliminate');
    expect(checkOutcome(state)).toBe(false);
    state.units.find((u) => u.faction === 'alien')!.alive = false;
    expect(checkOutcome(state)).toBe(true);
    expect(state.outcome).toBe('win');
  });

  it('сбор: три артефакта, а не смерть пришельцев', () => {
    const state = battleOf('recover');
    state.units.find((u) => u.faction === 'alien')!.alive = false;
    checkOutcome(state);
    expect(state.outcome).toBe('ongoing');
    state.pickups.slice(0, 3).forEach((p) => (p.taken = true));
    expect(checkOutcome(state)).toBe(true);
    expect(state.outcome).toBe('win');
  });

  it('захват: достаточно оглушить одного', () => {
    const state = battleOf('capture');
    checkOutcome(state);
    expect(state.outcome).toBe('ongoing');
    state.units.find((u) => u.faction === 'alien')!.stunTurns = 3;
    expect(checkOutcome(state)).toBe(true);
    expect(state.objective?.progress).toBe(1);
  });

  it('оборона: победа после последнего хода', () => {
    const state = battleOf('defend');
    for (let i = 0; i < 5; i++) tickObjective(state);
    expect(state.outcome).toBe('ongoing');
    expect(state.objective?.turnsLeft).toBe(1);
    tickObjective(state);
    expect(state.outcome).toBe('win');
  });

  it('взлом и спасение: цель срабатывает у точки', () => {
    for (const type of ['hack', 'rescue'] as const) {
      const state = battleOf(type);
      const unit = soldierUnit(state);
      expect(state.objective?.point).toBeTruthy();
      checkOutcome(state);
      expect(state.outcome).toBe('ongoing');
      unit.x = state.objective!.point!.x;
      unit.y = state.objective!.point!.y;
      expect(checkOutcome(state)).toBe(true);
      expect(state.outcome).toBe('win');
    }
  });

  it('эскорт: сначала пилот, потом весь отряд в зоне высадки', () => {
    const state = battleOf('escort');
    const [a, b] = state.units.filter((u) => u.faction === 'xcom');
    a.x = state.objective!.point!.x;
    a.y = state.objective!.point!.y;
    b.x = 10;
    b.y = 6;
    refreshObjective(state);
    expect(state.objective?.progress).toBe(1);
    expect(objectiveComplete(state)).toBe(false);
    a.x = state.objective!.zone!.x;
    a.y = state.objective!.zone!.y;
    b.x = state.objective!.zone!.x + 1;
    b.y = state.objective!.zone!.y;
    expect(checkOutcome(state)).toBe(true);
    expect(state.outcome).toBe('win');
  });

  it('кампания закрывается только победой над королевой', () => {
    const queen = battleOf('boss', ['queen']);
    queen.units.find((u) => u.alienId === 'queen')!.alive = false;
    queen.outcome = 'win';
    expect(campaignComplete(queen)).toBe(true);

    const overseer = battleOf('boss', ['overseer']);
    overseer.units.find((u) => u.alienId === 'overseer')!.alive = false;
    overseer.outcome = 'win';
    expect(campaignComplete(overseer)).toBe(false);
  });

  it('командир: цель привязана к конкретному пришельцу', () => {
    const state = battleOf('boss', ['overseer']);
    const boss = state.units.find((u) => u.alienId === 'overseer')!;
    expect(state.objective?.targetId).toBe(boss.id);
    checkOutcome(state);
    expect(state.outcome).toBe('ongoing');
    boss.alive = false;
    expect(checkOutcome(state)).toBe(true);
    expect(state.outcome).toBe('win');
  });
});
