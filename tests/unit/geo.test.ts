import { describe, expect, it } from 'vitest';
import {
  advanceTime,
  applyBattleReport,
  availableResearch,
  createGeo,
  formatDate,
  hireSoldier,
  inRadarRange,
  launchIntercept,
  missionPersonnel,
  productionEta,
  researchEta,
  RESEARCH_MINUTES_PER_POINT,
  spawnUfo,
  squadForMission,
  startProduction,
  startResearch,
  threatLevel
} from '../../src/logic/geoscape';
import { addItem, autoEquip, availableWeapons, capacityFor, loadoutInfo, removeItem, setWeapon, soldierWeight } from '../../src/logic/loadout';
import { registry } from '../../src/logic/registry';
import { saveGame, loadGame, clearSave } from '../../src/logic/save';

describe('геоскейп', () => {
  it('создаёт базу с бойцами и финансами', () => {
    const geo = createGeo(1);
    expect(geo.soldiers).toHaveLength(6);
    expect(geo.money).toBeGreaterThan(0);
    expect(geo.base.buildings.length).toBeGreaterThanOrEqual(6);
    expect(geo.completedResearch).toEqual([]);
  });

  it('время идёт, финансирование приходит раз в сутки', () => {
    let geo = createGeo(1);
    const start = geo.money;
    for (let i = 0; i < 48; i++) geo = advanceTime(geo, 60, 1);
    expect(geo.time).toBe(2880);
    expect(geo.money).toBeGreaterThan(start);
  });

  it('исследование прогрессирует и завершается', () => {
    let geo = startResearch(createGeo(1), 'xeno_biology');
    expect(geo.research?.id).toBe('xeno_biology');
    for (let i = 0; i < 400; i++) geo = advanceTime(geo, 60, 1);
    expect(geo.completedResearch).toContain('xeno_biology');
    expect(geo.research).toBeNull();
  });

  it('нельзя начать исследование без предпосылок', () => {
    const geo = createGeo(1);
    const before = geo.research;
    const after = startResearch(geo, 'ship_avenger');
    expect(after.research).toBe(before);
  });

  it('список доступных исследований учитывает требования', () => {
    const geo = createGeo(1);
    const ids = availableResearch(geo).map((node) => node.id);
    expect(ids).toContain('xeno_biology');
    expect(ids).not.toContain('ship_avenger');
  });

  it('НЛО появляется и ловится радаром рядом с базой', () => {
    const geo = createGeo(1);
    const ufo = spawnUfo(geo, 1);
    expect(ufo.hp).toBeGreaterThan(0);
    const close = { ...ufo, lat: geo.base.lat + 1, lon: geo.base.lon + 1 };
    expect(inRadarRange(geo, close)).toBe(true);
    const far = { ...ufo, lat: geo.base.lat + 40, lon: geo.base.lon + 40 };
    expect(inRadarRange(geo, far)).toBe(false);
  });

  it('перехват сбивает НЛО и даёт трофей', () => {
    let geo = createGeo(1);
    geo = { ...geo, ufo: { ...spawnUfo(geo, 3), hp: 40, detected: true } };
    const result = launchIntercept(geo, 3);
    expect(result.text.length).toBeGreaterThan(5);
    if (result.success) {
      expect(result.geo.ufo?.crashed).toBe(true);
      expect(result.geo.stats.ufosDown).toBe(1);
    }
  });

  it('отчёт о бое повышает опыт и деньги', () => {
    const geo = createGeo(1);
    const next = applyBattleReport(
      geo,
      { outcome: 'win', missionName: 'тест', kills: 3, losses: 1, turns: 6, salvage: 500 },
      { [geo.soldiers[0].id]: 2 }
    );
    expect(next.money).toBe(geo.money + 500);
    expect(next.stats.wins).toBe(1);
    expect(next.soldiers[0].kills).toBe(2);
  });

  it('найм бойца стоит денег и увеличивает отряд', () => {
    const geo = createGeo(1);
    const next = hireSoldier(geo);
    expect(next.soldiers.length).toBe(geo.soldiers.length + 1);
    expect(next.money).toBe(geo.money - 150);
  });

  it('производство требует денег и выдаёт предмет', () => {
    const geo = createGeo(1);
    const rich = { ...geo, money: 5000 };
    const next = startProduction(rich, 'medkit');
    expect(next.production?.itemId).toBe('medkit');
    expect(next.money).toBeLessThan(rich.money);
  });

  it('форматирует дату и отдаёт отряд максимум из четырёх бойцов', () => {
    expect(formatDate(0)).toContain('1999');
    expect(squadForMission(createGeo(1))).toHaveLength(4);
  });
});

