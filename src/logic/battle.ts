/** Правила пошагового боя: движение, стрельба, реакция, ИИ пришельцев. */
import { classById, explosiveMultiplier, healMultiplier } from './classes';
import { coverAt, distance, idx, isBlocking, isWalkable, tileAt } from './grid';
import { canSee, computeVisibility, hasLineOfSight } from './los';
import { generateMap } from './mapgen';
import { createObjective, objectiveComplete, refreshObjective } from './missions';
import { pathTo, reachable, type PathPoint, type ReachMap } from './pathfinding';
import { makeRng } from './rng';
import { registry } from './registry';
import type {
  BattleState,
  Biome,
  BattleUnit,
  GameMap,
  MissionType,
  PickupKind,
  ShotResult,
  Soldier,
  Tile
} from './types';

const MAX_LOG = 60;

/** Ходов на реанимацию: раненый боец не погибает сразу. */
export const BLEED_OUT_TURNS = 5;
/** Реанимация аптечкой стоит четверти хода. */
export const REVIVE_TU = 25;
/** Ракета: стоимость залпа и радиус взрыва. */
export const ROCKET_TU = 38;
export const ROCKET_RADIUS = 2;
/**
 * Стан-луч: бьёт на 5 клеток, стоит 30 TU и выключает пришельца на 5 его ходов.
 * Живой оглушённый пришелец после победы уезжает в «Содержание» — его можно допросить.
 */
export const STUN_RANGE = 5;
export const STUN_TU = 30;
export const STUN_TURNS = 5;
/**
 * Наблюдение стоит 30% TU, а не полный выстрел: его хватает даже после движения,
 * иначе «половина хода» уходила на перемещение без возможности прикрыть сектор.
 */
export const overwatchCost = (unit: BattleUnit): number => Math.max(8, Math.round(unit.maxTu * 0.3));

function log(state: BattleState, text: string) {
  state.log.unshift(text);
  if (state.log.length > MAX_LOG) state.log.pop();
}

export interface BattleOptions {
  seed: number;
  soldiers: Soldier[];
  alienIds: string[];
  map?: GameMap;
  missionName?: string;
  /**
   * Уровень угрозы (0 — первый месяц, 2 — середина игры, 5 — развитая база).
   * Пришельцы слабее в начале и злее к финалу: меткость, реакция, здоровье и собранность ИИ.
   */
  threat?: number;
  /** «Ксенобиология»: усиленные стимуляторы в аптечке лечат больше. */
  medkitHeal?: number;
  /** «Пси-лаборатория»: пси-удар Серых вдвое слабее по морали. */
  psiShield?: boolean;
  /** Исследования подготовки: прибавка HP/TU/меткости/реакции всем бойцам отряда. */
  rosterBonus?: { hp?: number; tu?: number; aim?: number; reaction?: number };
  /** «Резонатор стан-луча»: дальность, шанс и длительность оглушения. */
  stun?: { range?: number; chance?: number; turns?: number };
  /** Биом карты: лес, пустыня, город, арктика, порт или интерьер НЛО. */
  biome?: Biome;
  /** Цель операции: зачистка, сбор, захват, оборона, взлом, спасение, эскорт или командир. */
  missionType?: MissionType;
}

/** Угроза, при которой пришельцы воюют «как есть», без поправок. */
export const BASE_THREAT = 2;

/** Потеря морали от пси-удара Серого без пси-защиты. */
export const PSI_MORALE_LOSS = 18;

/** Точка высадки сверх штатных: ближайшая свободная клетка у последней из них. */
function overflowSpawn(map: GameMap, taken: Set<string>): { x: number; y: number } {
  const origin = map.spawn[map.spawn.length - 1] ?? { x: 2, y: map.h - 3 };
  for (let r = 1; r < 12; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = origin.x + dx;
        const y = origin.y + dy;
        if (!isWalkable(map, x, y) || taken.has(`${x}:${y}`)) continue;
        return { x, y };
      }
    }
  }
  return origin;
}

export function createBattle(options: BattleOptions): BattleState {
  const map = options.map ?? generateMap({ seed: options.seed, missionName: options.missionName, biome: options.biome });
  const units: BattleUnit[] = [];
  const taken = new Set<string>();

  options.soldiers.forEach((soldier, i) => {
    // Шестой боец не всегда попадает в штатные точки высадки — ищем свободную рядом.
    const point = i < map.spawn.length ? map.spawn[i] : overflowSpawn(map, taken);
    taken.add(`${point.x}:${point.y}`);
    const weapon = registry.weapon(soldier.weaponId);
    const armor = registry.armor(soldier.armorId);
    const mags = soldier.items.find((it) => it.itemId === 'magazine')?.count ?? 0;
    const grenades = soldier.items.find((it) => it.itemId === 'grenade')?.count ?? 0;
    const incendiaries = soldier.items.find((it) => it.itemId === 'grenade_inc')?.count ?? 0;
    const medkits = soldier.items.find((it) => it.itemId === 'medkit')?.count ?? 0;
    // Тяжёлому оружию ракетница положена по штату, остальным — только из рюкзака.
    const heavySupport = weapon.id === 'heavy' || weapon.id === 'heavy_plasma';
    const rockets = (heavySupport ? 2 : 0) + (soldier.items.find((it) => it.itemId === 'rocket')?.count ?? 0);
    const bonus = options.rosterBonus ?? {};
    // Класс даёт пассивные бонусы: они складываются с подготовкой отряда.
    const cls = classById(soldier.classId);
    const maxHp = soldier.stats.hp + (bonus.hp ?? 0) + (cls?.bonus.hp ?? 0);
    const maxTu = Math.max(20, soldier.stats.tu + (bonus.tu ?? 0) + (cls?.bonus.tu ?? 0));
    units.push({
      id: soldier.id,
      name: soldier.name,
      faction: 'xcom',
      classId: soldier.classId,
      x: point.x,
      y: point.y,
      hp: maxHp,
      maxHp,
      tu: maxTu,
      maxTu,
      energy: soldier.stats.energy,
      maxEnergy: soldier.stats.energy,
      morale: 100,
      aim: Math.min(95, soldier.stats.aim + (bonus.aim ?? 0) + (cls?.bonus.aim ?? 0)),
      reaction: Math.min(90, soldier.stats.reaction + (bonus.reaction ?? 0) + (cls?.bonus.reaction ?? 0)),
      armor: armor.armor,
      weaponId: weapon.id,
      ammo: weapon.ammo,
      ammoReserve: mags * weapon.ammo,
      grenades,
      incendiaries,
      medkits,
      rockets,
      stance: 'stand',
      alive: true,
      kills: 0,
      shots: 0,
      hits: 0
    });
  });

  const threat = options.threat ?? BASE_THREAT;
  // Новички промахиваются и медленно соображают: база качает их вместе с прогрессом игрока.
  const skill = threat - BASE_THREAT;
  const scale = (value: number, perLevel: number, min: number, max: number) =>
    Math.round(Math.min(max, Math.max(min, value + skill * perLevel)));
  const alienHp = (value: number) => Math.max(8, Math.round(value * (1 + skill * 0.09)));

  options.alienIds.forEach((alienId, i) => {
    const alien = registry.alien(alienId);
    const point = map.alienSpawn[i % map.alienSpawn.length];
    const weapon = registry.weapon(alien.weaponId);
    units.push({
      id: `alien-${i + 1}`,
      name: `${alien.name} ${i + 1}`,
      faction: 'alien',
      alienId: alien.id,
      x: point.x,
      y: point.y,
      hp: alienHp(alien.hp),
      maxHp: alienHp(alien.hp),
      tu: alien.tu,
      maxTu: alien.tu,
      energy: 100,
      maxEnergy: 100,
      morale: 100,
      aim: scale(alien.aim, 5, 20, 95),
      reaction: scale(alien.reaction, 3, 8, 90),
      armor: alien.armor,
      weaponId: weapon.id,
      ammo: weapon.ammo,
      ammoReserve: weapon.ammo * 2,
      grenades: 0,
      medkits: 0,
      stance: 'stand',
      alive: true,
      kills: 0,
      shots: 0,
      hits: 0
    });
  });

  const state: BattleState = {
    map,
    units,
    selectedId: units.find((u) => u.faction === 'xcom')?.id ?? null,
    turn: 1,
    phase: 'player',
    visible: new Array(map.w * map.h).fill(false),
    explored: new Array(map.w * map.h).fill(false),
    log: [],
    missionName: map.missionName,
    outcome: 'ongoing',
    seed: options.seed,
    fires: [],
    events: [],
    pickups: map.pickups.map((pickup, index) => ({ id: `p-${index}`, x: pickup.x, y: pickup.y, kind: pickup.kind, taken: false })),
    contact: false,
    medkitHeal: options.medkitHeal ?? MEDKIT_HEAL,
    psiShield: options.psiShield ?? false,
    stunRange: options.stun?.range ?? STUN_RANGE,
    stunChanceBonus: options.stun?.chance ?? 0,
    stunTurns: options.stun?.turns ?? STUN_TURNS,
    loot: {},
    threat,
    objective: options.missionType
      ? createObjective(
          options.missionType,
          map,
          (() => {
            const index = options.alienIds.findIndex((id) => id === 'overseer' || id === 'queen');
            return index >= 0 ? `alien-${index + 1}` : undefined;
          })()
        )
      : undefined
  };

  log(state, `Операция «${map.missionName}» началась. Отряд высадился, пришельцев: ${options.alienIds.length}.`);
  computeVisibility(state);
  return state;
}

