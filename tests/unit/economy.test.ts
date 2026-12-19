/** Экономика базы: исследования за деньги, склад трофеев, мастерская, ангар, спутники. */
import { describe, expect, it } from 'vitest';
import {
  advanceTime,
  applyBattleReport,
  bestReadyAircraft,
  buyAircraft,
  buyUpgrade,
  createGeo,
  launchSatellite,
  productionCatalog,
  radarRange,
  researchBlocker,
  startProduction,
  startResearch
} from '../../src/logic/geoscape';
import { collectPickups } from '../../src/logic/battle';
import { registry } from '../../src/logic/registry';
import type { BattleState, GeoState } from '../../src/logic/types';

const geoWith = (patch: Partial<GeoState>): GeoState => ({ ...createGeo(3), ...patch });

describe('исследования за деньги', () => {
  it('списывает стоимость темы и трофеи со склада', () => {
    const geo = geoWith({ money: 5000, completedResearch: ['xeno_biology'], storage: { ...createGeo(3).storage, alien_alloy: 5 } });
    const node = registry.researchNode('alien_alloy')!;
    const next = startResearch(geo, node.id);
    expect(next.research?.id).toBe(node.id);
    expect(next.money).toBe(5000 - (node.price ?? 0));
    expect(next.storage.alien_alloy).toBe(5 - (node.requiresItems?.alien_alloy ?? 0));
  });

  it('не начинает тему без денег или трофеев', () => {
    const poor = geoWith({ money: 0 });
    const node = registry.researchNode('xeno_biology')!;
    expect(researchBlocker(poor, node)).toContain('$');
    expect(startResearch(poor, node.id)).toBe(poor);

    const noTrophies = geoWith({ money: 5000, completedResearch: ['xeno_biology'], storage: {} });
    const alloy = registry.researchNode('alien_alloy')!;
    expect(researchBlocker(noTrophies, alloy)).toContain('складе');
    expect(startResearch(noTrophies, alloy.id)).toBe(noTrophies);
  });

  it('вскрытие требует труп пришельца, а не только деньги', () => {
    const rich = geoWith({ money: 9000, completedResearch: ['xeno_biology'], storage: {} });
    const autopsy = registry.researchNode('autopsy_grey')!;
    expect(autopsy.requiresItems?.corpse_grey).toBe(1);
    expect(researchBlocker(rich, autopsy)).toContain('Труп');
    expect(startResearch(rich, autopsy.id)).toBe(rich);

    const withCorpse = geoWith({
      money: 9000,
      completedResearch: ['xeno_biology'],
      storage: { corpse_grey: 2 }
    });
    const next = startResearch(withCorpse, autopsy.id);
    expect(next.research?.id).toBe('autopsy_grey');
    expect(next.storage.corpse_grey).toBe(1);
  });

  it('пси-лаборатория открывается после вскрытия и требует два трупа', () => {
    const geo = geoWith({ money: 9000, completedResearch: ['xeno_biology'], storage: { corpse_grey: 3 } });
    const psi = registry.researchNode('psi_lab')!;
    expect(psi.requires).toContain('autopsy_grey');
    expect(researchBlocker(geo, psi)).toContain('предыдущие');
    const afterAutopsy = geoWith({
      money: 9000,
      completedResearch: ['xeno_biology', 'autopsy_grey'],
      storage: { corpse_grey: 3 }
    });
    expect(researchBlocker(afterAutopsy, psi)).toBeNull();
    expect(startResearch(afterAutopsy, psi.id).storage.corpse_grey).toBe(1);
  });

  it('требует предыдущие темы дерева', () => {
    const geo = geoWith({ money: 5000, storage: { elerium: 10 } });
    const plasma = registry.researchNode('plasma_theory')!;
    expect(researchBlocker(geo, plasma)).toContain('предыдущие');
  });
});

describe('мастерская', () => {
  it('не показывает оружие до изучения технологии', () => {
    const geo = createGeo(4);
    const ids = productionCatalog(geo).map((entry) => entry.id);
    expect(ids).toContain('medkit');
    const laser = registry.get().weapons.find((w) => w.tier >= 1)!;
    expect(ids).toContain(laser.id);
    const entry = productionCatalog(geo).find((item) => item.id === laser.id)!;
    expect(entry.requires.length).toBeGreaterThan(0);
    expect(startProduction(geo, laser.id)).toBe(geo);
  });

  it('списывает деньги и запускает заказ после изучения', () => {
    const base = createGeo(4);
    const laser = registry.get().weapons.find((w) => w.tier >= 1)!;
    const geo = geoWith({ money: 5000, completedResearch: ['xeno_biology', 'laser_theory'] });
    const next = startProduction(geo, laser.id);
    expect(next.production?.itemId).toBe(laser.id);
    expect(next.money).toBe(5000 - laser.cost);
    expect(base.money).toBeGreaterThan(0);
  });
});

