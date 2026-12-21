import { describe, expect, it } from 'vitest';
import {
  availableArmor,
  availableWeapons,
  autoEquip,
  equipArmor,
  equipWeapon,
  researchUnlocked,
  stockOf
} from '../../src/logic/loadout';
import { createGeo } from '../../src/logic/geoscape';
import { marketBuy, marketCatalog } from '../../src/logic/market';

const ids = (list: { id: string }[]) => list.map((entry) => entry.id);

describe('арсенал базы: исследования и склад', () => {
  it('лазер открывает тема «Лазерная оптика», а не id оружия', () => {
    expect(ids(availableWeapons([], {}))).not.toContain('laser');
    expect(ids(availableWeapons(['laser_theory'], {}))).toContain('laser');
    expect(ids(availableWeapons(['plasma_theory'], {}))).toContain('plasma');
    expect(researchUnlocked(['laser_theory'], 'laser')).toBe(true);
    expect(researchUnlocked(['laser'], 'laser')).toBe(false);
  });

  it('купленный на рынке лазер виден в рюкзаке без исследования', () => {
    expect(ids(availableWeapons([], { laser: 1 }))).toContain('laser');
  });

  it('броня «Сплав» открывается темой «Сплавы пришельцев»', () => {
    expect(ids(availableArmor([], {}))).not.toContain('armor_alloy');
    expect(ids(availableArmor(['alien_alloy'], {}))).toContain('armor_alloy');
    expect(ids(availableArmor([], { armor_alloy: 1 }))).toContain('armor_alloy');
  });

  it('оружие пришельцев в арсенал не попадает', () => {
    const list = ids(availableWeapons(['laser_theory', 'plasma_theory'], { alien_rifle: 3 }));
    expect(list).not.toContain('alien_rifle');
    expect(list).not.toContain('alien_pistol');
  });

  it('тяжёлый плазмер существует: исследование не открывает пустой id', () => {
    expect(ids(availableWeapons(['heavy_plasma'], {}))).toContain('heavy_plasma');
  });
});

describe('смена оружия со склада', () => {
  it('лазер выдаётся одному бойцу и возвращается на склад при смене', () => {
    const geo = createGeo(1);
    const [first, second] = geo.soldiers;

    const taken = equipWeapon(first, 'laser', { laser: 1 });
    expect(taken.ok).toBe(true);
    expect(taken.soldier.weaponId).toBe('laser');
    expect(stockOf(taken.storage, 'laser')).toBe(0);

    const denied = equipWeapon(second, 'laser', taken.storage);
    expect(denied.ok).toBe(false);
    expect(denied.reason).toContain('на складе нет');
    expect(denied.soldier.weaponId).toBe(second.weaponId);

    const back = equipWeapon(taken.soldier, 'rifle', taken.storage);
    expect(back.ok).toBe(true);
    expect(stockOf(back.storage, 'laser')).toBe(1);
  });

  it('базовое оружие не требует склада', () => {
    const soldier = createGeo(1).soldiers[0];
    expect(equipWeapon(soldier, 'pistol', {}).ok).toBe(true);
    expect(equipWeapon(soldier, 'heavy', {}).ok).toBe(true);
  });

  it('перегрузка отменяет смену и не трогает склад', () => {
    const geo = createGeo(1);
    const soldier = { ...geo.soldiers[0], items: [{ itemId: 'medkit' as const, count: 9 }] };
    const result = equipWeapon(soldier, 'laser', { laser: 1 });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('грузоподъёмность');
    expect(stockOf(result.storage, 'laser')).toBe(1);
  });
});

describe('смена брони со склада', () => {
  it('сплав списывается со склада и возвращается обратно', () => {
    const soldier = createGeo(1).soldiers[0];
    const taken = equipArmor(soldier, 'armor_alloy', { armor_alloy: 1 });
    expect(taken.ok).toBe(true);
    expect(taken.soldier.armorId).toBe('armor_alloy');
    expect(stockOf(taken.storage, 'armor_alloy')).toBe(0);

    const back = equipArmor(taken.soldier, 'armor_kevlar', taken.storage);
    expect(back.ok).toBe(true);
    expect(stockOf(back.storage, 'armor_alloy')).toBe(1);
  });

  it('без склада сплав не выдаётся', () => {
    const soldier = createGeo(1).soldiers[0];
    const result = equipArmor(soldier, 'armor_alloy', {});
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('на складе нет');
  });
});

describe('автоснаряжение', () => {
  it('ставит лазер только если он есть на складе', () => {
    const soldier = createGeo(1).soldiers[0];
    expect(autoEquip(soldier, ['laser_theory'], {}).weaponId).not.toBe('laser');
    expect(autoEquip(soldier, ['laser_theory'], { laser: 1 }).weaponId).toBe('laser');
  });
});

describe('рынок и исследования', () => {
  it('спутник продаётся только после «Орбитальных спутников»', () => {
    const geo = createGeo(3);
    const before = marketCatalog(geo).find((entry) => entry.id === 'satellite')!;
    expect(before.canBuy).toBe(false);
    const researched = marketCatalog({ ...geo, completedResearch: ['satellites'] }).find((entry) => entry.id === 'satellite')!;
    expect(researched.canBuy).toBe(true);
  });

  it('купленный лазер попадает на склад и становится доступен бойцу', () => {
    const geo = { ...createGeo(4), money: 5000, completedResearch: ['laser_theory'] };
    const bought = marketBuy(geo, 'laser');
    expect(bought.storage.laser).toBe(1);
    const soldier = bought.soldiers[0];
    const equipped = equipWeapon(soldier, 'laser', bought.storage);
    expect(equipped.ok).toBe(true);
    expect(equipped.soldier.weaponId).toBe('laser');
  });
});
