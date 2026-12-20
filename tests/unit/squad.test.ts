/** Реанимация, госпиталь, звания, наблюдение и ракетница. */
import { describe, expect, it } from 'vitest';
import {
  BLEED_OUT_TURNS,
  REVIVE_TU,
  ROCKET_TU,
  applyLethal,
  canRevive,
  checkOutcome,
  createBattle,
  downedSquad,
  endTurn,
  finishAlienTurn,
  fireRocket,
  moveUnit,
  overwatchCost,
  pathFor,
  reviveUnit,
  setOverwatch,
  shoot
} from '../../src/logic/battle';
import { advanceTime, applyBattleReport, createGeo, squadForMission } from '../../src/logic/geoscape';
import { applyPromotion, rankForXp, soldierXp, xpToNext } from '../../src/logic/ranks';
import { registry } from '../../src/logic/registry';
import type { BattleState, GameMap, GeoState, Soldier } from '../../src/logic/types';

const soldier = (id: string, patch: Partial<Soldier> = {}): Soldier => ({
  id,
  name: `Боец ${id}`,
  rank: 'рядовой',
  rankId: 'private',
  stats: { hp: 40, tu: 70, energy: 100, aim: 70, reaction: 80, strength: 30 },
  missions: 0,
  kills: 0,
  weaponId: 'rifle',
  armorId: 'armor_kevlar',
  items: [
    { itemId: 'magazine', count: 2 },
    { itemId: 'medkit', count: 1 }
  ],
  alive: true,
  ...patch
});

const openMap = (w = 32, h = 12): GameMap => ({
  w,
  h,
  tiles: Array.from({ length: w * h }, () => ({ ground: 'grass' as const, height: 0, object: null, objHp: 0, cover: 0 })),
  spawn: [{ x: 2, y: 5 }, { x: 2, y: 6 }],
  alienSpawn: [{ x: 20, y: 5 }],
  missionName: 'Полигон',
  pickups: []
});

const battleOf = (soldiers: Soldier[], alienIds = ['grey'], seed = 5): BattleState =>
  createBattle({ seed, soldiers, alienIds, map: openMap() });

const down = (state: BattleState, unitId: string) => {
  const unit = state.units.find((u) => u.id === unitId)!;
  applyLethal(state, unit, 'тест');
  return unit;
};

describe('реанимация раненых', () => {
  it('смертельный урон валит бойца, а не убивает сразу', () => {
    const state = battleOf([soldier('s-1'), soldier('s-2')]);
    const unit = down(state, 's-1');
    expect(unit.alive).toBe(false);
    expect(unit.downed).toBe(true);
    expect(unit.bleedOut).toBe(BLEED_OUT_TURNS);
    expect(downedSquad(state)).toHaveLength(1);
    expect(state.outcome).toBe('ongoing');
  });

  it('реанимация аптечкой возвращает бойца в строй', () => {
    const state = battleOf([soldier('s-1'), soldier('s-2')]);
    const target = down(state, 's-1');
    const medic = state.units.find((u) => u.id === 's-2')!;
    medic.x = target.x + 1;
    medic.y = target.y;
    expect(canRevive(state, medic.id, target.id)).toBe(true);
    const result = reviveUnit(state, medic.id, target.id);
    expect(result.ok).toBe(true);
    expect(target.alive).toBe(true);
    expect(target.downed).toBe(false);
    expect(target.hp).toBeGreaterThan(0);
    expect(target.tu).toBe(0);
    expect(medic.medkits).toBe(0);
    expect(medic.tu).toBe(medic.maxTu - REVIVE_TU);
  });

  it('издалека и без аптечки не реанимировать', () => {
    const state = battleOf([soldier('s-1'), soldier('s-2', { items: [] })]);
    const target = down(state, 's-1');
    const medic = state.units.find((u) => u.id === 's-2')!;
    medic.x = target.x + 4;
    expect(reviveUnit(state, medic.id, target.id).ok).toBe(false);
    medic.x = target.x + 1;
    expect(reviveUnit(state, medic.id, target.id).ok).toBe(false);
    expect(target.downed).toBe(true);
  });

  it('без реанимации боец умирает через пять ходов', () => {
    const state = battleOf([soldier('s-1'), soldier('s-2')]);
    const unit = down(state, 's-1');
    for (let i = 0; i < BLEED_OUT_TURNS - 1; i++) {
      finishAlienTurn(state);
      expect(unit.downed).toBe(true);
    }
    finishAlienTurn(state);
    expect(unit.downed).toBe(false);
    expect(unit.alive).toBe(false);
    expect(state.log.some((line) => line.includes('реанимацию не успели'))).toBe(true);
  });

  it('победа выносит раненых: они живы, но в госпиталь', () => {
    const state = battleOf([soldier('s-1'), soldier('s-2')]);
    const unit = down(state, 's-1');
    for (const alien of state.units.filter((u) => u.faction === 'alien')) applyLethal(state, alien, 'тест');
    expect(checkOutcome(state)).toBe(true);
    expect(state.outcome).toBe('win');
    expect(unit.alive).toBe(true);
    expect(unit.medevaced).toBe(true);
    expect(unit.hp).toBe(Math.max(1, Math.round(unit.maxHp * 0.25)));
  });
});

