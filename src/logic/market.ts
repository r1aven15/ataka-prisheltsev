/** Галактический рынок: продажа трофеев и закупка снаряжения. */
import { registry } from './registry';
import type { GeoState } from './types';

export type MarketKind = 'trophy' | 'item' | 'weapon' | 'armor';

export interface MarketEntry {
  id: string;
  name: string;
  kind: MarketKind;
  /** Цена покупки базой (сколько платит игрок). */
  buy: number;
  /** Цена продажи (сколько получает игрок). */
  sell: number;
  /** Ключ склада, если он отличается от id (трупы, трофеи). */
  storageKey?: string;
  description: string;
  /** Можно ли продавать (трупы — да, техника — нет). */
  canSell: boolean;
  /** Можно ли купить. */
  canBuy: boolean;
}

interface TrophySpec {
  id: string;
  name: string;
  buy: number;
  sell: number;
  description: string;
  canBuy?: boolean;
}

/** Трофеи пришельцев: покупаем у «серого» рынка дорого, продаём дешевле. */
const TROPHIES: TrophySpec[] = [
  { id: 'alien_alloy', name: 'Сплав пришельцев', buy: 320, sell: 140, description: 'Пластины корпуса НЛО. Нужны для брони и лазеров.' },
  { id: 'elerium', name: 'Кристалл элерия', buy: 480, sell: 210, description: 'Источник энергии. Основа плазмы и двигателей.' },
  { id: 'weapon_fragment', name: 'Фрагмент оружия', buy: 160, sell: 70, description: 'Обломки плазмеров и карабинов.' },
  { id: 'ufo_power', name: 'Энергоблок НЛО', buy: 560, sell: 240, description: 'Силовая установка тарелки. Нужна для «Мстителя».' },
  { id: 'corpse_grey', name: 'Труп «Серого»', buy: 0, sell: 95, description: 'Биоматериал для вскрытия и продажи.', canBuy: false },
  { id: 'corpse_armored', name: 'Труп «Броненосца»', buy: 0, sell: 150, description: 'Тяжёлая броня и мышечные волокна.', canBuy: false },
  { id: 'corpse_muton', name: 'Труп «Мутона»', buy: 0, sell: 120, description: 'Пехота пришельцев: броня, фильтры, костяк.', canBuy: false },
  { id: 'medkit_charge', name: 'Заряд аптечки', buy: 40, sell: 18, description: 'Расходник для полевой медицины.' }
];

/** Наценка рынка на снаряжение: покупаем дороже прайса мастерской. */
const BUY_MARKUP = 1.35;
/** Доля прайса при продаже снаряжения. */
const SELL_RATE = 0.45;

export function marketCatalog(geo: GeoState): MarketEntry[] {
  const entries: MarketEntry[] = [];
  const storage = geo.storage;

  for (const trophy of TROPHIES) {
    entries.push({
      id: trophy.id,
      name: trophy.name,
      kind: 'trophy',
      buy: trophy.buy,
      sell: trophy.sell,
      storageKey: trophy.id,
      description: trophy.description,
      canSell: (storage[trophy.id] ?? 0) > 0,
      canBuy: trophy.canBuy !== false
    });
  }

  const unlocked = (id: string) => {
    const nodes = registry.get().research.filter((node) => node.unlocks.includes(id));
    return nodes.length === 0 || nodes.some((node) => geo.completedResearch.includes(node.id));
  };

  for (const item of registry.get().items) {
    entries.push({
      id: item.id,
      name: item.name,
      kind: 'item',
      buy: Math.round(item.cost * BUY_MARKUP),
      sell: Math.round(item.cost * SELL_RATE),
      storageKey: item.id,
      description: item.desc,
      canSell: (storage[item.id] ?? 0) > 0,
      // Спутник продаётся только после «Орбитальных спутников»; трофеи (цена 0) не покупаются.
      canBuy: item.cost > 0 && unlocked(item.id)
    });
  }

  for (const weapon of registry.get().weapons) {
    const known = unlocked(weapon.id);
    entries.push({
      id: weapon.id,
      name: weapon.name,
      kind: 'weapon',
      buy: Math.round(weapon.cost * BUY_MARKUP),
      sell: Math.round(weapon.cost * SELL_RATE),
      storageKey: weapon.id,
      description: `Урон ${weapon.damage}, дальность ${weapon.range}, TU ${weapon.tuShot}.`,
      canSell: (storage[weapon.id] ?? 0) > 0,
      canBuy: known
    });
  }

  for (const armor of registry.get().armor) {
    const known = unlocked(armor.id);
    entries.push({
      id: armor.id,
      name: armor.name,
      kind: 'armor',
      buy: Math.round(armor.cost * BUY_MARKUP),
      sell: Math.round(armor.cost * SELL_RATE),
      storageKey: armor.id,
      description: `Броня ${armor.armor}, вес ${armor.weight}.`,
      canSell: (storage[armor.id] ?? 0) > 0,
      canBuy: known
    });
  }

  return entries;
}

/** Покупка: списывает деньги, кладёт предмет на склад. */
export function marketBuy(geo: GeoState, id: string): GeoState {
  const entry = marketCatalog(geo).find((item) => item.id === id);
  if (!entry || !entry.canBuy || entry.buy <= 0) return geo;
  if (geo.money < entry.buy) return geo;
  const key = entry.storageKey ?? entry.id;
  return {
    ...geo,
    money: geo.money - entry.buy,
    storage: { ...geo.storage, [key]: (geo.storage[key] ?? 0) + 1 },
    log: [`Рынок: куплено «${entry.name}» за $${entry.buy}.`, ...geo.log]
  };
}

/** Продажа: забирает предмет со склада, начисляет деньги. */
export function marketSell(geo: GeoState, id: string): GeoState {
  const entry = marketCatalog(geo).find((item) => item.id === id);
  if (!entry || !entry.canSell) return geo;
  const key = entry.storageKey ?? entry.id;
  const count = geo.storage[key] ?? 0;
  if (count <= 0) return geo;
  const storage = { ...geo.storage, [key]: count - 1 };
  if (storage[key] <= 0) delete storage[key];
  return {
    ...geo,
    money: geo.money + entry.sell,
    storage,
    log: [`Рынок: продано «${entry.name}» за $${entry.sell}.`, ...geo.log]
  };
}

/** Оценка склада: сколько можно выручить за все трофеи. */
export function storageValue(geo: GeoState): number {
  return marketCatalog(geo).reduce((sum, entry) => {
    const count = geo.storage[entry.storageKey ?? entry.id] ?? 0;
    return sum + (entry.kind === 'trophy' ? count * entry.sell : 0);
  }, 0);
}