export const unitAt = (state: BattleState, x: number, y: number): BattleUnit | undefined =>
  state.units.find((u) => u.alive && u.x === x && u.y === y);

export const selectedUnit = (state: BattleState): BattleUnit | undefined =>
  state.units.find((u) => u.id === state.selectedId);

/** Оглушённый пришелец жив, но не действует и не считается угрозой. */
export const isStunned = (unit: BattleUnit): boolean => (unit.stunTurns ?? 0) > 0;

export const aliveAliens = (state: BattleState): BattleUnit[] =>
  state.units.filter((u) => u.faction === 'alien' && u.alive);

/** Действующие пришельцы: оглушённые не ходят, пока не очнутся. */
export const activeAliens = (state: BattleState): BattleUnit[] => aliveAliens(state).filter((u) => !isStunned(u));

export const aliveSquad = (state: BattleState): BattleUnit[] =>
  state.units.filter((u) => u.faction === 'xcom' && u.alive);

/** Занятые клетки — юниты блокируют проход друг друга. */
function occupied(state: BattleState, excludeId?: string): Set<number> {
  const set = new Set<number>();
  for (const u of state.units) {
    if (!u.alive || u.id === excludeId) continue;
    set.add(idx(state.map, u.x, u.y));
  }
  return set;
}

export function reachableFor(state: BattleState, unitId: string): ReachMap {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit) return new Map();
  const blocked = occupied(state, unitId);
  return reachable(state.map, unit, unit.tu, blocked);
}

export function pathFor(state: BattleState, unitId: string, target: { x: number; y: number }): PathPoint[] {
  const reach = reachableFor(state, unitId);
  return pathTo(state.map, reach, target);
}

export function selectUnit(state: BattleState, id: string) {
  const unit = state.units.find((u) => u.id === id && u.faction === 'xcom');
  if (unit && unit.alive) state.selectedId = id;
}

export function toggleStance(state: BattleState, unitId: string): boolean {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || unit.tu < 4) return false;
  unit.stance = unit.stance === 'stand' ? 'crouch' : 'stand';
  unit.tu -= 4;
  log(state, `${unit.name}: ${unit.stance === 'crouch' ? 'присел — укрытие лучше, обзор хуже' : 'встал в полный рост'}.`);
  computeVisibility(state);
  return true;
}

export interface MoveResult {
  ok: boolean;
  cost: number;
  interrupted: boolean;
  reason?: string;
}

/** Перемещение по готовому пути с реакционным огнём пришельцев. */
export function moveUnit(state: BattleState, unitId: string, path: PathPoint[]): MoveResult {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || !unit.alive) return { ok: false, cost: 0, interrupted: false, reason: 'Юнит недоступен' };
  if (path.length < 2) return { ok: false, cost: 0, interrupted: false, reason: 'Нет пути' };

  const last = path[path.length - 1];
  if (last.cost > unit.tu) return { ok: false, cost: 0, interrupted: false, reason: 'Не хватает очков действия' };
  if (!isWalkable(state.map, last.x, last.y)) return { ok: false, cost: 0, interrupted: false, reason: 'Клетка занята' };
  const target = unitAt(state, last.x, last.y);
  if (target) return { ok: false, cost: 0, interrupted: false, reason: 'Клетка занята' };

  let interrupted = false;
  let spent = 0;
  const walked: { x: number; y: number }[] = [{ x: unit.x, y: unit.y }];

  unit.overwatch = false;
  for (let i = 1; i < path.length; i++) {
    const step = path[i];
    const stepCostValue = step.cost - path[i - 1].cost;
    if (unit.tu < stepCostValue) {
      interrupted = true;
      break;
    }
    unit.x = step.x;
    unit.y = step.y;
    unit.tu -= stepCostValue;
    unit.energy = Math.max(0, unit.energy - 2);
    spent += stepCostValue;
    walked.push({ x: step.x, y: step.y });

    // Реакционный огонь: детерминированный, по одному выстрелу на пришельца за ход.
    const reaction = reactionFire(state, unit);
    if (reaction) {
      interrupted = true;
      if (!unit.alive) break;
    }
    if (checkOutcome(state)) {
      interrupted = true;
      break;
    }
  }

  state.events.push({ type: 'move', id: unit.id, path: walked });
  computeVisibility(state);
  state.contact = hasContact(state);
  collectPickups(state, unit, walked);
  return { ok: true, cost: spent, interrupted };
}

/** Названия и эффекты артефактов, разбросанных у обломков. */
export const PICKUP_INFO: Record<PickupKind, { name: string; effect: string }> = {
  stim: { name: 'Стимулятор', effect: '+12 HP' },
  adrenaline: { name: 'Адреналин', effect: '+12 TU' },
  focus: { name: 'Нейроусилитель', effect: '+8 меткости' },
  medkit: { name: 'Аптечка', effect: '+1 заряд' },
  alloy: { name: 'Пластина сплава', effect: 'трофей на склад' },
  elerium: { name: 'Кристалл элерия', effect: 'трофей на склад' }
};

/** Подбирает артефакты, попавшиеся по дороге. */
export function collectPickups(state: BattleState, unit: BattleUnit, walked: { x: number; y: number }[]): void {
  for (const point of walked) {
    const pickup = state.pickups.find((p) => !p.taken && p.x === point.x && p.y === point.y);
    if (!pickup) continue;
    pickup.taken = true;
    state.events.push({ type: 'pickup', x: pickup.x, y: pickup.y, kind: pickup.kind });
    const info = PICKUP_INFO[pickup.kind];
    switch (pickup.kind) {
      case 'stim':
        unit.hp = Math.min(unit.maxHp, unit.hp + 12);
        break;
      case 'adrenaline':
        unit.tu = Math.min(unit.maxTu, unit.tu + 12);
        break;
      case 'focus':
        unit.aim = Math.min(100, unit.aim + 8);
        break;
      case 'medkit':
        unit.medkits += 1;
        break;
      case 'alloy':
        state.loot.alien_alloy = (state.loot.alien_alloy ?? 0) + 1;
        break;
      case 'elerium':
        state.loot.elerium = (state.loot.elerium ?? 0) + 1;
        break;
    }
    state.log.unshift(`${unit.name}: подобрано — ${info.name} (${info.effect}).`);
  }
}

