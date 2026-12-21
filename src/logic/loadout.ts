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

/**
 * Открыто ли снаряжение исследованиями.
 * В `completedResearch` лежат id тем (`laser_theory`), а не id оружия (`laser`) — сверяемся
 * со списком `unlocks`, иначе лазер и плазма никогда не появлялись в рюкзаке.
 */
export function researchUnlocked(completed: string[], id: string): boolean {
  const nodes = registry.get().research.filter((node) => node.unlocks.includes(id));
  return nodes.length === 0 || nodes.some((node) => completed.includes(node.id));
}

/** Техника со склада: лазер, плазма и сплав выдаются из запаса базы, а не «по штату». */
const needsStock = (tier: number): boolean => tier >= 2;

export const stockOf = (storage: Record<string, number> | undefined, id: string): number => storage?.[id] ?? 0;

/**
 * Оружие, доступное бойцу: базовое по штату, остальное — после исследования или со склада.
 * Склад важен отдельно: купленный на рынке или собранный лазер можно взять в руки сразу.
 */
export function availableWeapons(completed: string[], storage: Record<string, number> = {}): Weapon[] {
  return registry.get().weapons.filter((weapon) => {
    if (weapon.alien) return false;
    if (!needsStock(weapon.tier)) return true;
    return researchUnlocked(completed, weapon.id) || stockOf(storage, weapon.id) > 0;
  });
}

export function availableArmor(completed: string[], storage: Record<string, number> = {}): Armor[] {
  return registry.get().armor.filter((armor) => {
    if (!needsStock(armor.tier)) return true;
    return researchUnlocked(completed, armor.id) || stockOf(storage, armor.id) > 0;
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

export type Storage = Record<string, number>;

function takeFromStock(storage: Storage, id: string): Storage | null {
  const count = storage[id] ?? 0;
  if (count <= 0) return null;
  const next = { ...storage };
  if (count === 1) delete next[id];
  else next[id] = count - 1;
  return next;
}

function returnToStock(storage: Storage, id: string): Storage {
  return { ...storage, [id]: (storage[id] ?? 0) + 1 };
}

export interface EquipResult {
  soldier: Soldier;
  storage: Storage;
  ok: boolean;
  reason?: string;
}

/** Взять оружие в руки: техника со склада списывается, старое возвращается на склад. */
export function equipWeapon(soldier: Soldier, weaponId: string, storage: Storage): EquipResult {
  if (soldier.weaponId === weaponId) return { soldier, storage, ok: true };
  const weapon = registry.weapon(weaponId);
  const previous = registry.weapon(soldier.weaponId);
  const next = setWeapon(soldier, weaponId);
  if (loadoutInfo(next).overloaded) {
    return { soldier, storage, ok: false, reason: 'Превышена грузоподъёмность: снимите предметы.' };
  }
  let stock = storage;
  if (needsStock(weapon.tier)) {
    const taken = takeFromStock(stock, weaponId);
    if (!taken) {
      return { soldier, storage, ok: false, reason: `${weapon.name}: на складе нет ни одной — произведите в мастерской или купите на рынке.` };
    }
    stock = taken;
  }
  if (needsStock(previous.tier)) stock = returnToStock(stock, previous.id);
  return { soldier: next, storage: stock, ok: true };
}

export function equipArmor(soldier: Soldier, armorId: string, storage: Storage): EquipResult {
  if (soldier.armorId === armorId) return { soldier, storage, ok: true };
  const armor = registry.armor(armorId);
  const previous = registry.armor(soldier.armorId);
  const next = setArmor(soldier, armorId);
  if (loadoutInfo(next).overloaded) {
    return { soldier, storage, ok: false, reason: 'Превышена грузоподъёмность: снимите предметы.' };
  }
  let stock = storage;
  if (needsStock(armor.tier)) {
    const taken = takeFromStock(stock, armorId);
    if (!taken) {
      return { soldier, storage, ok: false, reason: `${armor.name}: на складе нет ни одного комплекта — произведите в мастерской или купите на рынке.` };
    }
    stock = taken;
  }
  if (needsStock(previous.tier)) stock = returnToStock(stock, previous.id);
  return { soldier: next, storage: stock, ok: true };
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
export function autoEquip(soldier: Soldier, completed: string[], storage: Storage = {}): Soldier {
  // Исследование открывает позицию в рюкзаке, но выдать можно только то, что есть на складе.
  const owned = <T extends { id: string; tier: number }>(list: T[]): T[] =>
    list.filter((entry) => entry.tier < 2 || stockOf(storage, entry.id) > 0);
  const weapons = owned(availableWeapons(completed, storage));
  const bestWeapon = [...weapons].sort((a, b) => b.tier - a.tier)[0] ?? weapons[0];
  const armor = owned(availableArmor(completed, storage));
  const bestArmor = [...armor].sort((a, b) => b.armor - a.armor)[0] ?? armor[0];
  let next: Soldier = { ...soldier, weaponId: bestWeapon.id, armorId: bestArmor.id, items: [] };
  next = addItem(next, 'grenade', 3).soldier;
  next = addItem(next, 'grenade', 3).soldier;
  next = addItem(next, 'grenade_inc', 3).soldier;
  next = addItem(next, 'medkit', 3).soldier;
  next = addItem(next, 'magazine', 3).soldier;
  return next;
}
