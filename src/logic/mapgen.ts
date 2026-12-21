/** Процедурная генерация карты боя: биом, рельеф, дорога, обломки НЛО, объекты. */
import { BIOMES } from './biomes';
import { idx, isWalkable, tileAt } from './grid';
import { makeRng, type Rng } from './rng';
import type { Biome, GameMap, GroundKind, PickupKind, Tile } from './types';

const MISSION_NAMES: Record<Biome, string[]> = {
  forest: ['Обломки НЛО: сектор «Север»', 'Аварийная посадка: лесополоса', 'Сбитый разведчик: поле у базы'],
  desert: ['Падение в пустыне: квадрат 12', 'Пыльная буря: караванный путь'],
  city: ['Посадка в пригороде: шоссе 12', 'Ночной рейд: квартал «Запад»'],
  arctic: ['Сбитый зонд: арктическая станция', 'Метель: полярный сектор'],
  port: ['Порт: контейнерный терминал', 'Аварийная посадка: причал 4'],
  ufo: ['Внутри НЛО: штурм коридоров', 'Флагман: палуба ядра']
};

/** Сглаженный шум: сумма нескольких октав хеш-функции. */
function noise2(x: number, y: number, seed: number): number {
  const h = (ix: number, iy: number) => {
    let n = ix * 374761393 + iy * 668265263 + seed * 1442695040;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const a = h(x0, y0);
  const b = h(x0 + 1, y0);
  const c = h(x0, y0 + 1);
  const d = h(x0 + 1, y0 + 1);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

const emptyTile = (ground: GroundKind = 'grass'): Tile => ({
  ground,
  height: 0,
  object: null,
  objHp: 0,
  cover: 0
});

const OBJECT_HP: Record<string, number> = {
  crate: 24,
  barrel: 18,
  tree: 0,
  rock: 0,
  wall: 0,
  'ufo-wall': 0,
  debris: 0
};

function place(map: GameMap, x: number, y: number, object: Tile['object']) {
  const tile = tileAt(map, x, y);
  if (!tile) return;
  tile.object = object;
  tile.objHp = object ? (OBJECT_HP[object] ?? 0) : 0;
}

function clearAt(map: GameMap, x: number, y: number) {
  const tile = tileAt(map, x, y);
  if (!tile) return;
  tile.object = null;
  tile.objHp = 0;
  tile.height = 0;
}

function isFree(map: GameMap, x: number, y: number): boolean {
  return isWalkable(map, x, y) && !tileAt(map, x, y)!.object;
}

export interface MapOptions {
  w?: number;
  h?: number;
  seed?: number;
  missionName?: string;
  /** Биом: по умолчанию лес, чтобы старые тесты и сохранения вели себя как раньше. */
  biome?: Biome;
}

/** Размер поля боя по умолчанию: большая карта с туманом войны. */
export const DEFAULT_MAP_W = 100;
export const DEFAULT_MAP_H = 100;

/** Основная и вторичная поверхность биома: от неё зависит цвет и текстура земли. */
function surfaces(biome: Biome): { primary: GroundKind; secondary: GroundKind; patch: number } {
  switch (biome) {
    case 'desert':
      return { primary: 'sand', secondary: 'dirt', patch: 0.32 };
    case 'arctic':
      return { primary: 'snow', secondary: 'snow', patch: 0 };
    case 'city':
      return { primary: 'concrete', secondary: 'concrete', patch: 0 };
    case 'port':
      return { primary: 'concrete', secondary: 'floor', patch: 0.2 };
    case 'ufo':
      return { primary: 'metal', secondary: 'floor', patch: 0.25 };
    default:
      return { primary: 'grass', secondary: 'dirt', patch: 0.14 };
  }
}

export function generateMap(options: MapOptions = {}): GameMap {
  const w = options.w ?? DEFAULT_MAP_W;
  const h = options.h ?? DEFAULT_MAP_H;
  const seed = options.seed ?? 1;
  const biome = options.biome ?? 'forest';
  const profile = BIOMES[biome];
  const rng = makeRng(seed);
  const tiles: Tile[] = [];
  const { primary, secondary, patch } = surfaces(biome);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = noise2(x * 0.11, y * 0.11, seed) * 0.75 + noise2(x * 0.3, y * 0.3, seed + 7) * 0.25;
      const relief = profile.relief;
      const height = relief === 0 ? 0 : n > 0.84 ? Math.round(2 * relief) : n > 0.71 ? Math.round(1 * relief) : 0;
      const ground = noise2(x * 0.19 + 11, y * 0.19 + 3, seed + 31) < patch ? secondary : primary;
      tiles.push({ ...emptyTile(ground), height });
    }
  }

  const map: GameMap = {
    w,
    h,
    tiles,
    spawn: [],
    alienSpawn: [],
    pickups: [],
    missionName: options.missionName ?? MISSION_NAMES[biome][Math.abs(seed) % MISSION_NAMES[biome].length],
    biome,
    weather: profile.weather
  };

  // Высадка — юго-западный угол, обломки — в 30–35 клетках по диагонали.
  const spawnX = Math.round(w * 0.05) + 1;
  const spawnY = h - Math.round(h * 0.09);
  const ufoX = spawnX + Math.round(w * 0.26);
  const ufoY = spawnY - Math.round(h * 0.24);
  const roadY = Math.round((spawnY + ufoY) / 2);

  // Дорога с плавным изгибом: три клетки в ширину.
  if (profile.road) {
    for (let x = 0; x < w; x++) {
      const centerY = Math.round(roadY + Math.sin(x * 0.14 + seed) * 3);
      for (let dy = -1; dy <= 1; dy++) {
        const tile = tileAt(map, x, centerY + dy);
        if (!tile) continue;
        tile.ground = 'road';
        tile.height = 0;
        tile.object = null;
      }
    }
  }

  // Городская сетка кварталов: поперечные улицы каждые 16 клеток.
  if (biome === 'city') {
    for (let x = 8; x < w; x += 16) {
      for (let y = 0; y < h; y++) {
        const tile = tileAt(map, x, y);
        if (!tile) continue;
        tile.ground = 'road';
        tile.height = 0;
        tile.object = null;
      }
    }
    for (let y = 8; y < h; y += 16) {
      for (let x = 0; x < w; x++) {
        const tile = tileAt(map, x, y);
        if (!tile) continue;
        tile.ground = 'road';
        tile.height = 0;
        tile.object = null;
      }
    }
  }

  // Обломки НЛО: металлический пол, кольцо корпуса с проходом.
  if (profile.wreck) {
    for (let y = Math.max(0, ufoY - 6); y <= Math.min(h - 1, ufoY + 6); y++) {
      for (let x = Math.max(0, ufoX - 6); x <= Math.min(w - 1, ufoX + 6); x++) {
        const d = Math.hypot(x - ufoX, y - ufoY);
        const tile = tileAt(map, x, y);
        if (!tile) continue;
        if (d <= 3.2) {
          tile.ground = 'metal';
          tile.height = 0;
          tile.object = null;
        } else if (d <= 4.1) {
          tile.ground = 'floor';
          tile.height = 0;
        }
      }
    }
    for (let a = 0; a < 360; a += 12) {
      const rad = (a * Math.PI) / 180;
      const x = Math.round(ufoX + Math.cos(rad) * 3.6);
      const y = Math.round(ufoY + Math.sin(rad) * 3.6);
      if (a > 30 && a < 215) continue;
      place(map, x, y, 'ufo-wall');
    }
    place(map, ufoX - 1, ufoY - 1, 'crate');
    place(map, ufoX + 2, ufoY + 1, 'barrel');
    place(map, ufoX + 1, ufoY - 2, 'crate');
  }

  // Интерьер НЛО: большой металлический диск, кольцо корпуса и внутренние переборки.
  if (biome === 'ufo') {
    const radius = Math.min(14, Math.round(w * 0.14));
    for (let y = Math.max(0, ufoY - radius - 2); y <= Math.min(h - 1, ufoY + radius + 2); y++) {
      for (let x = Math.max(0, ufoX - radius - 2); x <= Math.min(w - 1, ufoX + radius + 2); x++) {
        const d = Math.hypot(x - ufoX, y - ufoY);
        const tile = tileAt(map, x, y);
        if (!tile) continue;
        if (d <= radius) {
          tile.ground = d < radius * 0.4 ? 'metal' : 'floor';
          tile.height = 0;
          tile.object = null;
        }
      }
    }
    for (let a = 0; a < 360; a += 6) {
      const rad = (a * Math.PI) / 180;
      const x = Math.round(ufoX + Math.cos(rad) * radius);
      const y = Math.round(ufoY + Math.sin(rad) * radius);
      // Проход в корпусе: без него отряд не попадёт внутрь.
      if (a > 70 && a < 110) continue;
      place(map, x, y, 'ufo-wall');
    }
    for (let i = 0; i < 8; i++) {
      const rad = (i / 8) * Math.PI * 2;
      const x = Math.round(ufoX + Math.cos(rad) * radius * 0.55);
      const y = Math.round(ufoY + Math.sin(rad) * radius * 0.55);
      place(map, x, y, 'wall');
    }
    place(map, ufoX, ufoY, 'barrel');
    place(map, ufoX + 2, ufoY + 2, 'crate');
  }

  // Городские постройки: прямоугольники стен с проёмом и полом внутри.
  if (biome === 'city') {
    for (let i = 0; i < 14; i++) {
      const bw = rng.int(5) + 4;
      const bh = rng.int(4) + 4;
      const bx = rng.int(w - bw - 4) + 2;
      const by = rng.int(h - bh - 4) + 2;
      if (Math.hypot(bx + bw / 2 - ufoX, by + bh / 2 - ufoY) < 10) continue;
      if (Math.abs(by + bh / 2 - roadY) < 5) continue;
      if (bx < spawnX + 8 && by > spawnY - 8) continue;
      const doorX = bx + Math.floor(bw / 2);
      for (let x = bx; x <= bx + bw; x++) {
        for (let y = by; y <= by + bh; y++) {
          const tile = tileAt(map, x, y);
          if (!tile) continue;
          if (x === bx || x === bx + bw || y === by || y === by + bh) {
            const isDoor =
              (x === doorX && (y === by || y === by + bh)) || (y === by + Math.floor(bh / 2) && (x === bx || x === bx + bw));
            if (!isDoor) place(map, x, y, 'wall');
          } else {
            tile.ground = 'floor';
            tile.height = 0;
            tile.object = null;
          }
        }
      }
      place(map, bx + 1, by + 1, 'crate');
    }
  }

  // Арктика: пятна льда среди снега, они дают контраст и скользкие участки.
  if (biome === 'arctic') {
    for (let i = 0; i < 9; i++) {
      const cx = rng.int(w);
      const cy = rng.int(h);
      const r = rng.range(2, 5);
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++) {
        for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++) {
          if (Math.hypot(x - cx, y - cy) > r) continue;
          const tile = tileAt(map, x, y);
          if (!tile || tile.object) continue;
          tile.ground = 'floor';
          tile.height = 0;
        }
      }
    }
  }

  // Порт: ряды контейнеров вдоль дороги и у причала.
  if (biome === 'port') {
    for (let i = 0; i < 90; i++) {
      const x = rng.int(w);
      const y = rng.int(h);
      if (!isFree(map, x, y)) continue;
      if (Math.abs(y - roadY) < 3) continue;
      if (Math.hypot(x - ufoX, y - ufoY) < 7) continue;
      if (x < spawnX + 6 && y > spawnY - 6) continue;
      place(map, x, y, i % 5 === 0 ? 'barrel' : 'crate');
    }
  }

  // Растительность и камни по плотности биома.
  const area = (w * h) / (DEFAULT_MAP_W * DEFAULT_MAP_H);
  const treeTarget = Math.round(profile.trees * area);
  let trees = 0;
  for (let attempt = 0; attempt < treeTarget * 12 && trees < treeTarget; attempt++) {
    const x = rng.int(w);
    const y = rng.int(h);
    const tile = tileAt(map, x, y);
    if (!tile || tile.object) continue;
    if (tile.ground !== primary && tile.ground !== 'grass' && tile.ground !== 'snow') continue;
    if (Math.hypot(x - ufoX, y - ufoY) < 7) continue;
    if (Math.abs(y - roadY) < 4) continue;
    if (x < spawnX + 6 && y > spawnY - 6) continue;
    if (!isFree(map, x, y)) continue;
    place(map, x, y, 'tree');
    trees++;
  }

  const rockTarget = Math.round(profile.rocks * area);
  for (let i = 0; i < rockTarget; i++) {
    const x = rng.int(w);
    const y = rng.int(h);
    if (!isFree(map, x, y)) continue;
    const tile = tileAt(map, x, y)!;
    if (tile.ground === 'road') continue;
    place(map, x, y, 'rock');
  }

  for (let i = 0; i < Math.round(profile.crates * area); i++) {
    const x = rng.int(w);
    const y = rng.int(h);
    if (!isFree(map, x, y)) continue;
    if (tileAt(map, x, y)!.ground === 'road') continue;
    place(map, x, y, 'crate');
  }
  for (let i = 0; i < Math.round(profile.barrels * area); i++) {
    const x = rng.int(w);
    const y = rng.int(h);
    if (!isFree(map, x, y)) continue;
    if (tileAt(map, x, y)!.ground === 'road') continue;
    place(map, x, y, 'barrel');
  }

  // Обломки вокруг места падения.
  if (profile.wreck) {
    for (let a = 0; a < 360; a += 24) {
      const rad = (a * Math.PI) / 180;
      const x = Math.round(ufoX + Math.cos(rad) * rng.range(5, 8));
      const y = Math.round(ufoY + Math.sin(rad) * rng.range(5, 8));
      const tile = tileAt(map, x, y);
      if (!tile || tile.object || tile.ground === 'road') continue;
      tile.ground = 'dirt';
      tile.object = 'debris';
      tile.objHp = 0;
    }
  }

  // Точки высадки отряда.
  const spawnCandidates = [
    { x: spawnX, y: spawnY },
    { x: spawnX, y: spawnY + 2 },
    { x: spawnX + 2, y: spawnY + 1 },
    { x: spawnX - 1, y: spawnY - 2 },
    { x: spawnX + 3, y: spawnY - 1 },
    { x: spawnX + 1, y: spawnY - 3 }
  ];
  for (const point of spawnCandidates) {
    const tile = tileAt(map, point.x, point.y);
    if (!tile) continue;
    tile.object = null;
    tile.height = 0;
    if (tile.ground !== 'road') tile.ground = 'dirt';
    map.spawn.push(point);
  }

  // Пришельцы: у обломков, внутри НЛО и патрули в глубине карты.
  const alienCandidates =
    biome === 'ufo'
      ? [
          { x: ufoX - 3, y: ufoY + 1 },
          { x: ufoX + 3, y: ufoY - 1 },
          { x: ufoX, y: ufoY + 4 },
          { x: ufoX + 4, y: ufoY + 4 },
          { x: ufoX - 4, y: ufoY - 3 },
          { x: ufoX + 1, y: ufoY - 5 },
          { x: ufoX - 6, y: ufoY + 5 }
        ]
      : [
          { x: ufoX - 5, y: ufoY + 2 },
          { x: ufoX + 5, y: ufoY - 1 },
          { x: ufoX - 1, y: ufoY + 6 },
          { x: ufoX + 4, y: ufoY + 4 },
          { x: ufoX - 6, y: ufoY - 2 },
          { x: spawnX + Math.round(w * 0.42), y: spawnY - Math.round(h * 0.3) },
          { x: spawnX + Math.round(w * 0.3), y: spawnY - Math.round(h * 0.06) }
        ];
  for (const point of alienCandidates) {
    const tile = tileAt(map, point.x, point.y);
    if (!tile) continue;
    tile.object = null;
    tile.height = 0;
    map.alienSpawn.push(point);
  }

  // Артефакты вдоль маршрута к обломкам и вокруг них.
  const pickupKinds: PickupKind[] = ['stim', 'alloy', 'adrenaline', 'elerium', 'focus', 'medkit', 'alloy', 'stim', 'elerium', 'alloy'];
  pickupKinds.forEach((kind, index) => {
    const t = (index + 1) / (pickupKinds.length + 1);
    let x = Math.round(spawnX + (ufoX - spawnX) * t + rng.range(-4, 4));
    let y = Math.round(spawnY + (ufoY - spawnY) * t + rng.range(-4, 4));
    if (index >= 7) {
      const rad = rng.range(0, Math.PI * 2);
      x = Math.round(ufoX + Math.cos(rad) * rng.range(6, 9));
      y = Math.round(ufoY + Math.sin(rad) * rng.range(6, 9));
    }
    const tile = tileAt(map, x, y);
    if (!tile) return;
    tile.object = null;
    tile.height = 0;
    if (map.spawn.some((p) => p.x === x && p.y === y)) return;
    map.pickups.push({ x, y, kind });
  });

  // Гарантируем, что клетки высадки проходимы.
  for (const p of map.spawn) clearAt(map, p.x, p.y);

  // Связность: если враг или артефакт отрезан, пробиваем коридор от высадки.
  const start = map.spawn[0];
  if (start) {
    for (const target of [...map.alienSpawn, ...map.pickups]) {
      if (!isWalkable(map, target.x, target.y)) clearAt(map, target.x, target.y);
      if (!reachableFrom(map, start).has(idx(map, target.x, target.y))) carve(map, start, target);
    }
  }

  return map;
}