function reactionFire(state: BattleState, mover: BattleUnit): boolean {
  if (mover.faction !== 'xcom') return false;
  for (const alien of aliveAliens(state)) {
    // Реагирует только тот, кто потратил TU на наблюдение: иначе отряд расстреливали на подходе.
    if (!alien.overwatch) continue;
    const weapon = registry.weapon(alien.weaponId);
    if (alien.tu < weapon.tuSnap || alien.ammo <= 0) {
      alien.overwatch = false;
      continue;
    }
    if (!canSee(state, alien.id, mover.id)) continue;
    if (!hasLineOfSight(state.map, alien, mover)) continue;
    const chance = Math.min(70, Math.max(15, alien.reaction * 0.8 + 10));
    const rng = makeRng(state.seed + state.turn * 131 + alien.x * 17 + alien.y * 31 + mover.x * 7 + mover.y * 11);
    if (!rng.chance(chance)) continue;
    shoot(state, alien.id, mover.id, 'snap', true);
    if (alien.tu < weapon.tuSnap) alien.overwatch = false;
    return true;
  }
  return false;
}

/** Есть ли у отряда визуальный контакт с пришельцами. */
export function hasContact(state: BattleState): boolean {
  for (const soldier of aliveSquad(state)) {
    for (const alien of aliveAliens(state)) {
      if (canSee(state, soldier.id, alien.id)) return true;
    }
  }
  return false;
}

/** Боец встаёт в наблюдение: стреляет по пришельцам в их ход. */
export function setOverwatch(state: BattleState, unitId: string): boolean {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || !unit.alive || unit.faction !== 'xcom') return false;
  if (unit.ammo <= 0) return false;
  const cost = overwatchCost(unit);
  if (unit.tu < cost) return false;
  unit.tu -= cost;
  unit.overwatch = true;
  log(state, `${unit.name}: наблюдение (-${cost} TU) — огонь по движущимся пришельцам.`);
  return true;
}

export function shotChance(state: BattleState, shooterId: string, targetId: string, mode: 'snap' | 'aimed'): number {
  const shooter = state.units.find((u) => u.id === shooterId);
  const target = state.units.find((u) => u.id === targetId);
  if (!shooter || !target) return 0;
  const weapon = registry.weapon(shooter.weaponId);
  const dist = distance(shooter.x, shooter.y, target.x, target.y);
  // Снайпер точнее в прицельном режиме, пулемётчик вдвое слабее чувствует штраф тяжёлого ствола.
  let weaponAim = mode === 'aimed' ? weapon.aim + 15 : weapon.aim;
  if (shooter.classId === 'sniper' && mode === 'aimed') weaponAim += 10;
  if (shooter.classId === 'gunner' && weapon.aim < 0) weaponAim -= weapon.aim / 2;
  const distancePenalty = Math.max(0, (dist - 4) * 2.4);
  const cover = coverAt(state.map, target.x, target.y) * 0.5 + (target.stance === 'crouch' ? 12 : 0);
  const height = (tileAt(state.map, shooter.x, shooter.y)?.height ?? 0) - (tileAt(state.map, target.x, target.y)?.height ?? 0);
  // Мораль ниже 55 снижает меткость: пси-удар Серых и потери в отряде теперь реально мешают стрелять.
  const moralePenalty = Math.max(0, 55 - shooter.morale) * 0.5;
  const chance = shooter.aim + (shooter.aimBonus ?? 0) + weaponAim - distancePenalty - cover + height * 4 - moralePenalty;
  return Math.round(Math.min(95, Math.max(5, chance)));
}

export function canShoot(state: BattleState, shooterId: string, targetId: string, mode: 'snap' | 'aimed'): boolean {
  const shooter = state.units.find((u) => u.id === shooterId);
  const target = state.units.find((u) => u.id === targetId);
  if (!shooter || !target || !target.alive || !shooter.alive) return false;
  const weapon = registry.weapon(shooter.weaponId);
  const cost = mode === 'aimed' ? weapon.tuShot : weapon.tuSnap;
  if (shooter.tu < cost || shooter.ammo <= 0) return false;
  if (distance(shooter.x, shooter.y, target.x, target.y) > weapon.range) return false;
  return hasLineOfSight(state.map, shooter, target);
}

/** Смертельный урон: бойцы отряда сначала падают без сознания и ждут реанимации. */
export function applyLethal(state: BattleState, target: BattleUnit, cause: string): 'down' | 'dead' {
  target.hp = 0;
  if (target.faction === 'xcom' && !target.downed) {
    target.downed = true;
    target.alive = false;
    target.bleedOut = BLEED_OUT_TURNS;
    state.events.push({ type: 'down', id: target.id, x: target.x, y: target.y });
    log(state, `${target.name} ${cause}: без сознания. На реанимацию ${BLEED_OUT_TURNS} ходов.`);
    return 'down';
  }
  target.alive = false;
  state.events.push({ type: 'death', id: target.id, x: target.x, y: target.y, faction: target.faction });
  log(state, `${target.name} уничтожен${target.faction === 'alien' ? ' — угроза снята' : '. Потеря в отряде'}.`);
  return 'dead';
}

const COVER_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1]
];

/** Пуля или осколок крошит укрытие рядом с целью: стены и ящики разрушаются постепенно. */
export function damageCoverNear(state: BattleState, target: BattleUnit, amount = 14): 'damaged' | 'destroyed' | null {
  let cover: Tile | null = null;
  for (const [dx, dy] of COVER_DIRS) {
    const tile = tileAt(state.map, target.x + dx, target.y + dy);
    if (tile?.object && isBlocking(tile) && tile.objHp > 0) {
      cover = tile;
      break;
    }
  }
  if (!cover) return null;
  cover.objHp -= amount;
  if (cover.objHp > 0) return 'damaged';
  cover.object = null;
  cover.objHp = 0;
  cover.cover = 0;
  log(state, `Укрытие рядом с ${target.name} разрушено.`);
  return 'destroyed';
}

export function shoot(
  state: BattleState,
  shooterId: string,
  targetId: string,
  mode: 'snap' | 'aimed',
  silent = false
): ShotResult {
  const shooter = state.units.find((u) => u.id === shooterId);
  const target = state.units.find((u) => u.id === targetId);
  const empty: ShotResult = { hit: false, damage: 0, chance: 0, killed: false, log: '' };
  if (!shooter || !target || !target.alive) return empty;

  const weapon = registry.weapon(shooter.weaponId);
  const cost = mode === 'aimed' ? weapon.tuShot : weapon.tuSnap;
  if (shooter.tu < cost) return { ...empty, log: 'Не хватает очков действия' };
  if (shooter.ammo <= 0) return { ...empty, log: 'Нет патронов' };

  const chance = shotChance(state, shooterId, targetId, mode);
  shooter.tu -= cost;
  shooter.ammo -= 1;
  shooter.shots += 1;

  const rng = makeRng(state.seed + state.turn * 977 + shooter.shots * 37 + shooter.x * 13 + target.x * 29);
  const hit = rng.chance(chance);
  let damage = 0;
  let killed = false;

  if (hit) {
    let raw = weapon.damage * (0.75 + rng.next() * 0.5);
    // Штурмовик бьёт сильнее в упор: роль «первого в коридоре» должна чувствоваться.
    if (shooter.classId === 'assault' && distance(shooter.x, shooter.y, target.x, target.y) <= 4) raw *= 1.1;
    damage = Math.max(1, Math.round(raw * (1 - Math.min(70, target.armor) / 100)));
    target.hp -= damage;
    shooter.hits += 1;
    if (target.hp <= 0) {
      const result = applyLethal(state, target, 'под огнём');
      killed = result === 'dead';
      if (target.faction === 'alien') shooter.kills += 1;
    }
  }

  // Промах не проходит бесследно: пуля крошит укрытие рядом с целью.
  if (!hit) {
    const coverRng = makeRng(state.seed + state.turn * 131 + shooter.x * 17 + target.x * 7 + target.y * 3);
    if (coverRng.chance(35)) damageCoverNear(state, target);
  }

  state.events.push({
    type: 'shot',
    from: { x: shooter.x, y: shooter.y },
    to: { x: target.x, y: target.y },
    hit,
    faction: shooter.faction
  });

  const text = hit
    ? `${shooter.name} → ${target.name}: попадание, ${damage} урона (шанс ${chance}%).`
    : `${shooter.name} → ${target.name}: промах (шанс ${chance}%).`;
  if (!silent) log(state, text);

  checkOutcome(state);
  return { hit, damage, chance, killed, log: text };
}