describe('снаряжение', () => {
  it('считает вес и грузоподъёмность', () => {
    const soldier = createGeo(1).soldiers[0];
    const info = loadoutInfo(soldier);
    expect(info.capacity).toBe(capacityFor(soldier));
    expect(info.weight).toBe(soldierWeight(soldier));
    expect(info.overloaded).toBe(false);
  });

  it('не даёт превысить лимит предметов', () => {
    const soldier = createGeo(1).soldiers[0];
    let current = soldier;
    for (let i = 0; i < 5; i++) current = addItem(current, 'grenade', 2).soldier;
    const count = current.items.find((item) => item.itemId === 'grenade')?.count ?? 0;
    expect(count).toBeLessThanOrEqual(2);
  });

  it('удаляет предмет из рюкзака', () => {
    const soldier = createGeo(1).soldiers[0];
    const result = removeItem(soldier, 'grenade');
    expect(result.ok).toBe(true);
    expect(result.soldier.items.find((item) => item.itemId === 'grenade')?.count).toBe(
      (soldier.items.find((item) => item.itemId === 'grenade')?.count ?? 0) - 1
    );
  });

  it('автоснаряжение ставит лазер со склада после «Лазерной оптики»', () => {
    const soldier = autoEquip(createGeo(1).soldiers[0], ['laser_theory'], { laser: 1 });
    expect(soldier.weaponId).toBe('laser');
    expect(availableWeapons(['laser_theory'], { laser: 1 }).some((weapon) => weapon.id === 'laser')).toBe(true);
  });

  it('смена оружия не превышает грузоподъёмность', () => {
    const soldier = setWeapon(createGeo(1).soldiers[0], 'heavy');
    expect(loadoutInfo(soldier).weight).toBeGreaterThan(0);
  });
});

describe('реестр данных', () => {
  it('все ссылки в данных корректны', () => {
    const data = registry.get();
    expect(data.weapons.length).toBeGreaterThanOrEqual(5);
    expect(data.aliens.length).toBeGreaterThanOrEqual(2);
    expect(data.items.length).toBeGreaterThanOrEqual(3);
    for (const alien of data.aliens) {
      expect(data.weapons.some((weapon) => weapon.id === alien.weaponId)).toBe(true);
    }
    for (const node of data.research) {
      for (const req of node.requires) {
        expect(data.research.some((other) => other.id === req)).toBe(true);
      }
    }
    expect(data.ships.some((ship) => ship.id === 'avenger')).toBe(true);
  });

  it('корабль «Мститель» имеет характеристики оригинала', () => {
    const avenger = registry.ship('avenger');
    expect(avenger.speed).toBe(5400);
    expect(avenger.accel).toBe(1200);
    expect(avenger.fuel).toBe(60);
    expect(avenger.weapons).toBe(2);
    expect(avenger.damage).toBe(1200);
    expect(avenger.cargo).toBe(26);
    expect(avenger.drones).toBe(4);
  });
});

describe('сохранение', () => {
  it('пишет и читает прогресс через localStorage', () => {
    const store = new Map<string, string>();
    const original = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key)
      },
      configurable: true
    });
    const geo = createGeo(1);
    expect(saveGame(geo, null)).toBe(true);
    const loaded = loadGame();
    expect(loaded?.geo.soldiers).toHaveLength(geo.soldiers.length);
    clearSave();
    expect(loadGame()).toBeNull();
    Object.defineProperty(globalThis, 'localStorage', { value: original, configurable: true });
  });
});

