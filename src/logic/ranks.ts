/** Звания бойцов: опыт, повышения и бонусы к характеристикам и снаряжению. */
import type { Soldier } from './types';

export interface RankBonus {
  hp: number;
  tu: number;
  aim: number;
  reaction: number;
  grenades: number;
  medkits: number;
}

export interface Rank {
  id: string;
  name: string;
  /** Порог опыта: миссии × 2 + убийства × 3. */
  xp: number;
  bonus: RankBonus;
  note: string;
}

const NO_BONUS: RankBonus = { hp: 0, tu: 0, aim: 0, reaction: 0, grenades: 0, medkits: 0 };

export const RANKS: Rank[] = [
  { id: 'private', name: 'рядовой', xp: 0, bonus: NO_BONUS, note: 'штатное снаряжение' },
  { id: 'corporal', name: 'ефрейтор', xp: 6, bonus: { hp: 2, tu: 2, aim: 2, reaction: 1, grenades: 1, medkits: 0 }, note: '+1 граната' },
  { id: 'sergeant', name: 'сержант', xp: 16, bonus: { hp: 3, tu: 3, aim: 3, reaction: 2, grenades: 1, medkits: 1 }, note: '+1 граната, +1 аптечка' },
  { id: 'lieutenant', name: 'лейтенант', xp: 30, bonus: { hp: 4, tu: 4, aim: 4, reaction: 2, grenades: 2, medkits: 1 }, note: '+2 гранаты' },
  { id: 'captain', name: 'капитан', xp: 50, bonus: { hp: 5, tu: 5, aim: 5, reaction: 3, grenades: 2, medkits: 1 }, note: '+2 гранаты' },
  { id: 'major', name: 'майор', xp: 75, bonus: { hp: 6, tu: 6, aim: 6, reaction: 4, grenades: 3, medkits: 2 }, note: '+3 гранаты' },
  { id: 'colonel', name: 'полковник', xp: 105, bonus: { hp: 8, tu: 8, aim: 8, reaction: 5, grenades: 3, medkits: 2 }, note: '+3 гранаты' }
];

export const soldierXp = (soldier: Pick<Soldier, 'missions' | 'kills'>): number =>
  soldier.missions * 2 + soldier.kills * 3;

export function rankIndexForXp(xp: number): number {
  let index = 0;
  for (let i = 0; i < RANKS.length; i++) if (xp >= RANKS[i].xp) index = i;
  return index;
}

export const rankForXp = (xp: number): Rank => RANKS[rankIndexForXp(xp)];

/** Текущее звание: по `rankId`, а в старых сохранениях — по названию. */
export function rankIndexOf(soldier: Soldier): number {
  const byId = RANKS.findIndex((rank) => rank.id === soldier.rankId);
  if (byId >= 0) return byId;
  const byName = RANKS.findIndex((rank) => rank.name === soldier.rank);
  return byName >= 0 ? byName : 0;
}

const clampStat = (value: number, max: number) => Math.min(max, value);

function addItems(current: Soldier['items'], itemId: string, count: number): Soldier['items'] {
  if (count <= 0) return current;
  const items = current.map((entry) => ({ ...entry }));
  const existing = items.find((entry) => entry.itemId === itemId);
  if (existing) existing.count += count;
  else items.push({ itemId, count });
  return items;
}

/**
 * Повышает бойца, если опыта хватает. Бонусы начисляются только за новые звания,
 * поэтому повторный вызов безопасен: ранг хранится в `rankId`.
 */
export function applyPromotion(soldier: Soldier): Soldier {
  const current = rankIndexOf(soldier);
  const target = rankIndexForXp(soldierXp(soldier));
  if (target <= current) {
    return { ...soldier, rank: RANKS[current].name, rankId: RANKS[current].id };
  }
  const stats = { ...soldier.stats };
  let grenades = 0;
  let medkits = 0;
  for (let i = current + 1; i <= target; i++) {
    const bonus = RANKS[i].bonus;
    stats.hp += bonus.hp;
    stats.tu += bonus.tu;
    stats.aim = clampStat(stats.aim + bonus.aim, 95);
    stats.reaction = clampStat(stats.reaction + bonus.reaction, 90);
    grenades += bonus.grenades;
    medkits += bonus.medkits;
  }
  return {
    ...soldier,
    stats,
    rank: RANKS[target].name,
    rankId: RANKS[target].id,
    items: addItems(addItems(soldier.items, 'grenade', grenades), 'medkit', medkits)
  };
}

/** Сколько опыта осталось до следующего звания (null — боец уже полковник). */
export function xpToNext(soldier: Soldier): { have: number; need: number; next: Rank } | null {
  const index = rankIndexOf(soldier);
  if (index >= RANKS.length - 1) return null;
  const next = RANKS[index + 1];
  return { have: soldierXp(soldier), need: next.xp, next };
}

/** Готовый к показу бонус звания: «+2 HP, +1 граната». */
export function rankBonusText(rank: Rank): string {
  const parts: string[] = [];
  const b = rank.bonus;
  if (b.hp) parts.push(`+${b.hp} HP`);
  if (b.tu) parts.push(`+${b.tu} TU`);
  if (b.aim) parts.push(`+${b.aim} меткости`);
  if (b.reaction) parts.push(`+${b.reaction} реакции`);
  if (b.grenades) parts.push(`+${b.grenades} гранат`);
  if (b.medkits) parts.push(`+${b.medkits} аптечек`);
  return parts.join(', ') || 'без бонусов';
}