export interface StunResult {
  ok: boolean;
  hit: boolean;
  chance: number;
  reason?: string;
  log?: string;
}

/** Шанс стан-луча: падает с расстоянием, растёт с меткостью бойца. */
export function stunChance(state: BattleState, shooterId: string, targetId: string): number {
  const shooter = state.units.find((u) => u.id === shooterId);
  const target = state.units.find((u) => u.id === targetId);
  if (!shooter || !target) return 0;
  const dist = distance(shooter.x, shooter.y, target.x, target.y);
  const chance = 62 + shooter.aim * 0.18 + (state.stunChanceBonus ?? 0) - Math.max(0, dist - 1) * 7;
  return Math.round(Math.min(92, Math.max(20, chance)));
}

/** Стан-луч бьёт только по живому пришельцу в радиусе и по прямой видимости. */
export function canStun(state: BattleState, shooterId: string, targetId: string): boolean {
  const shooter = state.units.find((u) => u.id === shooterId);
  const target = state.units.find((u) => u.id === targetId);
  if (!shooter || !target || !shooter.alive || !target.alive) return false;
  if (shooter.faction !== 'xcom' || target.faction !== 'alien') return false;
  if (isStunned(target)) return false;
  if (shooter.tu < STUN_TU) return false;
  if (distance(shooter.x, shooter.y, target.x, target.y) > (state.stunRange ?? STUN_RANGE)) return false;
  return hasLineOfSight(state.map, shooter, target);
}

/**
 * Выстрел стан-лучом. Пришелец не теряет HP: он выключается на STUN_TURNS ходов
 * и после победы попадает в «Содержание» живым.
 */
export function stunTarget(state: BattleState, shooterId: string, targetId: string): StunResult {
  const shooter = state.units.find((u) => u.id === shooterId);
  const target = state.units.find((u) => u.id === targetId);
  if (!shooter || !target) return { ok: false, hit: false, chance: 0, reason: 'нет цели' };
  if (isStunned(target)) return { ok: false, hit: false, chance: 0, reason: 'уже оглушён' };
  const range = state.stunRange ?? STUN_RANGE;
  if (distance(shooter.x, shooter.y, target.x, target.y) > range) {
    return { ok: false, hit: false, chance: 0, reason: `дальше ${range} клеток` };
  }
  if (!canStun(state, shooterId, targetId)) {
    return { ok: false, hit: false, chance: 0, reason: 'нет видимости или мало TU' };
  }

  const chance = stunChance(state, shooterId, targetId);
  shooter.tu -= STUN_TU;
  const rng = makeRng(state.seed + state.turn * 613 + target.x * 41 + target.y * 17 + Math.round(shooter.tu));
  const hit = rng.chance(chance);
  state.events.push({
    type: 'stun',
    from: { x: shooter.x, y: shooter.y },
    to: { x: target.x, y: target.y },
    hit
  });

  if (hit) {
    const turns = state.stunTurns ?? STUN_TURNS;
    target.stunTurns = turns;
    target.overwatch = false;
    log(state, `${shooter.name}: стан-луч накрыл ${target.name} — оглушён на ${turns} ходов (шанс ${chance}%).`);
    checkOutcome(state);
    return { ok: true, hit: true, chance, log: `${target.name} оглушён` };
  }
  log(state, `${shooter.name}: стан-луч мимо ${target.name} (шанс ${chance}%).`);
  return { ok: true, hit: false, chance, log: 'мимо' };
}

export function reload(state: BattleState, unitId: string): boolean {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit) return false;
  const weapon = registry.weapon(unit.weaponId);
  if (unit.ammo === weapon.ammo) return false;
  if (unit.ammoReserve <= 0) return false;
  const need = Math.min(weapon.ammo - unit.ammo, unit.ammoReserve);
  unit.ammo += need;
  unit.ammoReserve -= need;
  unit.tu = Math.max(0, unit.tu - 10);
  log(state, `${unit.name}: перезарядка (${unit.ammo}/${weapon.ammo}).`);
  return true;
}

/** Сколько лечит штатная аптечка и усиленная «Ксенобиологией». */
export const MEDKIT_HEAL = 25;
export const MEDKIT_HEAL_IMPROVED = 40;

export function useMedkit(state: BattleState, unitId: string): boolean {
  const unit = state.units.find((u) => u.id === unitId);
  // Аптечка не тратит очки действия: лечиться можно и после выстрела.
  if (!unit || unit.medkits <= 0 || unit.hp >= unit.maxHp) return false;
  const heal = Math.round((state.medkitHeal ?? MEDKIT_HEAL) * healMultiplier(unit.classId));
  unit.medkits -= 1;
  unit.hp = Math.min(unit.maxHp, unit.hp + heal);
  state.events.push({ type: 'heal', x: unit.x, y: unit.y });
  log(state, `${unit.name}: аптечка — восстановлено ${heal} HP.`);
  return true;
}

export interface GrenadeResult {
  ok: boolean;
  damage: number;
  radius: number;
  kind: GrenadeKind;
  /** Почему бросок не вышел: показываем в подсказке вместо общей фразы. */
  reason?: string;
}

/** Дальность броска: на восьми клетках граната не долетала до пришельцев за укрытием. */
export const GRENADE_RANGE = 12;

export type GrenadeKind = 'frag' | 'incendiary';

