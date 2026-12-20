/** Снаряжение бойца: оружие, броня, предметы, вес и доступность по исследованиям. */
import { registry, type Armor, type Item, type Weapon } from './registry';
import type { Soldier } from './types';

export interface LoadoutInfo {
  weight: number;
  capacity: number;
  free: number;
  overloaded: boolean;
}

/** Грузоподъёмность растёт от силы: 30 силы ≈ 39 кг. */
export const capacityFor = (soldier: Soldier): number => Math.round(soldier.stats.strength * 1.3);

export const weaponWeight = (weaponId: string): number => registry.weapon(weaponId).weight;
export const armorWeight = (armorId: string): number => registry.armor(armorId).weight;

export function soldierWeight(soldier: Soldier): number {
  const weapon = weaponWeight(soldier.weaponId);
  const armor = armorWeight(soldier.armorId);
  const items = soldier.items.reduce((sum, entry) => sum + registry.item(entry.itemId).weight * entry.count, 0);
  return weapon + armor + items;
}

export function loadoutInfo(soldier: Soldier): LoadoutInfo {
  const weight = soldierWeight(soldier);
  const capacity = capacityFor(soldier);
  return { weight, capacity, free: capacity - weight, overloaded: weight > capacity };
}

/** Оружие, доступное на текущем уровне исследований. */
export function availableWeapons(completed: string[]): Weapon[] {
  return registry.get().weapons.filter((weapon) => {
    if (weapon.alien) return false;
    if (weapon.tier <= 1) return true;
    return completed.includes(weapon.id);
  });
}

export function availableArmor(completed: string[]): Armor[] {
  return registry.get().armor.filter((armor) => {
    if (armor.id !== 'armor_alloy') return true;
    return completed.includes('armor_alloy');
  });
}

export function availableItems(completed: string[]): Item[] {
  return registry.get().items.filter((item) => {
    if (item.id === 'medkit' && !completed.includes('xeno_biology')) return true;
    return true;
  });
}

export function setWeapon(soldier: Soldier, weaponId: string): Soldier {
  return { ...soldier, weaponId };
}

export function setArmor(soldier: Soldier, armorId: string): Soldier {
  return { ...soldier, armorId };
}

export interface ItemChange {
  soldier: Soldier;
  ok: boolean;
  reason?: string;
}

export function addItem(soldier: Soldier, itemId: string, maxPerItem = 3): ItemChange {
  const items = soldier.items.map((entry) => ({ ...entry }));
  const existing = items.find((entry) => entry.itemId === itemId);
  if (existing && existing.count >= maxPerItem) {
    return { soldier, ok: false, reason: 'Достигнут лимит для этого предмета' };
  }
  if (existing) existing.count += 1;
  else items.push({ itemId, count: 1 });

  const next: Soldier = { ...soldier, items };
  const info = loadoutInfo(next);
  if (info.overloaded) return { soldier, ok: false, reason: 'Превышена грузоподъёмность' };
  return { soldier: next, ok: true };
}

export function removeItem(soldier: Soldier, itemId: string): ItemChange {
  if (!soldier.items.some((entry) => entry.itemId === itemId)) {
    return { soldier, ok: false, reason: 'Предмета нет в рюкзаке' };
  }
  const items = soldier.items
    .map((entry) => (entry.itemId === itemId ? { ...entry, count: entry.count - 1 } : { ...entry }))
    .filter((entry) => entry.count > 0);
  return { soldier: { ...soldier, items }, ok: true };
}

export const itemCount = (soldier: Soldier, itemId: string): number =>
  soldier.items.find((entry) => entry.itemId === itemId)?.count ?? 0;

/** Быстрое снаряжение по умолчанию: лучшее оружие, броня, две осколочные, зажигательная, аптечка. */
export function autoEquip(soldier: Soldier, completed: string[]): Soldier {
  const weapons = availableWeapons(completed);
  const bestWeapon = [...weapons].sort((a, b) => b.tier - a.tier)[0] ?? weapons[0];
  const armor = availableArmor(completed);
  const bestArmor = [...armor].sort((a, b) => b.armor - a.armor)[0] ?? armor[0];
  let next: Soldier = { ...soldier, weaponId: bestWeapon.id, armorId: bestArmor.id, items: [] };
  next = addItem(next, 'grenade', 3).soldier;
  next = addItem(next, 'grenade', 3).soldier;
  next = addItem(next, 'grenade_inc', 3).soldier;
  next = addItem(next, 'medkit', 3).soldier;
  next = addItem(next, 'magazine', 3).soldier;
  return next;
}
