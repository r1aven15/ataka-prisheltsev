/** Стратегический слой: время, экономика, радар, перехват, исследования, бойцы. */
import { makeRng } from './rng';
import { registry } from './registry';
import { autoEquip } from './loadout';
import type { BattleReport, GeoState, ResearchNode, Soldier, UfoContact } from './types';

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

const RANKS = ['рядовой', 'ефрейтор', 'сержант', 'лейтенант', 'капитан'];

export function randomSoldier(seed: number, index: number, completed: string[] = []): Soldier {
  const rng = makeRng(seed + index * 7919);
  const person = NAMES[index % NAMES.length];
  const soldier: Soldier = {
    id: `s-${index + 1}`,
    name: person.name,
    rank: 'рядовой',
    stats: {
      hp: 28 + rng.int(10),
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
    storage: { rifle: 6, grenade: 8, medkit: 4, magazine: 10 },
    ufo: null,
    interceptor: { ready: true, fuel: 100, hp: 100 },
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

/** Радар ловит НЛО в радиусе 22° по большой окружности. */
export const inRadarRange = (geo: GeoState, ufo: UfoContact): boolean => {
  const dLat = ufo.lat - geo.base.lat;
  const dLon = (ufo.lon - geo.base.lon) * Math.cos((geo.base.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLon) < 22;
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
    interceptor: { ...geo.interceptor }
  };
  const before = Math.floor(next.time / 1440);
  next.time += minutes;
  const after = Math.floor(next.time / 1440);

  // Финансирование раз в сутки.
  if (after > before) {
    const funding = 160 + next.scientists * 4 + next.engineers * 2;
    next.money += funding;
    next.log.unshift(`Отчёт за сутки: финансирование +$${funding}.`);
  }

  // Исследования.
  if (next.research) {
    const node = registry.researchNode(next.research.id);
    if (node) {
      next.research = { ...next.research, progress: next.research.progress + (next.scientists * minutes) / 60 };
      if (next.research.progress >= node.cost) {
        next.completedResearch = [...next.completedResearch, node.id];
        next.log.unshift(`Исследование завершено: ${node.name}. ${node.unlocks.length ? 'Открыт доступ к новому снаряжению.' : ''}`);
        next.research = null;
      }
    }
  }

  // Производство.
  if (next.production) {
    const item = registry.item(next.production.itemId);
    next.production = { ...next.production, progress: next.production.progress + (next.engineers * minutes) / 90 };
    if (next.production.progress >= 60) {
      next.storage = { ...next.storage, [item.id]: (next.storage[item.id] ?? 0) + 1 };
      next.log.unshift(`Мастерская выпустила: ${item.name}.`);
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

  // Топливо перехватчика.
  if (!next.interceptor.ready) {
    next.interceptor.fuel = Math.min(100, next.interceptor.fuel + minutes * 0.5);
    if (next.interceptor.fuel >= 100) next.interceptor.ready = true;
  }

  return next;
}

export interface InterceptResult {
  geo: GeoState;
  success: boolean;
  text: string;
}

export function launchIntercept(geo: GeoState, seed = 1): InterceptResult {
  if (!geo.ufo || geo.ufo.crashed) return { geo, success: false, text: 'Цели нет: перехватывать нечего.' };
  if (!geo.interceptor.ready) return { geo, success: false, text: 'Перехватчик не готов: дозаправка.' };

  const ship = registry.ship(geo.completedResearch.includes('ufo_nav') ? 'avenger' : 'interceptor');
  const rng = makeRng(seed + geo.time * 7 + Math.round(geo.ufo.lat * 3));
  const ufo = { ...geo.ufo };
  const interceptor = { ...geo.interceptor, ready: false, fuel: 0 };

  const rounds = 3;
  let ufoDamage = 0;
  for (let i = 0; i < rounds; i++) {
    if (rng.chance(70)) ufoDamage += ship.damage * rng.range(0.7, 1.2);
    if (rng.chance(35)) interceptor.hp = Math.max(10, interceptor.hp - Math.round(ufo.hp * 0.05));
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
      interceptor,
      log: [`Воздушный бой: ${ship.name} нанёс ${Math.round(ufoDamage)} урона, НЛО ушло.`, ...geo.log]
    },
    success: false,
    text: `НЛО выдержало бой (${Math.round(ufoDamage)} урона) и ушло на форсаже.`
  };
}

export function startResearch(geo: GeoState, id: string): GeoState {
  const node = registry.researchNode(id);
  if (!node) return geo;
  if (geo.completedResearch.includes(id)) return geo;
  if (!node.requires.every((req) => geo.completedResearch.includes(req))) return geo;
  return {
    ...geo,
    research: { id, progress: 0 },
    log: [`Лаборатория начала исследование: ${node.name}.`, ...geo.log]
  };
}

export function startProduction(geo: GeoState, itemId: string): GeoState {
  const item = registry.item(itemId);
  if (geo.money < item.cost) return geo;
  return {
    ...geo,
    money: geo.money - item.cost,
    production: { itemId, progress: 0 },
    log: [`Мастерская начала производство: ${item.name}.`, ...geo.log]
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

export function applyBattleReport(geo: GeoState, report: BattleReport, battleKills: Record<string, number>): GeoState {
  const soldiers = geo.soldiers.map((s) => {
    const kills = battleKills[s.id] ?? 0;
    const missions = s.missions + 1;
    const rankIndex = Math.min(RANKS.length - 1, Math.floor((s.kills + kills) / 3));
    return {
      ...s,
      missions,
      kills: s.kills + kills,
      rank: RANKS[rankIndex],
      stats: { ...s.stats, aim: Math.min(95, s.stats.aim + (report.outcome === 'win' ? 1 : 0)) }
    };
  });

  return {
    ...geo,
    soldiers,
    money: geo.money + report.salvage,
    ufo: null,
    stats: {
      ...geo.stats,
      missions: geo.stats.missions + 1,
      wins: geo.stats.wins + (report.outcome === 'win' ? 1 : 0),
      losses: geo.stats.losses + (report.outcome === 'lose' ? 1 : 0),
      kills: geo.stats.kills + report.kills
    },
    log: [
      `${report.missionName}: ${report.outcome === 'win' ? 'победа' : 'поражение'}. Убито пришельцев: ${report.kills}, потери: ${report.losses}. Трофеи: $${report.salvage}.`,
      ...geo.log
    ]
  };
}

/** Готовит отряд для боя: только живые, максимум четыре бойца. */
export function squadForMission(geo: GeoState): Soldier[] {
  return geo.soldiers.filter((s) => s.alive).slice(0, 4);
}