/** BFS по проходимым клеткам: используется для проверки связности карты. */
export function reachableFrom(map: GameMap, start: { x: number; y: number }): Set<number> {
  const seen = new Set<number>();
  if (!isWalkable(map, start.x, start.y)) return seen;
  const queue: { x: number; y: number }[] = [start];
  seen.add(idx(map, start.x, start.y));
  while (queue.length) {
    const point = queue.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const x = point.x + dx;
      const y = point.y + dy;
      if (!isWalkable(map, x, y)) continue;
      const key = idx(map, x, y);
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ x, y });
    }
  }
  return seen;
}

/** Пробивает прямой коридор между точками: стены и объекты убираются. */
function carve(map: GameMap, from: { x: number; y: number }, to: { x: number; y: number }) {
  let x = from.x;
  let y = from.y;
  const dx = Math.abs(to.x - x);
  const dy = Math.abs(to.y - y);
  const sx = x < to.x ? 1 : -1;
  const sy = y < to.y ? 1 : -1;
  let err = dx - dy;
  let guard = 0;
  while ((x !== to.x || y !== to.y) && guard++ < map.w * map.h) {
    clearAt(map, x, y);
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
  clearAt(map, to.x, to.y);
}

/** Ставит огонь на клетке (используется взрывами). */
export function ignite(map: GameMap, x: number, y: number, turns = 2) {
  const i = idx(map, x, y);
  return { x, y, turns, i };
}

export type { Rng };