/** Бросок гранаты по клетке: осколочная рвёт всё вокруг, зажигательная оставляет огонь. */
export function throwGrenade(state: BattleState, unitId: string, x: number, y: number, kind: GrenadeKind = 'frag'): GrenadeResult {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || unit.tu < 50) return { ok: false, damage: 0, radius: 0, kind };
  const stock = kind === 'frag' ? unit.grenades : (unit.incendiaries ?? 0);
  if (stock <= 0) return { ok: false, damage: 0, radius: 0, kind };
  const dist = distance(unit.x, unit.y, x, y);
  if (dist > GRENADE_RANGE) {
    return { ok: false, damage: 0, radius: 0, kind, reason: `до цели ${dist} клеток, бросок — ${GRENADE_RANGE}` };
  }

  if (kind === 'frag') unit.grenades -= 1;
  else unit.incendiaries = stock - 1;
  unit.tu -= 50;
  const radius = 2;
  let total = 0;

  state.events.push({ type: 'explosion', x, y, radius });

  const baseDamage = (kind === 'frag' ? 46 : 24) * explosiveMultiplier(unit.classId);
  for (const other of state.units) {
    if (!other.alive) continue;
    const d = distance(other.x, other.y, x, y);
    if (d > radius) continue;
    const dmg = Math.max(4, Math.round(baseDamage * (1 - d / (radius + 1)) * (1 - Math.min(70, other.armor) / 100)));
    other.hp -= dmg;
    total += dmg;
    if (other.hp <= 0) applyLethal(state, other, kind === 'frag' ? 'под взрывом' : 'в огне');
  }

  if (kind === 'frag') {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const tile = tileAt(state.map, x + dx, y + dy);
        if (!tile || !tile.object) continue;
        if (tile.objHp > 0) {
          tile.objHp -= 30;
          if (tile.objHp <= 0) {
            tile.object = null;
            tile.objHp = 0;
            tile.cover = 0;
          }
        }
      }
    }
  }

  const fireRadius = kind === 'frag' ? 1 : radius;
  const fireTurns = kind === 'frag' ? 2 : 4;
  for (let dy = -fireRadius; dy <= fireRadius; dy++) {
    for (let dx = -fireRadius; dx <= fireRadius; dx++) {
      const tile = tileAt(state.map, x + dx, y + dy);
      if (!tile) continue;
      if (tile.ground === 'grass' || tile.ground === 'dirt') {
        state.fires.push({ x: x + dx, y: y + dy, turns: fireTurns });
      }
    }
  }

  log(
    state,
    kind === 'frag'
      ? `${unit.name}: граната по (${x}, ${y}) — суммарный урон ${total}.`
      : `${unit.name}: зажигательная по (${x}, ${y}) — ${total} урона, огонь на ${fireTurns} хода.`
  );
  computeVisibility(state);
  checkOutcome(state);
  return { ok: true, damage: total, radius, kind };
}

export const downedSquad = (state: BattleState): BattleUnit[] =>
  state.units.filter((u) => u.faction === 'xcom' && u.downed);

export interface ReviveResult {
  ok: boolean;
  reason?: string;
}

/** Можно ли поднять раненого: медик рядом, с аптечкой и запасом TU. */
export function canRevive(state: BattleState, medicId: string, targetId: string): boolean {
  const medic = state.units.find((u) => u.id === medicId);
  const target = state.units.find((u) => u.id === targetId);
  if (!medic || !medic.alive || medic.faction !== 'xcom' || !target || !target.downed) return false;
  if (Math.max(Math.abs(medic.x - target.x), Math.abs(medic.y - target.y)) > 1) return false;
  return medic.medkits > 0 && medic.tu >= REVIVE_TU;
}

/**
 * Реанимация раненого: аптечка возвращает бойца в сознание с малой долей HP,
 * но действовать он сможет только со следующего хода (TU = 0).
 */
export function reviveUnit(state: BattleState, medicId: string, targetId: string): ReviveResult {
  const medic = state.units.find((u) => u.id === medicId);
  const target = state.units.find((u) => u.id === targetId);
  if (!medic || !medic.alive || medic.faction !== 'xcom') return { ok: false, reason: 'Нет бойца для реанимации' };
  if (!target || !target.downed) return { ok: false, reason: 'Раненый не найден' };
  if (Math.max(Math.abs(medic.x - target.x), Math.abs(medic.y - target.y)) > 1) {
    return { ok: false, reason: 'Подойдите к раненому вплотную' };
  }
  if (medic.medkits <= 0) return { ok: false, reason: 'Нужна аптечка' };
  if (medic.tu < REVIVE_TU) return { ok: false, reason: 'Не хватает очков действия' };

  medic.medkits -= 1;
  medic.tu -= REVIVE_TU;
  target.downed = false;
  target.alive = true;
  target.bleedOut = 0;
  target.hp = Math.max(1, Math.round(target.maxHp * 0.35 * healMultiplier(medic.classId)));
  target.tu = 0;
  target.energy = Math.max(0, target.energy - 25);
  target.morale = Math.max(30, target.morale - 10);
  state.events.push({ type: 'revive', x: target.x, y: target.y });
  log(state, `${medic.name} реанимирует ${target.name}: ${target.hp}/${target.maxHp} HP, аптечек ${medic.medkits}.`);
  computeVisibility(state);
  checkOutcome(state);
  return { ok: true };
}

export interface RocketResult {
  ok: boolean;
  damage: number;
  radius: number;
  reason?: string;
}

/** Залп из ракетницы: урон по площади, разрушение укрытий и очаг огня. */
export function fireRocket(state: BattleState, unitId: string, x: number, y: number): RocketResult {
  const unit = state.units.find((u) => u.id === unitId);
  const empty: RocketResult = { ok: false, damage: 0, radius: ROCKET_RADIUS };
  if (!unit || !unit.alive || unit.faction !== 'xcom') return { ...empty, reason: 'Нет стрелка' };
  if ((unit.rockets ?? 0) <= 0) return { ...empty, reason: 'Ракеты закончились' };
  if (unit.tu < ROCKET_TU) return { ...empty, reason: 'Не хватает очков действия' };
  const weapon = registry.weapon('rocket');
  if (distance(unit.x, unit.y, x, y) > weapon.range) return { ...empty, reason: 'Цель слишком далеко' };
  if (!hasLineOfSight(state.map, unit, { x, y })) return { ...empty, reason: 'Нет прямой видимости' };

  unit.rockets = (unit.rockets ?? 0) - 1;
  unit.tu -= ROCKET_TU;
  unit.shots += 1;
  state.events.push({ type: 'explosion', x, y, radius: ROCKET_RADIUS });
  state.events.push({
    type: 'shot',
    from: { x: unit.x, y: unit.y },
    to: { x, y },
    hit: true,
    faction: 'xcom'
  });

  let total = 0;
  for (const other of state.units) {
    if (!other.alive) continue;
    const d = distance(other.x, other.y, x, y);
    if (d > ROCKET_RADIUS) continue;
    const raw = weapon.damage * (1 - d / (ROCKET_RADIUS + 1)) * explosiveMultiplier(unit.classId);
    const dmg = Math.max(6, Math.round(raw * (1 - Math.min(70, other.armor) / 100)));
    other.hp -= dmg;
    total += dmg;
    if (other.hp <= 0) applyLethal(state, other, 'под ракетой');
  }

  for (let dy = -ROCKET_RADIUS; dy <= ROCKET_RADIUS; dy++) {
    for (let dx = -ROCKET_RADIUS; dx <= ROCKET_RADIUS; dx++) {
      const tile = tileAt(state.map, x + dx, y + dy);
      if (!tile || !tile.object) continue;
      if (tile.objHp > 0) {
        tile.objHp -= 55;
        if (tile.objHp <= 0) {
          tile.object = null;
          tile.objHp = 0;
          tile.cover = 0;
        }
      }
    }
  }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tile = tileAt(state.map, x + dx, y + dy);
      if (tile && (tile.ground === 'grass' || tile.ground === 'dirt')) state.fires.push({ x: x + dx, y: y + dy, turns: 2 });
    }
  }

  log(state, `${unit.name}: ракета по (${x}, ${y}) — урон ${total}, ракет осталось ${unit.rockets}.`);
  computeVisibility(state);
  checkOutcome(state);
  return { ok: true, damage: total, radius: ROCKET_RADIUS };
}

function evacuateDowned(state: BattleState): number {
  // Раненых выносят: победа в миссии означает эвакуацию, а не смерть на поле.
  const downed = state.units.filter((u) => u.faction === 'xcom' && u.downed);
  for (const unit of downed) {
    unit.downed = false;
    unit.alive = true;
    unit.bleedOut = 0;
    unit.hp = Math.max(1, Math.round(unit.maxHp * 0.25));
    unit.tu = 0;
    unit.medevaced = true;
  }
  if (downed.length) {
    log(state, `Раненых эвакуировали: ${downed.map((u) => u.name).join(', ')}. Живы, но в госпиталь.`);
  }
  return downed.length;
}

