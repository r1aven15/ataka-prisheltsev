import { describe, expect, it } from 'vitest';
import { productionCatalog } from '../../src/logic/geoscape';
import { registry } from '../../src/logic/registry';

describe('контент реестра', () => {
  it('новые стволы, броня и расы на месте', () => {
    for (const id of ['shotgun', 'sniper', 'laser_carbine', 'laser_sniper', 'chain', 'emp']) {
      expect(registry.weapon(id).id).toBe(id);
      expect(registry.weapon(id).damage).toBeGreaterThan(0);
    }
    for (const id of ['armor_titan', 'armor_phantom']) {
      expect(registry.armor(id).id).toBe(id);
    }
    for (const id of ['runner', 'spitter', 'warden', 'seer']) {
      expect(registry.alien(id).id).toBe(id);
      expect(registry.alien(id).dossier.length).toBeGreaterThan(60);
    }
  });

  it('нет дублей id', () => {
    for (const list of [registry.get().weapons, registry.get().armor, registry.get().aliens, registry.get().research]) {
      const ids = list.map((entry) => entry.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('каждая раса вооружена существующим оружием', () => {
    for (const alien of registry.get().aliens) {
      expect(registry.get().weapons.some((weapon) => weapon.id === alien.weaponId)).toBe(true);
    }
  });

  it('требования исследований ссылаются на существующие темы', () => {
    const ids = new Set(registry.get().research.map((node) => node.id));
    for (const node of registry.get().research) {
      for (const req of node.requires) expect(ids.has(req)).toBe(true);
    }
  });

  it('новые темы открывают новое снаряжение', () => {
    const unlock = (id: string) => registry.get().research.find((node) => node.id === id)?.unlocks ?? [];
    expect(unlock('laser_weapons')).toEqual(expect.arrayContaining(['laser_carbine', 'laser_sniper']));
    expect(unlock('chain_weapon')).toContain('chain');
    expect(unlock('emp_weapon')).toContain('emp');
    expect(unlock('titan_armor')).toContain('armor_titan');
    expect(unlock('phantom_armor')).toContain('armor_phantom');
  });

  it('мастерская требует ту тему, которая открывает предмет', () => {
    const catalog = productionCatalog();
    const chain = catalog.find((entry) => entry.id === 'chain');
    const titan = catalog.find((entry) => entry.id === 'armor_titan');
    const laserCarbine = catalog.find((entry) => entry.id === 'laser_carbine');
    expect(chain?.requires).toEqual(['chain_weapon']);
    expect(titan?.requires).toEqual(['titan_armor']);
    expect(laserCarbine?.requires).toEqual(['laser_weapons']);
    // Оружие пришельцев в мастерской не производится.
    expect(catalog.some((entry) => entry.id === 'acid_spit')).toBe(false);
  });
});
