/** Биомы боя: палитра, погода и плотность объектов для генерации карты и рендера. */
import type { Biome, Weather } from './types';

export interface BiomeDef {
  id: Biome;
  name: string;
  /** Погода, которую показывает брифинг и рисует сцена. */
  weather: Weather;
  /** Насколько погода режет обзор: 0 — чисто, 1 — почти ничего не видно. */
  visibility: number;
  sky: number;
  fog: number;
  fogDensity: number;
  sun: number;
  sunIntensity: number;
  /** Тонировка материалов земли: текстура уже цветная, тон задаёт биом. */
  tint: Record<string, number>;
  /** Плотность объектов на 100×100: деревья, камни, ящики, бочки. */
  trees: number;
  rocks: number;
  crates: number;
  barrels: number;
  /** Есть ли дорога через карту. */
  road: boolean;
  /** Есть ли обломки НЛО: в интерьере корабля их нет. */
  wreck: boolean;
  /** Амплитуда рельефа: 1 — обычная, 2 — дюны, 0 — ровно. */
  relief: number;
  /** Что писать в HUD под названием миссии. */
  note: string;
}

export const BIOMES: Record<Biome, BiomeDef> = {
  forest: {
    id: 'forest',
    name: 'Лесополоса',
    weather: 'fog',
    visibility: 0.1,
    sky: 0x0a151b,
    fog: 0x0e1c22,
    fogDensity: 0.008,
    sun: 0xfff0d4,
    sunIntensity: 3.8,
    tint: { grass: 0xffffff, dirt: 0xffffff, road: 0xffffff, floor: 0xffffff, metal: 0xffffff, concrete: 0xffffff },
    trees: 420,
    rocks: 30,
    crates: 12,
    barrels: 8,
    road: true,
    wreck: true,
    relief: 1,
    note: 'туман в низинах'
  },
  desert: {
    id: 'desert',
    name: 'Пустыня',
    weather: 'dust',
    visibility: 0.3,
    sky: 0x2a1d12,
    fog: 0x3a2a1a,
    fogDensity: 0.014,
    sun: 0xffd7a0,
    sunIntensity: 4.4,
    tint: { sand: 0xffffff, dirt: 0xe8d3b0, road: 0xd8c0a0, floor: 0xffffff, metal: 0xffffff, concrete: 0xffffff },
    trees: 20,
    rocks: 90,
    crates: 8,
    barrels: 6,
    road: true,
    wreck: true,
    relief: 2,
    note: 'пыльная буря, обзор −30 %'
  },
  city: {
    id: 'city',
    name: 'Город',
    weather: 'rain',
    visibility: 0.15,
    sky: 0x0b1016,
    fog: 0x121b22,
    fogDensity: 0.01,
    sun: 0xcfd8e4,
    sunIntensity: 2.6,
    tint: { grass: 0xd8dde2, dirt: 0xd8dde2, road: 0xffffff, floor: 0xffffff, metal: 0xffffff, concrete: 0xffffff },
    trees: 40,
    rocks: 10,
    crates: 40,
    barrels: 18,
    road: true,
    wreck: true,
    relief: 0,
    note: 'ночь, мокрый асфальт'
  },
  arctic: {
    id: 'arctic',
    name: 'Арктика',
    weather: 'snow',
    visibility: 0.2,
    sky: 0x0d1a24,
    fog: 0x1b2f3a,
    fogDensity: 0.011,
    sun: 0xd8ecff,
    sunIntensity: 2.6,
    tint: { snow: 0xe4eef5, floor: 0xcfe6f4, dirt: 0xc8d8e4, road: 0xc8d8e4, metal: 0xffffff, concrete: 0xffffff },
    trees: 10,
    rocks: 50,
    crates: 10,
    barrels: 6,
    road: false,
    wreck: true,
    relief: 1,
    note: 'метель, лёд скользит'
  },
  port: {
    id: 'port',
    name: 'Промышленный порт',
    weather: 'clear',
    visibility: 0,
    sky: 0x0c1418,
    fog: 0x101a20,
    fogDensity: 0.007,
    sun: 0xffe2b8,
    sunIntensity: 3.4,
    tint: { dirt: 0xcfcfcf, floor: 0xffffff, metal: 0xffffff, road: 0xffffff, grass: 0xc8ccc0, concrete: 0xf0f0f0 },
    trees: 12,
    rocks: 20,
    crates: 90,
    barrels: 50,
    road: true,
    wreck: true,
    relief: 0,
    note: 'контейнеры и цистерны'
  },
  ufo: {
    id: 'ufo',
    name: 'Интерьер НЛО',
    weather: 'clear',
    visibility: 0,
    sky: 0x070c10,
    fog: 0x0a1418,
    fogDensity: 0.012,
    sun: 0x9fd8ff,
    sunIntensity: 2.2,
    tint: { metal: 0xffffff, floor: 0xffffff, dirt: 0x9aa8b0, road: 0x9aa8b0, grass: 0x9aa8b0, concrete: 0x9aa8b0 },
    trees: 0,
    rocks: 0,
    crates: 26,
    barrels: 14,
    road: false,
    wreck: false,
    relief: 0,
    note: 'металл, энергощиты и двери'
  }
};

export const BIOME_ORDER: Biome[] = ['forest', 'desert', 'city', 'arctic', 'port', 'ufo'];

/** Биом миссии: чередуется по номеру операции, но детерминирован по seed. */
export function biomeForMission(seed: number, missionIndex: number): Biome {
  const offset = Math.abs(Math.floor(seed + missionIndex)) % BIOME_ORDER.length;
  return BIOME_ORDER[offset];
}

/** Насколько погода режет обзор: используется в LOS и в подсказке брифинга. */
export const visibilityPenalty = (biome: Biome | undefined): number => (biome ? BIOMES[biome].visibility : 0);

/** Названия погоды для интерфейса. */
export const WEATHER_NAMES: Record<Weather, string> = {
  clear: 'ясно',
  fog: 'туман',
  rain: 'дождь',
  snow: 'снег',
  dust: 'пыльная буря'
};
