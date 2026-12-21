/** Стратегический слой: время, экономика, радар, перехват, исследования, бойцы. */
import { makeRng } from './rng';
import { registry } from './registry';
import { autoEquip } from './loadout';
import { applyPromotion, rankIndexForXp, soldierXp } from './ranks';
import type { BattleReport, Country, GeoState, ResearchNode, Soldier, UfoContact } from './types';

const NAMES: { name: string; female?: boolean }[] = [
  { name: 'Иванов А.' },
  { name: 'Соколова М.', female: true },
  { name: 'Кузнецов Д.' },
  { name: 'Лебедева О.', female: true },
  { name: 'Морозов К.' },
  { name: 'Волкова Н.', female: true },
  { name: 'Егоров С.' },
  { name: 'Зайцева Е.', female: true },
  { name: 'Громов В.' },
  { name: 'Орлова Т.', female: true },
  { name: 'Ковалёв Р.' },
  { name: 'Никитина А.', female: true }
];


/** Страны-спонсоры: платят каждый день, дают задания и следят за паникой. */
export const COUNTRY_SEEDS: Omit<Country, 'missions' | 'saved'>[] = [
  { id: 'ru', name: 'Россия', lat: 56, lon: 38, panic: 8, funding: 320 },
  { id: 'us', name: 'США', lat: 39, lon: -98, panic: 12, funding: 360 },
  { id: 'de', name: 'Германия', lat: 51, lon: 10, panic: 15, funding: 260 },
  { id: 'fr', name: 'Франция', lat: 47, lon: 2, panic: 18, funding: 240 },
  { id: 'jp', name: 'Япония', lat: 36, lon: 138, panic: 22, funding: 280 },
  { id: 'br', name: 'Бразилия', lat: -12, lon: -50, panic: 26, funding: 180 },
  { id: 'in', name: 'Индия', lat: 22, lon: 78, panic: 30, funding: 200 },
  { id: 'eg', name: 'Египет', lat: 27, lon: 30, panic: 34, funding: 160 }
];

export function createCountries(): Country[] {
  return COUNTRY_SEEDS.map((country) => ({ ...country, missions: 0, saved: 0 }));
}

/** Сколько игровых минут один специалист тратит на единицу прогресса: было 60, стало 12 — впятеро быстрее. */
export const RESEARCH_MINUTES_PER_POINT = 12;
export const PRODUCTION_MINUTES_PER_POINT = 12;
/** Готовность единицы снаряжения в мастерской, как и раньше. */
export const PRODUCTION_TARGET = 60;

/** Через сколько игровых минут закончится текущее исследование (null — если ничего не идёт). */
export function researchEta(geo: GeoState): number | null {
  if (!geo.research) return null;
  const node = registry.researchNode(geo.research.id);
  if (!node || geo.scientists <= 0) return null;
  const left = Math.max(0, node.cost - geo.research.progress);
  return Math.ceil((left * RESEARCH_MINUTES_PER_POINT) / geo.scientists);
}

/** Через сколько игровых минут мастерская выпустит текущий предмет. */
export function productionEta(geo: GeoState): number | null {
  if (!geo.production) return null;
  if (geo.engineers <= 0) return null;
  const left = Math.max(0, PRODUCTION_TARGET - geo.production.progress);
  return Math.ceil((left * PRODUCTION_MINUTES_PER_POINT) / geo.engineers);
}

/**
 * Уровень угрозы 0…5: считается по исследованиям, победам и лучшему званию бойцов.
 * Раньше пришельцы были одинаково злыми с первого дня — теперь они набирают силу вместе с базой.
 */
export function threatLevel(geo: GeoState): number {
  const research = Math.floor(geo.completedResearch.length / 2);
  const wins = Math.floor(geo.stats.wins / 2);
  const bestRank = geo.soldiers.reduce((best, soldier) => Math.max(best, rankIndexForXp(soldierXp(soldier))), 0);
  return Math.max(0, Math.min(5, research + wins + Math.floor(bestRank / 2)));
}