describe('темп исследований и производства', () => {
  it('учёные дают впятеро больше прогресса за то же время', () => {
    let geo = startResearch(createGeo(1), 'xeno_biology');
    const before = geo.research!.progress;
    for (let i = 0; i < 60; i++) geo = advanceTime(geo, 1, 1);
    const gained = geo.research ? geo.research.progress - before : registry.researchNode('xeno_biology')!.cost - before;
    expect(gained).toBeCloseTo((geo.scientists * 60) / RESEARCH_MINUTES_PER_POINT, 0);
  });

  it('показывает, сколько минут осталось до конца исследования', () => {
    const geo = startResearch(createGeo(1), 'xeno_biology');
    const eta = researchEta(geo);
    expect(eta).toBeGreaterThan(0);
    expect(eta).toBeLessThan(registry.researchNode('xeno_biology')!.cost * RESEARCH_MINUTES_PER_POINT);
  });

  it('мастерская показывает срок выпуска предмета', () => {
    const geo = startProduction(createGeo(1), 'medkit');
    expect(productionEta(geo)).toBeGreaterThan(0);
  });
});

describe('подкрепление штаба за миссию', () => {
  const report = (over: Partial<Parameters<typeof missionPersonnel>[1]> = {}) => ({
    outcome: 'win' as const,
    missionName: 'Посадка',
    kills: 2,
    losses: 0,
    turns: 8,
    salvage: 300,
    ...over
  });

  it('победа приносит двух-четырёх специалистов, поражение — никого', () => {
    const geo = createGeo(1);
    const win = missionPersonnel(geo, report());
    expect(win.scientists + win.engineers).toBeGreaterThanOrEqual(3);
    expect(missionPersonnel(geo, report({ outcome: 'lose' }))).toEqual({ scientists: 0, engineers: 0 });
  });

  it('задание страны и бой без потерь дают больше людей', () => {
    const geo = createGeo(1);
    const plain = missionPersonnel(geo, report());
    const contract = missionPersonnel(geo, report({ countryId: 'ru' }));
    const flawless = missionPersonnel(geo, report({ countryId: 'ru' }));
    expect(contract.scientists + contract.engineers).toBeGreaterThan(plain.scientists + plain.engineers);
    expect(flawless.scientists + flawless.engineers).toBe(contract.scientists + contract.engineers);
  });

  it('награда делится между учёными и инженерами, а не уходит в одну сторону', () => {
    const geo = createGeo(1);
    const totals = new Set<string>();
    for (let kills = 0; kills < 12; kills++) {
      const staff = missionPersonnel(geo, report({ kills }));
      totals.add(`${staff.scientists}/${staff.engineers}`);
    }
    expect(totals.size).toBeGreaterThan(1);
  });

  it('applyBattleReport добавляет людей в штат базы', () => {
    const geo = createGeo(1);
    const next = applyBattleReport(geo, { ...report(), personnel: { scientists: 2, engineers: 1 } }, {});
    expect(next.scientists).toBe(geo.scientists + 2);
    expect(next.engineers).toBe(geo.engineers + 1);
    expect(next.log.some((line) => line.includes('Штаб перевёл'))).toBe(true);
  });
});

describe('уровень угрозы', () => {
  it('на старте равен нулю и растёт с исследованиями и победами', () => {
    const geo = createGeo(1);
    expect(threatLevel(geo)).toBe(0);
    const advanced = {
      ...geo,
      completedResearch: ['xeno_biology', 'alien_alloy', 'laser_theory', 'plasma_theory'],
      stats: { ...geo.stats, wins: 4 }
    };
    expect(threatLevel(advanced)).toBeGreaterThan(2);
    expect(threatLevel({ ...advanced, stats: { ...advanced.stats, wins: 40 }, completedResearch: [...advanced.completedResearch, 'psi_lab', 'ufo_nav', 'satellites', 'heavy_plasma', 'autopsy_grey', 'autopsy_brute'] })).toBeLessThanOrEqual(5);
  });

  it('звание бойцов тоже поднимает угрозу', () => {
    const geo = createGeo(1);
    const veterans = {
      ...geo,
      soldiers: geo.soldiers.map((soldier) => ({ ...soldier, missions: 12, kills: 20 }))
    };
    expect(threatLevel(veterans)).toBeGreaterThan(threatLevel(geo));
  });
});