function winBattle(state: BattleState, text: string): void {
  evacuateDowned(state);
  state.outcome = 'win';
  log(state, text);
}

/** Успех по цели операции: тип миссии решает, что считать выполнением. */
function objectiveWinText(state: BattleState): string {
  const objective = state.objective!;
  const stunned = aliveAliens(state).filter(isStunned).length;
  const captives = stunned ? ` Пленных: ${stunned}.` : '';
  if (objective.type === 'eliminate') {
    return stunned
      ? `Сопротивление подавлено. Оглушённые пришельцы (${stunned}) уходят в «Содержание» живыми.`
      : 'Все пришельцы уничтожены. Операция завершена успешно.';
  }
  return `Задача выполнена: ${objective.title.toLowerCase()}.${captives}`;
}

export function checkOutcome(state: BattleState): boolean {
  if (state.outcome !== 'ongoing') return true;
  if (state.objective) {
    refreshObjective(state);
    if (objectiveComplete(state)) {
      winBattle(state, objectiveWinText(state));
      return true;
    }
  } else if (activeAliens(state).length === 0) {
    winBattle(
      state,
      aliveAliens(state).filter(isStunned).length
        ? `Сопротивление подавлено. Оглушённые пришельцы (${aliveAliens(state).filter(isStunned).length}) уходят в «Содержание» живыми.`
        : 'Все пришельцы уничтожены. Операция завершена успешно.'
    );
    return true;
  }
  if (aliveSquad(state).length === 0) {
    state.outcome = 'lose';
    log(state, 'Отряд уничтожен. База потеряла связь с группой.');
    return true;
  }
  return false;
}

/** Ход обороны: вызывается в конце хода игрока, пока не подошла эвакуация. */
export function tickObjective(state: BattleState): void {
  const objective = state.objective;
  if (state.outcome !== 'ongoing' || !objective || objective.type !== 'defend') return;
  const left = Math.max(0, (objective.turnsLeft ?? 0) - 1);
  objective.turnsLeft = left;
  if (left > 0) {
    log(state, `До эвакуации осталось ходов: ${left}.`);
    return;
  }
  log(state, 'Эвакуация прибыла: периметр удержан.');
  checkOutcome(state);
}

const COMMAND_RADIUS = 8;
const COMMAND_COOLDOWN = 3;
const QUEEN_SCREAM_MORALE = 18;
const QUEEN_SCREAM_RADIUS = 9;

/**
 * Способность командира пришельцев. Надзиратель усиливает меткость ближних,
 * королева бьёт по морали отряда. Перезарядка считается в ходах пришельцев.
 */
export function commanderAbility(state: BattleState, alien: BattleUnit): boolean {
  if (state.outcome !== 'ongoing' || !alien.alive) return false;
  const kind = alien.alienId;
  if (kind !== 'overseer' && kind !== 'queen') return false;

  const cooldown = alien.abilityCooldown ?? 0;
  if (cooldown > 0) {
    alien.abilityCooldown = cooldown - 1;
    return false;
  }

  if (kind === 'overseer') {
    const allies = aliveAliens(state).filter(
      (other) => other.id !== alien.id && distance(other.x, other.y, alien.x, alien.y) <= COMMAND_RADIUS
    );
    if (!allies.length) return false;
    alien.tu = Math.max(0, alien.tu - 20);
    for (const ally of allies) {
      ally.aimBonus = (ally.aimBonus ?? 0) + 12;
      ally.tu = Math.min(ally.maxTu, ally.tu + 10);
      state.events.push({ type: 'psionic', from: { x: alien.x, y: alien.y }, to: { x: ally.x, y: ally.y } });
    }
    alien.abilityCooldown = COMMAND_COOLDOWN;
    log(state, `${alien.name}: приказ по сети — ${allies.length} пришельц(ам) +12 к меткости.`);
    return true;
  }

  const victims = aliveSquad(state).filter((unit) => distance(unit.x, unit.y, alien.x, alien.y) <= QUEEN_SCREAM_RADIUS);
  if (!victims.length) return false;
  alien.tu = Math.max(0, alien.tu - 25);
  for (const unit of victims) {
    let pressure = state.psiShield ? Math.round(QUEEN_SCREAM_MORALE / 2) : QUEEN_SCREAM_MORALE;
    if (unit.classId === 'psion') pressure = Math.round(pressure * 0.5);
    unit.morale = Math.max(0, unit.morale - pressure);
    state.events.push({ type: 'psionic', from: { x: alien.x, y: alien.y }, to: { x: unit.x, y: unit.y } });
  }
  alien.abilityCooldown = COMMAND_COOLDOWN;
  log(state, `${alien.name}: психический крик — отряд теряет мораль (-${QUEEN_SCREAM_MORALE}).`);
  return true;
}

/**
 * Цель пришельца: раненые в приоритете, но боец в укрытии получает фору.
 * Так ИИ не тратит очередь на того, кого всё равно прикрывает стена.
 */
export function bestTargetFor(state: BattleState, alien: BattleUnit): BattleUnit | null {
  const visible = aliveSquad(state).filter((u) => canSee(state, alien.id, u.id));
  if (!visible.length) return null;
  const score = (unit: BattleUnit) =>
    unit.hp / unit.maxHp + Math.min(2, coverAt(state.map, unit.x, unit.y)) * 0.12;
  return visible.sort((a, b) => score(a) - score(b))[0];
}

/** Клетка подхода: ближе к цели, но с укрытием. Возвращает полный путь. */
export function bestApproachPath(
  state: BattleState,
  alien: BattleUnit,
  goal: { x: number; y: number }
): PathPoint[] | null {
  const budget = Math.max(0, alien.tu - overwatchCost(alien));
  if (budget < 8) return null;
  const reach = reachable(state.map, alien, budget);
  let best: { x: number; y: number } | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const [index] of reach) {
    const x = index % state.map.w;
    const y = Math.floor(index / state.map.w);
    if (unitAt(state, x, y)) continue;
    const score = distance(x, y, goal.x, goal.y) - Math.min(2, coverAt(state.map, x, y)) * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  if (!best || (best.x === alien.x && best.y === alien.y)) return null;
  const path = pathTo(state.map, reach, best);
  return path.length > 1 ? path : null;
}

/** Клетка отхода: дальше от угрозы и с укрытием. Возвращает полный путь. */
export function bestRetreatPath(
  state: BattleState,
  alien: BattleUnit,
  threat: { x: number; y: number }
): PathPoint[] | null {
  const budget = Math.max(0, alien.tu - overwatchCost(alien));
  if (budget < 8) return null;
  const reach = reachable(state.map, alien, budget);
  const current = distance(alien.x, alien.y, threat.x, threat.y);
  let best: { x: number; y: number } | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const [index] of reach) {
    const x = index % state.map.w;
    const y = Math.floor(index / state.map.w);
    if (unitAt(state, x, y)) continue;
    const score = distance(x, y, threat.x, threat.y) + Math.min(2, coverAt(state.map, x, y)) * 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  if (!best || distance(best.x, best.y, threat.x, threat.y) <= current + 0.5) return null;
  const path = pathTo(state.map, reach, best);
  return path.length > 1 ? path : null;
}

/** Двигает пришельца по готовому пути и запускает реакционный огонь. */
function moveAlien(state: BattleState, alien: BattleUnit, path: PathPoint[]): boolean {
  if (path.length < 2) return false;
  const last = path[path.length - 1];
  alien.x = last.x;
  alien.y = last.y;
  alien.tu = Math.max(0, alien.tu - last.cost);
  state.events.push({ type: 'move', id: alien.id, path: path.map((p) => ({ x: p.x, y: p.y })) });
  reactionFireAtMover(state, alien);
  return true;
}

