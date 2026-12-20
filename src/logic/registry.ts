/** Реестр игровых данных с поддержкой модов (JSON поверх базовых значений). */
import weaponsJson from '../data/weapons.json';
import armorJson from '../data/armor.json';
import itemsJson from '../data/items.json';
import aliensJson from '../data/aliens.json';
import researchJson from '../data/research.json';
import shipsJson from '../data/ships.json';
import type { ResearchNode } from './types';

export interface Weapon {
  id: string;
  name: string;
  short: string;
  damage: number;
  aim: number;
  tuShot: number;
  tuSnap: number;
  range: number;
  ammo: number;
  weight: number;
  cost: number;
  tier: number;
  desc: string;
  /** Оружие пришельцев: в арсенале базы не продаётся и не выдаётся бойцам. */
  alien?: boolean;
  /** Радиус взрыва в клетках: залп бьёт по площади (ракетница, гранатомёт). */
  explosive?: number;
}

export interface Armor {
  id: string;
  name: string;
  armor: number;
  weight: number;
  cost: number;
  tier: number;
  desc: string;
}

export interface Item {
  id: string;
  name: string;
  weight: number;
  cost: number;
  desc: string;
}

export interface Alien {
  id: string;
  name: string;
  hp: number;
  tu: number;
  aim: number;
  reaction: number;
  armor: number;
  weaponId: string;
  psionic: boolean;
  dossier: string;
}

export interface Ship {
  id: string;
  name: string;
  speed: number;
  accel: number;
  fuel: number;
  weapons: number;
  damage: number;
  cargo: number;
  drones: number;
  desc: string;
}

export interface ModFile {
  name?: string;
  weapons?: Partial<Weapon> & { id: string }[];
  armor?: Partial<Armor> & { id: string }[];
  items?: Partial<Item> & { id: string }[];
  aliens?: Partial<Alien> & { id: string }[];
  research?: Partial<ResearchNode> & { id: string }[];
  ships?: Partial<Ship> & { id: string }[];
}

export interface Registry {
  weapons: Weapon[];
  armor: Armor[];
  items: Item[];
  aliens: Alien[];
  research: ResearchNode[];
  ships: Ship[];
}

const base: Registry = {
  weapons: weaponsJson as Weapon[],
  armor: armorJson as Armor[],
  items: itemsJson as Item[],
  aliens: aliensJson as Alien[],
  research: researchJson as unknown as ResearchNode[],
  ships: shipsJson as Ship[]
};

function mergeById<T extends { id: string }>(list: T[], patch: (Partial<T> & { id: string })[]): T[] {
  const out = list.map((item) => ({ ...item }));
  for (const p of patch) {
    const idx = out.findIndex((item) => item.id === p.id);
    if (idx >= 0) out[idx] = { ...out[idx], ...p };
    else out.push(p as T);
  }
  return out;
}

/** Применяет мод к реестру, не мутируя базовые данные. */
export function applyMod(registry: Registry, mod: ModFile): Registry {
  return {
    weapons: mod.weapons ? mergeById(registry.weapons, mod.weapons) : registry.weapons,
    armor: mod.armor ? mergeById(registry.armor, mod.armor) : registry.armor,
    items: mod.items ? mergeById(registry.items, mod.items) : registry.items,
    aliens: mod.aliens ? mergeById(registry.aliens, mod.aliens) : registry.aliens,
    research: mod.research ? mergeById(registry.research, mod.research) : registry.research,
    ships: mod.ships ? mergeById(registry.ships, mod.ships) : registry.ships
  };
}

let active: Registry = base;

export const registry = {
  get: (): Registry => active,
  reset: () => {
    active = base;
  },
  loadMods: (mods: ModFile[]) => {
    active = mods.reduce(applyMod, base);
    return active;
  },
  weapon: (id: string): Weapon => active.weapons.find((w) => w.id === id) ?? active.weapons[0],
  armor: (id: string): Armor => active.armor.find((a) => a.id === id) ?? active.armor[0],
  item: (id: string): Item => active.items.find((i) => i.id === id) ?? active.items[0],
  alien: (id: string): Alien => active.aliens.find((a) => a.id === id) ?? active.aliens[0],
  researchNode: (id: string): ResearchNode | undefined => active.research.find((r) => r.id === id),
  ship: (id: string): Ship => active.ships.find((s) => s.id === id) ?? active.ships[0]
};
