/** Процедурная генерация карты боя: рельеф, дорога, обломки НЛО, растительность. */
import { idx, isWalkable, tileAt } from './grid';
import { makeRng, type Rng } from './rng';
import type { GameMap, GroundKind, PickupKind, Tile } from './types';

const MISSION_NAMES = [
  'Обломки НЛО: сектор «Север»',
  'Аварийная посадка: лесополоса',
  'Посадка в пригороде: шоссе 12',
  'Сбитый разведчик: поле у базы'
];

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

function isFree(map: GameMap, x: number, y: number): boolean {
  return isWalkable(map, x, y) && !tileAt(map, x, y)!.object;
}

export interface MapOptions {
  w?: number;
  h?: number;
  seed?: number;
  missionName?: string;
}

/** Размер поля боя по умолчанию: большая карта с туманом войны. */
export const DEFAULT_MAP_W = 100;
export const DEFAULT_MAP_H = 100;

export function generateMap(options: MapOptions = {}): GameMap {
  const w = options.w ?? DEFAULT_MAP_W;
  const h = options.h ?? DEFAULT_MAP_H;
  const seed = options.seed ?? 1;
  const rng = makeRng(seed);
  const tiles: Tile[] = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = noise2(x * 0.11, y * 0.11, seed) * 0.75 + noise2(x * 0.3, y * 0.3, seed + 7) * 0.25;
      const height = n > 0.84 ? 2 : n > 0.71 ? 1 : 0;
      tiles.push({ ...emptyTile(height === 0 ? 'grass' : 'dirt'), height });
    }
  }

  const map: GameMap = {
    w,
    h,
    tiles,
    spawn: [],
    alienSpawn: [],
    pickups: [],
    missionName: options.missionName ?? MISSION_NAMES[Math.abs(seed) % MISSION_NAMES.length]
  };

  // Высадка — юго-западный угол, обломки — в 30–35 клетках по диагонали.
  const spawnX = Math.round(w * 0.05) + 1;
  const spawnY = h - Math.round(h * 0.09);
  const ufoX = spawnX + Math.round(w * 0.26);
  const ufoY = spawnY - Math.round(h * 0.24);
  const roadY = Math.round((spawnY + ufoY) / 2);

  // Дорога с плавным изгибом: три клетки в ширину.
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

  // Обломки НЛО: металлический пол, кольцо корпуса с проходом.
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

  // Растительность: кластеры деревьев вдали от дороги, НЛО и высадки.
  const treeTarget = Math.round((w * h) / 22);
  let trees = 0;
  for (let attempt = 0; attempt < treeTarget * 12 && trees < treeTarget; attempt++) {
    const x = rng.int(w);
    const y = rng.int(h);
    const tile = tileAt(map, x, y);
    if (!tile || tile.ground !== 'grass' || tile.object) continue;
    if (Math.hypot(x - ufoX, y - ufoY) < 7) continue;
    if (Math.abs(y - roadY) < 4) continue;
    if (x < spawnX + 6 && y > spawnY - 6) continue;
    if (!isFree(map, x, y)) continue;
    place(map, x, y, 'tree');
    trees++;
  }

  // Камни и техника.
  for (let i = 0; i < Math.round((w * h) / 90); i++) {
    const x = rng.int(w);
    const y = rng.int(h);
    if (!isFree(map, x, y)) continue;
    const tile = tileAt(map, x, y)!;
    if (tile.ground === 'road') continue;
    place(map, x, y, i % 3 === 0 ? 'rock' : i % 3 === 1 ? 'crate' : 'barrel');
  }

  // Обломки вокруг места падения.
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

  // Пришельцы: у обломков и патрули в глубине карты.
  const alienCandidates = [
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
  for (const p of map.spawn) {
    const tile = tileAt(map, p.x, p.y);
    if (tile) {
      tile.object = null;
      tile.height = 0;
    }
  }

  return map;
}

/** Ставит огонь на клетке (используется взрывами). */
export function ignite(map: GameMap, x: number, y: number, turns = 2) {
  const i = idx(map, x, y);
  return { x, y, turns, i };
}

export type { Rng };