/** Пришелец занимает позицию для наблюдения, если после действий остались TU. */
function maybeOverwatch(state: BattleState, alien: BattleUnit, firedThisTurn: boolean) {
  if (!alien.alive || alien.overwatch || firedThisTurn) return;
  const cost = overwatchCost(alien);
  if (alien.tu < cost || alien.ammo <= 0) return;
  alien.tu -= cost;
  alien.overwatch = true;
  log(state, `${alien.name}: затаился в наблюдении.`);
}

function alienActCore(state: BattleState, alien: BattleUnit) {
  const weapon = registry.weapon(alien.weaponId);
  // Пришельцы меняют магазин бесплатно, иначе к концу боя они просто перестают стрелять.
  if (alien.ammo <= 0 && alien.ammoReserve > 0) {
    const need = Math.min(weapon.ammo, alien.ammoReserve);
    alien.ammo += need;
    alien.ammoReserve -= need;
  }
  commanderAbility(state, alien);
  const target = bestTargetFor(state, alien);

  // Тяжело раненный пришелец не геройствует: уходит из-под огня, даже если может стрелять.
  if (target && alien.hp <= alien.maxHp * 0.35) {
    const retreat = bestRetreatPath(state, alien, target);
    if (retreat && moveAlien(state, alien, retreat)) {
      log(state, `${alien.name}: отступает, прикрывая рану.`);
      return;
    }
  }

  if (target) {
    if (alien.tu >= weapon.tuSnap) {
      const psionic = registry.alien(alien.alienId ?? 'grey').psionic;
      if (psionic && alien.tu >= 30 && alien.hp > alien.maxHp * 0.4) {
        alien.tu -= 30;
        let pressure = state.psiShield ? Math.round(PSI_MORALE_LOSS / 2) : PSI_MORALE_LOSS;
        if (target.classId === 'psion') pressure = Math.round(pressure * 0.5);
        target.morale = Math.max(0, target.morale - pressure);
        state.events.push({
          type: 'psionic',
          from: { x: alien.x, y: alien.y },
          to: { x: target.x, y: target.y }
        });
        log(state, `${alien.name} давит на разум: ${target.name} теряет мораль (-${pressure}).`);
      }
      if (alien.tu >= weapon.tuShot && distance(alien.x, alien.y, target.x, target.y) <= weapon.range) {
        shoot(state, alien.id, target.id, 'aimed', true);
      } else if (alien.tu >= weapon.tuSnap) {
        shoot(state, alien.id, target.id, 'snap', true);
      }
      return;
    }
    // Мало очков — отходим в укрытие подальше от цели.
    const retreat = bestRetreatPath(state, alien, target);
    if (retreat) moveAlien(state, alien, retreat);
    return;
  }

  const goal = alien.lastKnown ?? nearestKnownTarget(state, alien);
  if (goal) {
    // Часть TU придерживаем на наблюдение: иначе пришелец тратит весь ход на шаг и не прикрывает сектор.
    const budget = Math.max(0, alien.tu - overwatchCost(alien));
    const reach = reachable(state.map, alien, budget);
    let path = pathTo(state.map, reach, goal);
    if (path.length < 2) {
      // Цель дальше, чем хватает TU: идём к ближайшей к ней достижимой клетке.
      let bestDistance = distance(alien.x, alien.y, goal.x, goal.y);
      for (const index of reach.keys()) {
        const x = index % state.map.w;
        const y = Math.floor(index / state.map.w);
        const d = distance(x, y, goal.x, goal.y);
        if (d < bestDistance - 0.5) {
          bestDistance = d;
          path = pathTo(state.map, reach, { x, y });
        }
      }
    }
    const approach = bestApproachPath(state, alien, goal) ?? path;
    if (moveAlien(state, alien, approach)) return;
  }

  patrolStep(state, alien);
}

function alienAct(state: BattleState, alien: BattleUnit) {
  const shotsBefore = alien.shots;
  // На низкой угрозе пришельцы неопытны: часть ходов уходит на осмотр вместо атаки.
  const slack = (state.threat ?? BASE_THREAT) <= 0 ? 0.35 : (state.threat ?? BASE_THREAT) === 1 ? 0.18 : 0;
  if (slack > 0) {
    const rng = makeRng(state.seed + state.turn * 131 + alien.x * 17 + alien.y * 11);
    if (rng.next() < slack) {
      log(state, `${alien.name} медлит: не разобрался, откуда стреляют.`);
      maybeOverwatch(state, alien, false);
      return;
    }
  }
  alienActCore(state, alien);
  maybeOverwatch(state, alien, alien.shots > shotsBefore);
}

/**
 * Патруль: один шаг в соседнюю проходимую клетку (без прохода сквозь стены).
 * Если отряд близко, пришелец идёт в его сторону — иначе контакта пришлось бы ждать очень долго.
 */
function patrolStep(state: BattleState, alien: BattleUnit) {
  const goal = nearestKnownTarget(state, alien);
  // Пришельцы агрессивны: идут на отряд почти через всю карту, иначе бой не начнётся.
  const hunting = goal ? distance(alien.x, alien.y, goal.x, goal.y) < 62 : false;
  const steps = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];
  const candidates = steps
    .map(([dx, dy]) => ({ x: alien.x + dx, y: alien.y + dy }))
    .filter((point) => isWalkable(state.map, point.x, point.y) && !unitAt(state, point.x, point.y));
  if (!candidates.length) return;

  const rng = makeRng(state.seed + state.turn * 53 + alien.x * 7 + alien.y * 3);
  // В погоне шагаем по кратчайшему пути: иначе пришелец застревает в стенах НЛО.
  const step = (hunting && goal ? stepToward(state, alien, goal) : null) ?? candidates[rng.int(candidates.length)];

  alien.x = step.x;
  alien.y = step.y;
  alien.tu = Math.max(0, alien.tu - 6);
  state.events.push({ type: 'move', id: alien.id, path: [{ x: step.x, y: step.y }] });
  reactionFireAtMover(state, alien);
}

/**
 * Первый шаг по кратчайшему пути к цели: BFS от цели до соседей пришельца.
 * Обходит стены и двери НЛО, не наступая на занятые клетки.
 */
function stepToward(state: BattleState, alien: BattleUnit, goal: { x: number; y: number }): { x: number; y: number } | null {
  const { map } = state;
  if (!isWalkable(map, goal.x, goal.y)) return null;
  const blocked = occupied(state, alien.id);
  const steps = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];
  const around = new Set<number>();
  for (const [dx, dy] of steps) {
    const x = alien.x + dx;
    const y = alien.y + dy;
    if (!isWalkable(map, x, y) || blocked.has(idx(map, x, y))) continue;
    around.add(idx(map, x, y));
  }
  if (!around.size) return null;

  const start = idx(map, goal.x, goal.y);
  const prev = new Map<number, number>([[start, -1]]);
  const queue = [start];
  let found = -1;
  while (queue.length && prev.size < 8000) {
    const current = queue.shift()!;
    if (around.has(current)) {
      found = current;
      break;
    }
    const cx = current % map.w;
    const cy = Math.floor(current / map.w);
    for (const [dx, dy] of steps) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!isWalkable(map, nx, ny)) continue;
      const next = idx(map, nx, ny);
      if (blocked.has(next) || prev.has(next)) continue;
      prev.set(next, current);
      queue.push(next);
    }
  }
  if (found < 0) return null;
  return { x: found % map.w, y: Math.floor(found / map.w) };
}

