import { distance, isWalkable } from './grid';
import type { BattleState, GameMap, MissionObjective, MissionType } from './types';

export interface MissionTypeDef {
  id: MissionType;
  name: string;
  title: string;
  desc: string;
  goal: number;
}

/** Каталог целей: название для брифинга, текст задачи и числовой порог. */
export const MISSION_TYPES: Record<MissionType, MissionTypeDef> = {
  eliminate: {
    id: 'eliminate',
    name: 'Зачистка',
    title: 'Уничтожить противника',
    desc: 'Уничтожьте всех пришельцев на карте.',
    goal: 0
  },
  recover: {
    id: 'recover',
    name: 'Сбор',
    title: 'Собрать артефакты',
    desc: 'Подберите три артефакта из обломков.',
    goal: 3
  },
  capture: {
    id: 'capture',
    name: 'Захват',
    title: 'Взять пришельца живым',
    desc: 'Оглушите пришельца стан-лучом.',
    goal: 1
  },
  defend: {
    id: 'defend',
    name: 'Оборона',
    title: 'Держать периметр',
    desc: 'Продержитесь до подхода эвакуации.',
    goal: 6
  },
  hack: {
    id: 'hack',
    name: 'Взлом',
    title: 'Взломать терминал',
    desc: 'Дойдите до терминала в центре карты.',
    goal: 1
  },
  rescue: {
    id: 'rescue',
    name: 'Спасение',
    title: 'Освободить пилота',
    desc: 'Дойдите до сбитого пилота.',
    goal: 1
  },
  escort: {
    id: 'escort',
    name: 'Эскорт',
    title: 'Вывести пилота',
    desc: 'Освободите пилота и вернитесь всем отрядом в зону высадки.',
    goal: 1
  },
  boss: {
    id: 'boss',
    name: 'Босс',
    title: 'Уничтожить командира',
    desc: 'Убейте командира пришельцев.',
    goal: 1
  }
};

const ROTATION: MissionType[] = ['eliminate', 'recover', 'capture', 'hack', 'defend', 'rescue', 'escort'];

/** Тип миссии по номеру операции: каждая восьмая — бой с командиром. */
export function missionFor(seed: number, index: number): MissionType {
  if (index > 0 && index % 8 === 7) return 'boss';
  return ROTATION[Math.abs(Math.floor(seed) + index) % ROTATION.length];
}

/** Командир пришельцев: на шестнадцатой операции — королева, раньше — надзиратель. */
export function bossFor(index: number): string {
  return index > 0 && index % 16 === 15 ? 'queen' : 'overseer';
}

/** Точка интереса между высадкой и пришельцами, с поиском ближайшей проходимой клетки. */
export function missionPoint(map: GameMap): { x: number; y: number; r: number } {
  const from = map.spawn[0] ?? { x: Math.floor(map.w / 2), y: Math.floor(map.h / 2) };
  const to = map.alienSpawn[0] ?? from;
  const base = { x: Math.round((from.x + to.x) / 2), y: Math.round((from.y + to.y) / 2) };
  if (isWalkable(map, base.x, base.y)) return { ...base, r: 1.6 };
  for (let radius = 1; radius <= 14; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const x = base.x + dx;
        const y = base.y + dy;
        if (isWalkable(map, x, y)) return { x, y, r: 1.6 };
      }
    }
  }
  return { ...base, r: 1.6 };
}

export function createObjective(type: MissionType, map: GameMap, bossId?: string): MissionObjective {
  const def = MISSION_TYPES[type];
  const objective: MissionObjective = {
    type,
    title: def.title,
    desc: def.desc,
    goal: def.goal,
    progress: 0
  };
  if (type === 'defend') objective.turnsLeft = def.goal;
  if (type === 'hack' || type === 'rescue' || type === 'escort') objective.point = missionPoint(map);
  if (type === 'escort') {
    const spawn = map.spawn[0] ?? { x: 1, y: 1 };
    objective.zone = { x: spawn.x, y: spawn.y, r: 4.5 };
  }
  if (type === 'boss') objective.targetId = bossId;
  return objective;
}

const stunnedCount = (state: BattleState) =>
  state.units.filter((u) => u.faction === 'alien' && u.alive && (u.stunTurns ?? 0) > 0).length;

const reached = (state: BattleState, point: { x: number; y: number; r: number }) =>
  state.units.some((u) => u.faction === 'xcom' && u.alive && distance(u.x, u.y, point.x, point.y) <= point.r);

/** Пересчитывает счётчики цели: прогресс зависит от состояния боя, а не от действий UI. */
export function refreshObjective(state: BattleState): void {
  const objective = state.objective;
  if (!objective) return;
  switch (objective.type) {
    case 'recover':
      objective.progress = state.pickups.filter((p) => p.taken).length;
      break;
    case 'capture':
      objective.progress = stunnedCount(state);
      break;
    case 'hack':
    case 'rescue':
    case 'escort':
      if (objective.point && reached(state, objective.point)) objective.progress = 1;
      break;
    case 'boss':
      objective.progress = state.units.some((u) => u.id === objective.targetId && u.alive) ? 0 : 1;
      break;
    default:
      break;
  }
}

export function objectiveComplete(state: BattleState): boolean {
  const objective = state.objective;
  if (!objective) return false;
  if (objective.type === 'eliminate') {
    return state.units.filter((u) => u.faction === 'alien' && u.alive && (u.stunTurns ?? 0) <= 0).length === 0;
  }
  if (objective.type === 'defend') return (objective.turnsLeft ?? 0) <= 0;
  if (objective.type === 'escort') {
    if (objective.progress < 1 || !objective.zone) return false;
    const squad = state.units.filter((u) => u.faction === 'xcom' && u.alive);
    return squad.length > 0 && squad.every((u) => distance(u.x, u.y, objective.zone!.x, objective.zone!.y) <= objective.zone!.r);
  }
  return objective.progress >= objective.goal;
}

/** Строка цели для шапки боя. */
export function objectiveSummary(state: BattleState): string {
  const objective = state.objective;
  if (!objective) return '';
  if (objective.type === 'eliminate') {
    const left = state.units.filter((u) => u.faction === 'alien' && u.alive && (u.stunTurns ?? 0) <= 0).length;
    return `${objective.title}: осталось ${left}`;
  }
  if (objective.type === 'defend') return `${objective.title}: ${Math.max(0, objective.turnsLeft ?? 0)} ход.`;
  if (objective.type === 'boss') return objective.progress >= 1 ? 'Командир уничтожен' : 'Командир жив';
  return `${objective.title}: ${Math.min(objective.progress, objective.goal)}/${objective.goal}`;
}

/** Победа над королевой закрывает кампанию: надзиратель — только рядовой командир. */
export function campaignComplete(state: BattleState): boolean {
  const objective = state.objective;
  if (state.outcome !== 'win' || objective?.type !== 'boss') return false;
  return state.units.some((u) => u.id === objective.targetId && u.alienId === 'queen');
}