/** Сколько и каких пришельцев высадится на задание: сначала двое, к финалу — до шести. */
export function missionEnemies(geo: GeoState): string[] {
  const progress = geo.stats.missions + geo.stats.wins;
  const count = Math.min(6, 2 + Math.floor(progress / 2) + (progress >= 6 ? 1 : 0) + (geo.difficulty === 'сложно' ? 1 : 0));
  const list = ['grey', 'grey'];
  // Тяжёлые типы приходят раньше «заполнения» Серыми, иначе лимит в шесть вытесняет новичков.
  if (progress >= 2) list.push('brute');
  if (progress >= 4) list.push('grey');
  if (progress >= 6) list.push('brute');
  if (progress >= 7) list.push('muton');
  if (progress >= 9) list.push('muton');
  while (list.length < count) list.push('grey');
  return list.slice(0, count);
}

/** Суточные поступления: страны платят меньше при высокой панике. */
export function dailyFunding(geo: GeoState): number {
  return geo.countries.reduce((sum, country) => sum + Math.round(country.funding * (1 - country.panic / 220)), 0);
}

export interface CountryMission {
  countryId: string;
  title: string;
  reward: number;
  panicDrop: number;
  description: string;
}

/** Задание командного центра для страны: чем выше паника, тем щедрее награда. */
export function countryMission(geo: GeoState, countryId: string): CountryMission | null {
  const country = geo.countries.find((c) => c.id === countryId);
  if (!country) return null;
  const reward = Math.round(country.funding * 1.6 + country.panic * 12);
  return {
    countryId,
    title: `Оборона: ${country.name}`,
    reward,
    panicDrop: 18 + Math.round(country.panic / 5),
    description:
      country.panic > 45
        ? 'Пришельцы действуют открыто. Правительство просит срочной помощи — иначе страна выйдет из проекта.'
        : 'Патруль НЛО замечен над страной. Перехват и зачистка поднимут доверие спонсора.'
  };
}

export function randomSoldier(seed: number, index: number, completed: string[] = []): Soldier {
  const rng = makeRng(seed + index * 7919);
  const person = NAMES[index % NAMES.length];
  const soldier: Soldier = {
    id: `s-${index + 1}`,
    name: person.name,
    rank: 'рядовой',
    rankId: 'private',
    injury: 0,
    stats: {
      hp: 32 + rng.int(12),
      tu: 58 + rng.int(10),
      energy: 90 + rng.int(20),
      aim: 55 + rng.int(18),
      reaction: 38 + rng.int(22),
      strength: 26 + rng.int(10)
    },
    missions: 0,
    kills: 0,
    weaponId: 'rifle',
    armorId: 'armor_kevlar',
    items: [
      { itemId: 'grenade', count: 2 },
      { itemId: 'grenade_inc', count: 1 },
      { itemId: 'medkit', count: 1 },
      { itemId: 'magazine', count: 1 }
    ],
    alive: true
  };
  return autoEquip(soldier, completed);
}