function nearestKnownTarget(state: BattleState, alien: BattleUnit): { x: number; y: number } | null {
  const squad = aliveSquad(state);
  if (!squad.length) return null;
  const closest = squad.reduce((a, b) =>
    distance(a.x, a.y, alien.x, alien.y) < distance(b.x, b.y, alien.x, alien.y) ? a : b
  );
  return { x: closest.x, y: closest.y };
}

/**
 * Реакционный огонь отряда по движущемуся пришельцу.
 * Стреляют только бойцы в наблюдении, каждый выстрел тратит TU; шанс зависит от реакции.
 */
export function reactionFireAtMover(state: BattleState, mover: BattleUnit) {
  if (!mover.alive) return;
  for (const soldier of aliveSquad(state)) {
    if (!soldier.overwatch) continue;
    const weapon = registry.weapon(soldier.weaponId);
    if (soldier.tu < weapon.tuSnap || soldier.ammo <= 0) {
      soldier.overwatch = false;
      continue;
    }
    if (!canSee(state, soldier.id, mover.id)) continue;
    const chance = Math.min(80, Math.max(12, soldier.reaction * 1.1 - 8));
    const rng = makeRng(state.seed + state.turn * 313 + soldier.x * 19 + mover.x * 23 + mover.y * 5);
    if (!rng.chance(chance)) {
      log(state, `${soldier.name}: не успел среагировать.`);
      continue;
    }
    shoot(state, soldier.id, mover.id, 'snap', true);
    log(state, `${soldier.name}: реакционный огонь по ${mover.name}.`);
    if (soldier.tu < weapon.tuSnap) soldier.overwatch = false;
    if (!mover.alive) return;
  }
}

/** Начало хода пришельцев: сцена показывает фазу, ИИ действует по шагам. */
export function beginAlienTurn(state: BattleState): void {
  if (state.outcome !== 'ongoing') return;
  state.phase = 'alien';
  state.events = [];
  state.alienCursor = 0;
  log(state, `Ход ${state.turn}: пришельцы действуют.`);
  for (const alien of activeAliens(state)) {
    alien.tu = alien.maxTu;
    alien.overwatch = false;
    alien.aimBonus = 0;
  }
  for (const alien of aliveAliens(state)) {
    if (!isStunned(alien)) continue;
    log(state, `${alien.name} без сознания: пропускает ход (осталось ${alien.stunTurns}).`);
  }
  state.contact = hasContact(state);
}

/** Один пришелец делает свой ход. Возвращает true, если остались ещё не ходившие. */
export function alienTurnStep(state: BattleState): boolean {
  if (state.outcome !== 'ongoing') return false;
  const aliens = activeAliens(state);
  const cursor = state.alienCursor ?? 0;
  if (cursor >= aliens.length) return false;
  state.alienCursor = cursor + 1;
  state.events = [];
  alienAct(state, aliens[cursor]);
  computeVisibility(state);
  state.contact = hasContact(state);
  checkOutcome(state);
  return state.outcome === 'ongoing' && (state.alienCursor ?? 0) < activeAliens(state).length;
}

/** Конец хода пришельцев: новый ход, восстановление отряда, урон от огня. */
export function finishAlienTurn(state: BattleState): void {
  state.alienCursor = 0;
  state.phase = 'player';
  state.events = [];
  if (state.outcome !== 'ongoing') return;

  state.turn += 1;

  // Оглушённые пришельцы приходят в себя: отсчёт идёт по ходам пришельцев.
  for (const alien of aliveAliens(state)) {
    if (!isStunned(alien)) continue;
    alien.stunTurns = Math.max(0, (alien.stunTurns ?? 0) - 1);
    log(
      state,
      alien.stunTurns > 0
        ? `${alien.name} ещё оглушён: очнётся через ${alien.stunTurns} ход(а).`
        : `${alien.name} пришёл в себя после стан-луча.`
    );
  }

  // Отсчёт реанимации: каждый новый ход игрока приближает бессознательного к смерти.
  for (const unit of state.units) {
    if (unit.faction !== 'xcom' || unit.alive || !unit.downed) continue;
    unit.bleedOut = (unit.bleedOut ?? 1) - 1;
    if (unit.bleedOut <= 0) {
      unit.downed = false;
      unit.bleedOut = 0;
      log(state, `${unit.name}: реанимацию не успели — боец погиб.`);
    } else {
      log(state, `${unit.name}: без сознания, до смерти ${unit.bleedOut} ход(а). Нужна аптечка рядом.`);
    }
  }

  for (const unit of aliveSquad(state)) {
    unit.tu = unit.maxTu;
    unit.energy = Math.min(unit.maxEnergy, unit.energy + 25);
    unit.morale = Math.min(100, unit.morale + 4);
    unit.overwatch = false;
  }

  // Огонь наносит урон в начале хода игрока.
  state.fires = state.fires
    .map((fire) => ({ ...fire, turns: fire.turns - 1 }))
    .filter((fire) => fire.turns > 0);
  for (const fire of state.fires) {
    for (const unit of state.units) {
      if (!unit.alive || unit.x !== fire.x || unit.y !== fire.y) continue;
      unit.hp -= 8;
      if (unit.hp <= 0) applyLethal(state, unit, 'в огне');
    }
  }

  computeVisibility(state);
  checkOutcome(state);
  log(state, `Ход ${state.turn}: отряд готов действовать.`);
}

/**
 * Ход без контакта: пришельцы только патрулируют (один шаг), отряд ищет их
 * и полностью восстанавливает очки действий. Пошаговый бой начинается после контакта.
 */
export function freeSearchTurn(state: BattleState): void {
  state.turn += 1;
  state.phase = 'player';
  state.events = [];
  for (const alien of aliveAliens(state)) patrolStep(state, alien);
  for (const unit of aliveSquad(state)) {
    unit.tu = unit.maxTu;
    unit.energy = Math.min(unit.maxEnergy, unit.energy + 12);
    unit.overwatch = false;
  }
  computeVisibility(state);
  state.contact = hasContact(state);
  log(
    state,
    state.contact
      ? `Ход ${state.turn}: пришельцы замечены — начинается бой.`
      : `Ход ${state.turn}: пришельцы не обнаружены, отряд продолжает поиск.`
  );
}

/** Полный ход пришельцев одним вызовом (для тестов и мгновенного режима). */
export function endTurn(state: BattleState): void {
  if (state.outcome !== 'ongoing') return;
  if (!hasContact(state)) {
    freeSearchTurn(state);
    return;
  }
  beginAlienTurn(state);
  while (alienTurnStep(state)) {
    if (state.outcome !== 'ongoing') break;
  }
  finishAlienTurn(state);
}

/** Оценка трофеев после боя. */
export function battleSalvage(state: BattleState): number {
  const dead = state.units.filter((u) => u.faction === 'alien' && !u.alive).length;
  return dead * 180 + (state.outcome === 'win' ? 250 : 0);
}

/** Трофеи боя: трупы пришельцев, обломки оружия, собранные артефакты. */
export function battleLoot(state: BattleState): Record<string, number> {
  const loot: Record<string, number> = { ...state.loot };
  const add = (id: string, count: number) => {
    if (count > 0) loot[id] = (loot[id] ?? 0) + count;
  };
  for (const unit of state.units) {
    if (unit.faction !== 'alien' || unit.alive) continue;
    // Ключ трупа берём по id пришельца: 'brute' — Броненосец, 'muton' — Мутон.
    const corpse = unit.alienId === 'brute' ? 'corpse_armored' : unit.alienId === 'muton' ? 'corpse_muton' : 'corpse_grey';
    add(corpse, 1);
    add('weapon_fragment', 1);
    add('alien_alloy', 1);
    if (unit.alienId === 'armored') add('ufo_power', 1);
  }
  if (state.outcome === 'win') {
    add('alien_alloy', 3);
    add('elerium', 2);
    add('ufo_power', 1);
  }
  return loot;
}
