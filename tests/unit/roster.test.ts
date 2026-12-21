/** Сбор отряда перед вылетом, подготовка бойцов и лаборатория с пленными. */
import { describe, expect, it } from 'vitest';
import { CLASS_BY_ID } from '../../src/logic/classes';
import { createBattle } from '../../src/logic/battle';
import {
  CONTAINMENT_CAPACITY,
  INTERROGATION_COST,
  INTERROGATION_POINTS,
  combatStats,
  createGeo,
  interrogate,
  missionCaptives,
  normalizeSquad,
  readySoldiers,
  rosterBonus,
  applyBattleReport,
  squadCapacity,
  squadForMission
} from '../../src/logic/geoscape';
import type { BattleReport, GeoState } from '../../src/logic/types';

const geoWith = (patch: Partial<GeoState> = {}): GeoState => ({ ...createGeo(7, 'норма'), ...patch });

describe('отряд на вылет', () => {
  it('без выбора штаб берёт первых четырёх готовых', () => {
    const geo = geoWith();
    const squad = squadForMission(geo);
    expect(squad).toHaveLength(4);
    expect(squad.map((s) => s.id)).toEqual(readySoldiers(geo).slice(0, 4).map((s) => s.id));
  });

  it('выбор игрока важнее порядка в казарме', () => {
    const geo = geoWith();
    const [, , , , fifth, sixth] = geo.soldiers;
    const picked = squadForMission({ ...geo, squadIds: [sixth.id, fifth.id] });
    expect(picked.map((s) => s.id)).toEqual([sixth.id, fifth.id]);
  });

  it('раненые и погибшие выпадают из выбранного отряда', () => {
    const geo = geoWith();
    const [first, second] = geo.soldiers;
    const injured = { ...first, injury: 120 };
    const dead = { ...second, alive: false };
    const soldiers = geo.soldiers.map((s) => (s.id === first.id ? injured : s.id === second.id ? dead : s));
    const squad = squadForMission({ ...geo, soldiers, squadIds: [first.id, second.id] });
    expect(squad.map((s) => s.id)).not.toContain(first.id);
    expect(squad.map((s) => s.id)).not.toContain(second.id);
    expect(squad).toHaveLength(4);
  });

  it('«Расширенный десантный отсек» даёт пятое место', () => {
    const geo = geoWith();
    expect(squadCapacity(geo)).toBe(4);
    const upgraded = { ...geo, completedResearch: ['squad_bay'] };
    expect(squadCapacity(upgraded)).toBe(5);
    expect(squadForMission(upgraded)).toHaveLength(5);
  });

  it('«Десантный отсек Mk II» добавляет шестое место', () => {
    const geo = geoWith({ completedResearch: ['squad_bay', 'squad_bay_2'] });
    expect(squadCapacity(geo)).toBe(6);
    expect(squadForMission(geo)).toHaveLength(6);
    // Один «отсек Mk II» без первого яруса всё равно даёт место: темы складываются.
    expect(squadCapacity(geoWith({ completedResearch: ['squad_bay_2'] }))).toBe(5);
  });

  it('шестеро бойцов высаживаются на разные клетки', () => {
    const geo = geoWith({ completedResearch: ['squad_bay', 'squad_bay_2'] });
    const battle = createBattle({ seed: 11, soldiers: squadForMission(geo), alienIds: ['grey'] });
    const cells = new Set(battle.units.filter((u) => u.faction === 'xcom').map((u) => `${u.x}:${u.y}`));
    expect(cells.size).toBe(6);
  });

  it('список выбора обрезается по вместимости и чистится от чужих id', () => {
    const geo = geoWith();
    const ids = geo.soldiers.map((s) => s.id).concat(['нет-такого']);
    expect(normalizeSquad(geo, ids)).toHaveLength(4);
    expect(normalizeSquad(geo, ids)).not.toContain('нет-такого');
  });
});