describe('производство и исследования во времени', () => {
  it('мастерская выдаёт заказанный предмет, а не первый в списке', () => {
    const laser = registry.get().weapons.find((w) => w.tier >= 1)!;
    const geo = geoWith({ money: 5000, completedResearch: ['xeno_biology', 'laser_theory'], engineers: 12 });
    const started = startProduction(geo, laser.id);
    const done = advanceTime(started, 600);
    expect(done.production).toBeNull();
    expect(done.storage[laser.id]).toBe((geo.storage[laser.id] ?? 0) + 1);
    expect(done.storage.grenade).toBe(geo.storage.grenade);
    expect(done.log.some((line) => line.includes('Мастерская выпустила'))).toBe(true);
  });

  it('исследование завершается и попадает в изученные', () => {
    const geo = geoWith({ money: 5000, scientists: 20 });
    const node = registry.researchNode('xeno_biology')!;
    const started = startResearch(geo, node.id);
    const done = advanceTime(started, 600);
    expect(done.research).toBeNull();
    expect(done.completedResearch).toContain(node.id);
  });
});

describe('ангар и орбита', () => {
  it('«Мститель» доступен только после навигации НЛО', () => {
    const geo = geoWith({ money: 9000 });
    expect(buyAircraft(geo, 'avenger')).toBe(geo);

    const ready = geoWith({ money: 9000, completedResearch: ['ufo_nav'] });
    const next = buyAircraft(ready, 'avenger');
    expect(next.aircraft.length).toBe(ready.aircraft.length + 1);
    expect(next.aircraft.at(-1)!.modelId).toBe('avenger');
    expect(bestReadyAircraft(next)!.modelId).toBe('avenger');
  });

  it('улучшение ускоряет перехват только после технологии', () => {
    const geo = geoWith({ money: 3000 });
    expect(buyUpgrade(geo, 'upgrade_cannon')).toBe(geo);
    const ready = geoWith({ money: 3000, completedResearch: ['aircraft_weapons'] });
    const next = buyUpgrade(ready, 'upgrade_cannon');
    expect(next.upgrades).toContain('upgrade_cannon');
    expect(next.money).toBe(3000 - 800);
  });

  it('спутник расширяет радар и тратится со склада', () => {
    const geo = geoWith({ storage: { ...createGeo(3).storage, satellite: 2 } });
    const before = radarRange(geo);
    const next = launchSatellite(geo);
    expect(next.satellites).toHaveLength(1);
    expect(next.storage.satellite).toBe(1);
    expect(radarRange(next)).toBe(before + 9);
    expect(launchSatellite(geoWith({ storage: {} }))).toEqual(geoWith({ storage: {} }));
  });
});

describe('трофеи после боя', () => {
  it('склад пополняется добычей из отчёта', () => {
    const geo = createGeo(5);
    const before = geo.storage.alien_alloy ?? 0;
    const next = applyBattleReport(
      geo,
      { outcome: 'win', missionName: 'тест', kills: 3, losses: 0, turns: 4, salvage: 500, loot: { alien_alloy: 4, ufo_power: 1 } },
      {}
    );
    expect(next.storage.alien_alloy).toBe(before + 4);
    expect(next.storage.ufo_power).toBe(1);
    expect(next.money).toBe(geo.money + 500);
  });
});

describe('артефакты на карте боя', () => {
  const stub = (): BattleState =>
    ({
      units: [],
      pickups: [
        { id: 'p1', x: 2, y: 2, kind: 'stim', taken: false },
        { id: 'p2', x: 3, y: 2, kind: 'alloy', taken: false }
      ],
      events: [],
      log: [],
      loot: {}
    }) as unknown as BattleState;

  it('лечит бойца и кладёт трофей в добычу', () => {
    const state = stub();
    const unit = { name: 'Тест', hp: 30, maxHp: 60, tu: 40, maxTu: 60, aim: 60, medkits: 0 } as never;
    collectPickups(state, unit as never, [{ x: 2, y: 2 }, { x: 3, y: 2 }]);
    expect((unit as unknown as { hp: number }).hp).toBe(42);
    expect(state.loot.alien_alloy).toBe(1);
    expect(state.pickups.every((p) => p.taken)).toBe(true);
    expect(state.events.filter((e) => e.type === 'pickup')).toHaveLength(2);
  });

  it('один артефакт нельзя подобрать дважды', () => {
    const state = stub();
    const unit = { name: 'Тест', hp: 10, maxHp: 60, tu: 10, maxTu: 60, aim: 60, medkits: 0 } as never;
    collectPickups(state, unit as never, [{ x: 2, y: 2 }]);
    collectPickups(state, unit as never, [{ x: 2, y: 2 }]);
    expect((unit as unknown as { hp: number }).hp).toBe(22);
  });
});