describe('госпиталь', () => {
  const baseGeo = (): GeoState => {
    const geo = createGeo(3);
    return { ...geo, soldiers: [soldier('s-1'), soldier('s-2')] };
  };

  it('раненый уходит в госпиталь и не летает на задания', () => {
    const geo = baseGeo();
    const next = applyBattleReport(geo, { outcome: 'win', missionName: 'Полигон', kills: 2, losses: 0, turns: 4, salvage: 100, wounded: ['s-1'] }, {});
    expect(next.soldiers[0].injury).toBeGreaterThan(0);
    expect(squadForMission(next).map((s) => s.id)).toEqual(['s-2']);
  });

  it('через двое суток боец снова в строю', () => {
    const geo = baseGeo();
    const wounded = applyBattleReport(geo, { outcome: 'win', missionName: 'Полигон', kills: 1, losses: 0, turns: 3, salvage: 0, wounded: ['s-1'] }, {});
    const healed = advanceTime(wounded, 2880, 1);
    expect(healed.soldiers[0].injury).toBe(0);
    expect(squadForMission(healed).map((s) => s.id)).toContain('s-1');
  });
});

describe('звания', () => {
  it('опыт растёт от миссий и убийств, звание — по порогу', () => {
    expect(soldierXp({ missions: 2, kills: 1 })).toBe(7);
    expect(rankForXp(0).name).toBe('рядовой');
    expect(rankForXp(7).name).toBe('ефрейтор');
    expect(rankForXp(200).name).toBe('полковник');
  });

  it('повышение добавляет HP, TU, меткость и гранаты', () => {
    const before = soldier('s-1', { kills: 3 });
    const after = applyPromotion(before);
    expect(after.rank).toBe('ефрейтор');
    expect(after.stats.hp).toBe(before.stats.hp + 2);
    expect(after.stats.tu).toBe(before.stats.tu + 2);
    expect(after.stats.aim).toBe(before.stats.aim + 2);
    const grenades = after.items.find((it) => it.itemId === 'grenade')?.count ?? 0;
    expect(grenades).toBe(1);
  });

  it('повторное повышение не дублирует бонусы', () => {
    const once = applyPromotion(soldier('s-1', { kills: 3 }));
    const twice = applyPromotion(once);
    expect(twice.stats.hp).toBe(once.stats.hp);
    expect(twice.items.find((it) => it.itemId === 'grenade')?.count).toBe(1);
  });

  it('сержант получает больше гранат и аптечку', () => {
    const sergeant = applyPromotion(soldier('s-1', { kills: 5, missions: 1 }));
    expect(sergeant.rank).toBe('сержант');
    expect(sergeant.items.find((it) => it.itemId === 'grenade')?.count).toBe(2);
    expect(sergeant.items.find((it) => it.itemId === 'medkit')?.count).toBe(2);
    expect(xpToNext(sergeant)?.next.name).toBe('лейтенант');
  });
});