describe('подготовка бойцов', () => {
  it('темы подготовки складываются в общий бонус', () => {
    expect(rosterBonus([])).toEqual({ hp: 0, tu: 0, aim: 0, reaction: 0 });
    expect(rosterBonus(['combat_training'])).toEqual({ hp: 0, tu: 10, aim: 0, reaction: 1 });
    expect(rosterBonus(['combat_training', 'composite_plating', 'neural_link'])).toEqual({
      hp: 12,
      tu: 10,
      aim: 6,
      reaction: 1
    });
  });

  it('боец в бою получает HP и TU от исследований', () => {
    const geo = geoWith({ completedResearch: ['combat_training', 'composite_plating', 'neural_link'] });
    const [soldier] = geo.soldiers;
    const battle = createBattle({
      seed: 3,
      soldiers: [soldier],
      alienIds: ['grey'],
      rosterBonus: rosterBonus(geo.completedResearch)
    });
    const unit = battle.units.find((u) => u.id === soldier.id)!;
    // Класс даёт пассивные бонусы поверх подготовки: суммируем оба источника.
    const cls = CLASS_BY_ID[soldier.classId ?? ''];
    expect(unit.maxHp).toBe(soldier.stats.hp + 12 + (cls?.bonus.hp ?? 0));
    expect(unit.maxTu).toBe(soldier.stats.tu + 10 + (cls?.bonus.tu ?? 0));
    expect(unit.hp).toBe(unit.maxHp);
    expect(unit.aim).toBe(Math.min(95, soldier.stats.aim + 6 + (cls?.bonus.aim ?? 0)));
    expect(combatStats(soldier, geo.completedResearch).hp).toBe(soldier.stats.hp + 12);
  });

  it('без исследований характеристики не меняются', () => {
    const geo = geoWith();
    const [soldier] = geo.soldiers;
    const battle = createBattle({ seed: 3, soldiers: [soldier], alienIds: ['grey'] });
    const unit = battle.units.find((u) => u.id === soldier.id)!;
    const cls = CLASS_BY_ID[soldier.classId ?? ''];
    expect(unit.maxHp).toBe(soldier.stats.hp + (cls?.bonus.hp ?? 0));
    expect(unit.maxTu).toBe(soldier.stats.tu + (cls?.bonus.tu ?? 0));
  });
});

describe('лаборатория и пленные', () => {
  it('победа приносит пленного, поражение — нет', () => {
    const geo = geoWith();
    const win = missionCaptives(geo, { outcome: 'win', missionName: 'шоссе', kills: 3, losses: 0, turns: 8, salvage: 100 });
    expect(Object.values(win).reduce((sum, n) => sum + n, 0)).toBe(1);
    const lose = missionCaptives(geo, { outcome: 'lose', missionName: 'шоссе', kills: 0, losses: 1, turns: 4, salvage: 0 });
    expect(lose).toEqual({});
  });

  it('«Содержание» не переполняется', () => {
    const geo = geoWith({ captives: { grey: CONTAINMENT_CAPACITY } });
    const report = { outcome: 'win' as const, missionName: 'шоссе', kills: 4, losses: 0, turns: 8, salvage: 100 };
    expect(missionCaptives(geo, report)).toEqual({});
  });

  it('допрос Серого открывает пси-лабораторию и списывает пленного', () => {
    const geo = geoWith({ captives: { grey: 1 }, money: 500 });
    const result = interrogate(geo, 'grey');
    expect(result.ok).toBe(true);
    expect(result.unlocked).toBe('psi_lab');
    expect(result.geo.completedResearch).toContain('psi_lab');
    expect(result.geo.captives?.grey).toBeUndefined();
    expect(result.geo.money).toBe(500 - INTERROGATION_COST);
  });

  it('повторный допрос даёт очки в текущее исследование', () => {
    const geo = geoWith({
      captives: { grey: 2 },
      money: 500,
      completedResearch: ['psi_lab'],
      research: { id: 'laser_theory', progress: 10 }
    });
    const result = interrogate(geo, 'grey');
    expect(result.ok).toBe(true);
    expect(result.points).toBe(INTERROGATION_POINTS);
    expect(result.geo.research?.progress).toBe(10 + INTERROGATION_POINTS);
    expect(result.geo.captives?.grey).toBe(1);
  });

  it('без пленного или денег допрос не идёт', () => {
    const empty = interrogate(geoWith(), 'grey');
    expect(empty.ok).toBe(false);
    expect(empty.reason).toContain('Пленных');

    const broke = interrogate(geoWith({ captives: { grey: 1 }, money: 10 }), 'grey');
    expect(broke.ok).toBe(false);
    expect(broke.reason).toContain('не хватает денег');
  });

  it('после победы пленный появляется в «Содержании» и в журнале', () => {
    const geo = geoWith();
    const report: BattleReport = { outcome: 'win', missionName: 'шоссе', kills: 4, losses: 0, turns: 8, salvage: 120 };
    const after = applyBattleReport(geo, report, {});
    const held = Object.values(after.captives ?? {}).reduce((sum, n) => sum + n, 0);
    expect(held).toBe(1);
    // Отчёт несёт пленного на экран результатов.
    expect(Object.values(report.captured ?? {}).reduce<number>((sum, n) => sum + n, 0)).toBe(1);
    expect(after.log.some((line) => line.includes('Содержание'))).toBe(true);
  });
});