export function createGeo(seed = 1, difficulty: 'норма' | 'сложно' = 'норма'): GeoState {
  const soldiers: Soldier[] = [];
  for (let i = 0; i < 6; i++) soldiers.push(randomSoldier(seed, i));

  return {
    time: 0,
    money: difficulty === 'норма' ? 1800 : 1200,
    scientists: 6,
    engineers: 4,
    base: {
      name: 'База «Север»',
      lat: 58,
      lon: 38,
      buildings: [
        { id: 'hangar', name: 'Ангар', level: 1 },
        { id: 'barracks', name: 'Казарма', level: 1 },
        { id: 'lab', name: 'Лаборатория', level: 1 },
        { id: 'workshop', name: 'Мастерская', level: 1 },
        { id: 'radar', name: 'Радар', level: 1 },
        { id: 'containment', name: 'Содержание', level: 1 }
      ]
    },
    soldiers,
    completedResearch: [],
    research: null,
    production: null,
    storage: { rifle: 6, grenade: 8, grenade_inc: 4, medkit: 4, magazine: 10, alien_alloy: 2, elerium: 1, weapon_fragment: 2 },
    ufo: null,
    interceptor: { ready: true, fuel: 100, hp: 100 },
    aircraft: [{ id: 'a-1', modelId: 'interceptor', name: 'Клинок-1', ready: true, fuel: 100, hp: 100 }],
    satellites: [],
    countries: createCountries(),
    upgrades: [],
    stats: { missions: 0, wins: 0, losses: 0, kills: 0, ufosDown: 0 },
    log: ['База «Север» приняла первый сигнал из космоса.'],
    difficulty
  };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const formatDate = (minutes: number): string => {
  const start = new Date(Date.UTC(1999, 0, 1, 0, 0));
  const date = new Date(start.getTime() + minutes * 60_000);
  return `${String(date.getUTCDate()).padStart(2, '0')}.${String(date.getUTCMonth() + 1).padStart(2, '0')}.${date.getUTCFullYear()} ${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
};

/** Радиус радара: база 22°, каждый спутник добавляет 9°. */
export const radarRange = (geo: GeoState): number => 22 + geo.satellites.length * 9;

/** Радар (и спутники) ловят НЛО в радиусе radarRange по большой окружности. */
export const inRadarRange = (geo: GeoState, ufo: UfoContact): boolean => {
  const dLat = ufo.lat - geo.base.lat;
  const dLon = (ufo.lon - geo.base.lon) * Math.cos((geo.base.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLon) < radarRange(geo);
};

export function spawnUfo(geo: GeoState, seed: number): UfoContact {
  const rng = makeRng(seed + geo.time * 13);
  const angle = rng.range(0, Math.PI * 2);
  const distance = rng.range(26, 42);
  const lat = clamp(geo.base.lat + Math.sin(angle) * distance, -70, 70);
  const lon = ((geo.base.lon + Math.cos(angle) * distance + 180 + 360) % 360) - 180;
  return {
    id: `ufo-${Math.round(geo.time)}`,
    lat,
    lon,
    hp: 100,
    detected: false,
    crashed: false,
    target: rng.chance(35) ? 'base' : 'city'
  };
}

/** Двигает время и все процессы базы. Возвращает новые сообщения журнала. */
export function advanceTime(geo: GeoState, minutes: number, seed = 1): GeoState {
  const next: GeoState = {
    ...geo,
    log: [...geo.log],
    soldiers: geo.soldiers.map((s) => ({ ...s })),
    stats: { ...geo.stats },
    base: { ...geo.base, buildings: geo.base.buildings.map((b) => ({ ...b })) },
    interceptor: { ...geo.interceptor },
    aircraft: geo.aircraft.map((plane) => ({ ...plane })),
    satellites: geo.satellites.map((sat) => ({ ...sat })),
    countries: geo.countries.map((country) => ({ ...country })),
    upgrades: [...geo.upgrades],
    storage: { ...geo.storage }
  };
  const before = Math.floor(next.time / 1440);
  next.time += minutes;
  const after = Math.floor(next.time / 1440);

  // Госпиталь: раненые возвращаются в строй, когда истекает срок лечения.
  for (const soldier of next.soldiers) {
    if (!soldier.injury || soldier.injury <= 0) continue;
    soldier.injury = Math.max(0, soldier.injury - minutes);
    if (soldier.injury === 0) next.log.unshift(`${soldier.name} выписан из госпиталя и снова готов к вылетам.`);
  }

  // Финансирование раз в сутки: страны платят по-разному, паника уменьшает взнос.
  if (after > before) {
    const funding = 120 + next.scientists * 4 + next.engineers * 2 + next.satellites.length * 60 + dailyFunding(next);
    next.money += funding;
    next.log.unshift(`Отчёт за сутки: финансирование +$${funding}.`);

    // Пришельцы давят на спонсоров: паника понемногу растёт, спокойные страны успокаиваются.
    const rng = makeRng(seed + next.time * 31);
    for (const country of next.countries) {
      const drift = rng.int(7) - 3;
      country.panic = clamp(country.panic + Math.max(0, drift), 0, 100);
      if (country.panic >= 100 && country.funding > 0) {
        next.log.unshift(`${country.name} выходит из проекта: финансирование потеряно.`);
        country.funding = 0;
      }
    }
  }

  // Исследования.
  if (next.research) {
    const node = registry.researchNode(next.research.id);
    if (node) {
      next.research = { ...next.research, progress: next.research.progress + (next.scientists * minutes) / RESEARCH_MINUTES_PER_POINT };
      if (next.research.progress >= node.cost) {
        next.completedResearch = [...next.completedResearch, node.id];
        next.log.unshift(`Исследование завершено: ${node.name}. ${node.unlocks.length ? 'Открыт доступ к новому снаряжению.' : ''}`);
        next.research = null;
      }
    }
  }

  // Производство: предметы, оружие, броня и спутники.
  if (next.production) {
    const id = next.production.itemId;
    const entry = productionCatalog(next).find((item) => item.id === id);
    next.production = { ...next.production, progress: next.production.progress + (next.engineers * minutes) / PRODUCTION_MINUTES_PER_POINT };
    if (next.production.progress >= PRODUCTION_TARGET) {
      next.storage = { ...next.storage, [id]: (next.storage[id] ?? 0) + 1 };
      next.log.unshift(`Мастерская выпустила: ${entry?.name ?? id}.`);
      next.production = null;
    }
  }

  // НЛО: появление, движение, обнаружение.
  if (!next.ufo && next.time > 60 && next.time % 90 < minutes) {
    next.ufo = spawnUfo(next, seed);
    next.log.unshift('Радар зафиксировал неопознанный объект на границе зоны.');
  }
  if (next.ufo) {
    const ufo = { ...next.ufo };
    if (!ufo.crashed) {
      const dLat = next.base.lat - ufo.lat;
      const dLon = next.base.lon - ufo.lon;
      const len = Math.hypot(dLat, dLon) || 1;
      ufo.lat += (dLat / len) * minutes * 0.06;
      ufo.lon += (dLon / len) * minutes * 0.06;
      if (len < 1.2 && ufo.target === 'base') {
        next.money = Math.max(0, next.money - 200);
        next.log.unshift('НЛО вышло на базу: повреждены коммуникации, -$200. Перехватчику дан приказ на взлёт.');
      }
    }
    ufo.detected = inRadarRange(next, ufo);
    next.ufo = ufo;
  }

  // Топливо и ремонт бортов.
  next.aircraft = next.aircraft.map((plane) => {
    if (plane.ready) return plane;
    const fuel = Math.min(100, plane.fuel + minutes * 0.5);
    return { ...plane, fuel, ready: fuel >= 100 && plane.hp > 0 };
  });
  syncFleet(next);

  return next;
}

export interface InterceptResult {
  geo: GeoState;
  success: boolean;
  text: string;
}

/** Борт, который пойдёт на перехват: лучший по урону среди готовых. */
export function bestReadyAircraft(geo: GeoState): GeoState['aircraft'][number] | null {
  const ready = geo.aircraft.filter((plane) => plane.ready);
  if (!ready.length) return null;
  return ready.sort((a, b) => shipDamage(geo, b.modelId) - shipDamage(geo, a.modelId))[0];
}

/** Урон борта с учётом купленных улучшений. */
export function shipDamage(geo: GeoState, modelId: string): number {
  const ship = registry.ship(modelId);
  return Math.round(ship.damage * (geo.upgrades.includes('upgrade_cannon') ? 1.8 : 1));
}

/** Флагман для интерфейса: зеркало лучшего борта. */
export function syncFleet(geo: GeoState): void {
  const best = geo.aircraft[0];
  if (!best) return;
  geo.interceptor = { ready: best.ready, fuel: best.fuel, hp: best.hp };
}

export function launchIntercept(geo: GeoState, seed = 1): InterceptResult {
  if (!geo.ufo || geo.ufo.crashed) return { geo, success: false, text: 'Цели нет: перехватывать нечего.' };
  const plane = bestReadyAircraft(geo);
  if (!plane) return { geo, success: false, text: 'Нет готовых бортов: дозаправка.' };

  const ship = registry.ship(plane.modelId);
  const rng = makeRng(seed + geo.time * 7 + Math.round(geo.ufo.lat * 3));
  const ufo = { ...geo.ufo };
  const aircraft = geo.aircraft.map((a) => (a.id === plane.id ? { ...a, ready: false, fuel: 0 } : a));
  const interceptor = { ...geo.interceptor, ready: false, fuel: 0 };
  const damage = shipDamage(geo, plane.modelId);

  const rounds = 3;
  let ufoDamage = 0;
  for (let i = 0; i < rounds; i++) {
    if (rng.chance(70)) ufoDamage += damage * rng.range(0.7, 1.2);
    if (rng.chance(35)) {
      const index = aircraft.findIndex((a) => a.id === plane.id);
      aircraft[index] = { ...aircraft[index], hp: Math.max(10, aircraft[index].hp - Math.round(ufo.hp * 0.05)) };
    }
  }

  const crashed = ufoDamage >= ufo.hp;
  if (crashed) {
    ufo.hp = 0;
    ufo.crashed = true;
    ufo.detected = true;
    interceptor.ready = false;
    return {
      geo: {
        ...geo,
        ufo,
        aircraft,
        interceptor,
        stats: { ...geo.stats, ufosDown: geo.stats.ufosDown + 1 },
        log: [`${ship.name} сбил НЛО. Обломки в точке ${ufo.lat.toFixed(0)}°, ${ufo.lon.toFixed(0)}° — можно вылетать.`, ...geo.log]
      },
      success: true,
      text: `НЛО сбито! ${ship.name}: урон ${Math.round(ufoDamage)}.`
    };
  }

  return {
    geo: {
      ...geo,
      ufo: { ...ufo, hp: Math.max(10, ufo.hp - Math.round(ufoDamage)) },
      aircraft,
      interceptor,
      log: [`Воздушный бой: ${ship.name} нанёс ${Math.round(ufoDamage)} урона, НЛО ушло.`, ...geo.log]
    },
    success: false,
    text: `НЛО выдержало бой (${Math.round(ufoDamage)} урона) и ушло на форсаже.`
  };
}

/** Почему тему нельзя начать: null — можно. */
export function researchBlocker(geo: GeoState, node: ResearchNode): string | null {
  if (geo.completedResearch.includes(node.id)) return 'уже изучено';
  if (geo.research) return 'лаборатория занята';
  if (!node.requires.every((req) => geo.completedResearch.includes(req))) return 'нужны предыдущие темы';
  if (geo.money < (node.price ?? 0)) return `нужно $${node.price ?? 0}`;
  for (const [itemId, count] of Object.entries(node.requiresItems ?? {})) {
    if ((geo.storage[itemId] ?? 0) < count) return `нужно на складе: ${registry.item(itemId).name} ×${count}`;
  }
  return null;
}

export function startResearch(geo: GeoState, id: string): GeoState {
  const node = registry.researchNode(id);
  if (!node) return geo;
  if (researchBlocker(geo, node)) return geo;
  const storage = { ...geo.storage };
  for (const [itemId, count] of Object.entries(node.requiresItems ?? {})) {
    storage[itemId] = Math.max(0, (storage[itemId] ?? 0) - count);
  }
  return {
    ...geo,
    money: geo.money - (node.price ?? 0),
    storage,
    research: { id, progress: 0 },
    log: [`Лаборатория начала исследование: ${node.name} (-$${node.price ?? 0}).`, ...geo.log]
  };
}

/** Что мастерская умеет делать: предметы, оружие и броня после исследований. */
export interface ProductionEntry {
  id: string;
  name: string;
  cost: number;
  desc: string;
  requires: string[];
}

export function productionCatalog(_geo?: GeoState): ProductionEntry[] {
  const list: ProductionEntry[] = registry.get().items.map((item) => ({
    id: item.id,
    name: item.name,
    cost: item.cost,
    desc: item.desc,
    requires: item.id === 'satellite' ? ['satellites'] : []
  }));
  for (const weapon of registry.get().weapons) {
    if (weapon.tier === 0) continue;
    list.push({ id: weapon.id, name: weapon.name, cost: weapon.cost, desc: weapon.desc, requires: [weapon.tier >= 3 ? 'plasma_theory' : 'laser_theory'] });
  }
  for (const armor of registry.get().armor) {
    if (armor.tier === 0) continue;
    list.push({ id: armor.id, name: armor.name, cost: armor.cost, desc: armor.desc, requires: ['alien_alloy'] });
  }
  return list.filter((entry) => entry.cost > 0);
}

export function startProduction(geo: GeoState, itemId: string): GeoState {
  const entry = productionCatalog(geo).find((item) => item.id === itemId);
  if (!entry) return geo;
  if (geo.production) return geo;
  if (entry.requires.some((req) => !geo.completedResearch.includes(req))) return geo;
  if (geo.money < entry.cost) return geo;
  return {
    ...geo,
    money: geo.money - entry.cost,
    production: { itemId, progress: 0 },
    log: [`Мастерская начала производство: ${entry.name} (-$${entry.cost}).`, ...geo.log]
  };
}

/** Покупка самолёта. «Мститель» требует изученной навигации НЛО. */
export function buyAircraft(geo: GeoState, modelId: string): GeoState {
  const ship = registry.ship(modelId);
  const cost = (ship as unknown as { cost?: number }).cost ?? 900;
  if (modelId === 'avenger' && !geo.completedResearch.includes('ufo_nav')) return geo;
  if (geo.aircraft.length >= 4) return geo;
  if (geo.money < cost) return geo;
  const index = geo.aircraft.length + 1;
  return {
    ...geo,
    money: geo.money - cost,
    aircraft: [...geo.aircraft, { id: `a-${Date.now()}-${index}`, modelId, name: `${ship.name.split(' ')[0]}-${index}`, ready: true, fuel: 100, hp: 100 }],
    log: [`Ангар принял новый борт: ${ship.name} (-$${cost}).`, ...geo.log]
  };
}

export interface UpgradeDef {
  id: string;
  name: string;
  cost: number;
  requires: string;
  desc: string;
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'upgrade_engine', name: 'Гравитационные двигатели', cost: 700, requires: 'aircraft_engines', desc: 'Скорость и дальность всех бортов +25%.' },
  { id: 'upgrade_cannon', name: 'Авиационные плазмеры', cost: 800, requires: 'aircraft_weapons', desc: 'Урон перехвата ×1.8.' }
];

export function buyUpgrade(geo: GeoState, upgradeId: string): GeoState {
  const def = UPGRADES.find((u) => u.id === upgradeId);
  if (!def || geo.upgrades.includes(upgradeId)) return geo;
  if (!geo.completedResearch.includes(def.requires)) return geo;
  if (geo.money < def.cost) return geo;
  return {
    ...geo,
    money: geo.money - def.cost,
    upgrades: [...geo.upgrades, upgradeId],
    log: [`Установлено улучшение: ${def.name} (-$${def.cost}).`, ...geo.log]
  };
}

/** Выводит собранный спутник из склада на орбиту. */
export function launchSatellite(geo: GeoState): GeoState {
  if ((geo.storage.satellite ?? 0) <= 0) return geo;
  if (geo.satellites.length >= 6) return geo;
  const storage = { ...geo.storage, satellite: Math.max(0, geo.storage.satellite - 1) };
  const region = `${Math.round(geo.base.lat)}°, ${Math.round(geo.base.lon)}°`;
  return {
    ...geo,
    storage,
    satellites: [...geo.satellites, { id: `sat-${geo.satellites.length + 1}`, region }],
    log: [`Спутник выведен на орбиту. Зона радара расширена до ${radarRange(geo) + 9}°.`, ...geo.log]
  };
}

export function availableResearch(geo: GeoState): ResearchNode[] {
  return registry.get().research.filter((node) => {
    if (geo.completedResearch.includes(node.id)) return false;
    return node.requires.every((req) => geo.completedResearch.includes(req));
  });
}

export function hireSoldier(geo: GeoState): GeoState {
  const cost = 150;
  if (geo.money < cost) return geo;
  const soldier = randomSoldier(geo.time + geo.soldiers.length * 13, geo.soldiers.length, geo.completedResearch);
  return {
    ...geo,
    money: geo.money - cost,
    soldiers: [...geo.soldiers, soldier],
    log: [`Принят на службу: ${soldier.name} (-$${cost}).`, ...geo.log]
  };
}

export function updateSoldier(geo: GeoState, soldier: Soldier): GeoState {
  return { ...geo, soldiers: geo.soldiers.map((s) => (s.id === soldier.id ? soldier : s)) };
}

/** Сколько минут боец лечится после эвакуации раненым: двое суток. */
export const INJURY_MINUTES = 2880;

/**
 * Подкрепление из штаба за операцию: учёные и инженеры делятся 50/50.
 * Состав детерминирован (сид от номера миссии), поэтому отчёт и база всегда совпадают.
 */
export function missionPersonnel(geo: GeoState, report: BattleReport): { scientists: number; engineers: number } {
  if (report.outcome !== 'win') return { scientists: 0, engineers: 0 };
  const count = 2 + (report.countryId ? 1 : 0) + (report.losses === 0 ? 1 : 0);
  const rng = makeRng(geo.stats.missions * 7919 + report.kills * 131 + report.turns * 17 + 3);
  let scientists = 0;
  for (let i = 0; i < count; i++) if (rng.next() < 0.5) scientists += 1;
  return { scientists, engineers: count - scientists };
}

export function applyBattleReport(geo: GeoState, report: BattleReport, battleKills: Record<string, number>): GeoState {
  const wounded = new Set(report.wounded ?? []);
  const soldiers = geo.soldiers.map((s) => {
    const kills = battleKills[s.id] ?? 0;
    const missions = s.missions + 1;
    const promoted = applyPromotion({
      ...s,
      missions,
      kills: s.kills + kills,
      stats: { ...s.stats, aim: Math.min(95, s.stats.aim + (report.outcome === 'win' ? 1 : 0)) }
    });
    return wounded.has(s.id) ? { ...promoted, injury: Math.max(promoted.injury ?? 0, INJURY_MINUTES) } : promoted;
  });

  const storage = { ...geo.storage };
  for (const [itemId, count] of Object.entries(report.loot ?? {})) {
    if (count > 0) storage[itemId] = (storage[itemId] ?? 0) + count;
  }

  // Задание страны: победа приносит премию и снижает панику, поражение её поднимает.
  const mission = report.countryId ? countryMission(geo, report.countryId) : null;
  const win = report.outcome === 'win';
  const countries = geo.countries.map((country) => {
    if (!report.countryId || country.id !== report.countryId) {
      // Соседние страны тоже следят за операцией.
      const drift = win ? -2 : 3;
      return { ...country, panic: clamp(country.panic + drift, 0, 100) };
    }
    return {
      ...country,
      missions: country.missions + 1,
      saved: country.saved + (win ? 1 : 0),
      panic: clamp(country.panic + (win ? -(mission?.panicDrop ?? 20) : 22), 0, 100)
    };
  });

  const reward = win && mission ? mission.reward : 0;
  const personnel = report.personnel ?? missionPersonnel(geo, report);

  return {
    ...geo,
    soldiers,
    storage,
    countries,
    scientists: geo.scientists + personnel.scientists,
    engineers: geo.engineers + personnel.engineers,
    money: geo.money + report.salvage + reward,
    ufo: null,
    stats: {
      ...geo.stats,
      missions: geo.stats.missions + 1,
      wins: geo.stats.wins + (report.outcome === 'win' ? 1 : 0),
      losses: geo.stats.losses + (report.outcome === 'lose' ? 1 : 0),
      kills: geo.stats.kills + report.kills
    },
    log: [
      `${report.missionName}: ${win ? 'победа' : 'поражение'}. Убито пришельцев: ${report.kills}, потери: ${report.losses}. Трофеи: $${report.salvage}.`,
      ...(personnel.scientists + personnel.engineers > 0
        ? [`Штаб перевёл в базу: учёных +${personnel.scientists}, инженеров +${personnel.engineers}.`]
        : []),
      ...(mission
        ? [
            win
              ? `${mission.title}: страна благодарна, премия $${mission.reward}, паника снижена.`
              : `${mission.title}: спонсор недоволен, паника выросла.`
          ]
        : []),
      ...geo.log
    ]
  };
}

/** Готовит отряд для боя: живые и не в госпитале, максимум четыре бойца. */
export function squadForMission(geo: GeoState): Soldier[] {
  return geo.soldiers.filter((s) => s.alive && !(s.injury && s.injury > 0)).slice(0, 4);
}