describe('очки действия и наблюдение', () => {
  it('наблюдение стоит меньше половины хода и доступно после движения', () => {
    const state = battleOf([soldier('s-1')]);
    const unit = state.units[0];
    const cost = overwatchCost(unit);
    expect(cost).toBeLessThanOrEqual(Math.round(unit.maxTu / 2));
    const path = pathFor(state, unit.id, { x: unit.x + 5, y: unit.y });
    expect(path.length).toBeGreaterThan(1);
    moveUnit(state, unit.id, path);
    expect(unit.tu).toBeGreaterThanOrEqual(cost);
    expect(setOverwatch(state, unit.id)).toBe(true);
    expect(unit.overwatch).toBe(true);
  });

  it('после движения хватает TU на выстрел из винтовки', () => {
    const state = battleOf([soldier('s-1')]);
    const unit = state.units[0];
    const path = pathFor(state, unit.id, { x: unit.x + 8, y: unit.y });
    moveUnit(state, unit.id, path);
    const alien = state.units.find((u) => u.faction === 'alien')!;
    alien.x = unit.x + 3;
    alien.y = unit.y;
    const weapon = registry.weapon(unit.weaponId);
    expect(unit.tu).toBeGreaterThanOrEqual(weapon.tuSnap);
  });

  it('пришелец без наблюдения не стреляет по идущему бойцу', () => {
    const state = battleOf([soldier('s-1')]);
    const alien = state.units.find((u) => u.faction === 'alien')!;
    const unit = state.units[0];
    alien.x = unit.x + 4;
    alien.y = unit.y;
    alien.overwatch = false;
    alien.tu = alien.maxTu;
    const hp = unit.hp;
    for (let i = 0; i < 12; i++) {
      unit.hp = hp;
      const path = pathFor(state, unit.id, { x: unit.x + 1, y: unit.y });
      if (path.length > 1) moveUnit(state, unit.id, path);
    }
    expect(unit.hp).toBe(hp);
  });

  it('в наблюдении пришелец отвечает огнём', () => {
    let reacted = false;
    for (let attempt = 0; attempt < 20 && !reacted; attempt++) {
      const state = battleOf([soldier('s-1')], ['grey'], attempt + 1);
      const alien = state.units.find((u) => u.faction === 'alien')!;
      const unit = state.units[0];
      alien.x = unit.x + 4;
      alien.y = unit.y;
      alien.overwatch = true;
      alien.tu = alien.maxTu;
      const hp = unit.hp;
      for (let i = 0; i < 6 && !reacted; i++) {
        const path = pathFor(state, unit.id, { x: unit.x + 1, y: unit.y });
        if (path.length > 1) moveUnit(state, unit.id, path);
        if (unit.hp < hp) reacted = true;
      }
    }
    expect(reacted).toBe(true);
  });

  it('в свой ход пришелец без цели занимает наблюдение', () => {
    const state = battleOf([soldier('s-1')], ['grey', 'grey']);
    const unit = state.units[0];
    const aliens = state.units.filter((u) => u.faction === 'alien');
    // Первый видит бойца и стреляет, второй далеко: контакт есть, цели у него нет.
    aliens[0].x = unit.x + 4;
    aliens[0].y = unit.y;
    aliens[1].x = unit.x + 26;
    aliens[1].y = unit.y;
    expect(endTurn(state)).toBeUndefined();
    expect(aliens[1].overwatch).toBe(true);
  });
});

describe('ракетница', () => {
  it('тяжёлое оружие даёт две ракеты', () => {
    const state = battleOf([soldier('s-1', { weaponId: 'heavy' })]);
    expect(state.units[0].rockets).toBe(2);
  });

  it('залп бьёт по площади и тратит ракету', () => {
    const state = battleOf([soldier('s-1', { weaponId: 'heavy' })]);
    const unit = state.units[0];
    const alien = state.units.find((u) => u.faction === 'alien')!;
    alien.x = unit.x + 5;
    alien.y = unit.y;
    unit.tu = unit.maxTu;
    const hp = alien.hp;
    const result = fireRocket(state, unit.id, alien.x, alien.y);
    expect(result.ok).toBe(true);
    expect(result.damage).toBeGreaterThan(0);
    expect(alien.hp).toBeLessThan(hp);
    expect(unit.rockets).toBe(1);
    expect(unit.tu).toBe(unit.maxTu - ROCKET_TU);
  });

  it('без ракет и без видимости залпа нет', () => {
    const state = battleOf([soldier('s-1')]);
    const unit = state.units[0];
    expect(fireRocket(state, unit.id, unit.x + 2, unit.y).ok).toBe(false);
    const heavy = battleOf([soldier('s-1', { weaponId: 'heavy' })]);
    const shooter = heavy.units[0];
    shooter.tu = shooter.maxTu;
    expect(fireRocket(heavy, shooter.id, shooter.x + 30, shooter.y).ok).toBe(false);
  });
});

describe('стрельба не включается сама', () => {
  it('выстрел требует режима огня и TU', () => {
    const state = battleOf([soldier('s-1')]);
    const unit = state.units[0];
    const alien = state.units.find((u) => u.faction === 'alien')!;
    alien.x = unit.x + 3;
    alien.y = unit.y;
    unit.tu = 1;
    const result = shoot(state, unit.id, alien.id, 'snap');
    expect(result.hit).toBe(false);
    expect(result.log).toContain('Не хватает');
    expect(alien.hp).toBe(alien.maxHp);
  });
});
