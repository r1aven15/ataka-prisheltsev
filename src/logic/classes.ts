/** Классы бойцов: пассивные бонусы и роль в отряде. */
import type { Soldier } from './types';

export type ClassId = 'assault' | 'sniper' | 'gunner' | 'medic' | 'engineer' | 'psion';

export interface SoldierClass {
  id: ClassId;
  name: string;
  short: string;
  desc: string;
  /** Пассивные бонусы, которые применяются при выходе на задание. */
  bonus: { hp?: number; tu?: number; aim?: number; reaction?: number };
  passive: string;
}

export const CLASSES: SoldierClass[] = [
  {
    id: 'assault',
    name: 'Штурмовик',
    short: 'Штурм',
    desc: 'Идёт первым, работает в упор и выбивает пришельцев из укрытий.',
    bonus: { hp: 4, tu: 2 },
    passive: '+10 % урона по цели ближе 5 клеток'
  },
  {
    id: 'sniper',
    name: 'Снайпер',
    short: 'Снайп',
    desc: 'Держит дистанцию, прицельный выстрел точнее и бьёт по уязвимым местам.',
    bonus: { aim: 6 },
    passive: '+10 к шансу при прицельном выстреле'
  },
  {
    id: 'gunner',
    name: 'Пулемётчик',
    short: 'Пулем',
    desc: 'Тяжёлое оружие и плотный огонь: прикрывает отход и держит коридоры.',
    bonus: { hp: 10, tu: -2 },
    passive: '+10 HP, штраф тяжёлого оружия вдвое меньше'
  },
  {
    id: 'medic',
    name: 'Медик',
    short: 'Медик',
    desc: 'Держит отряд живым: аптечка и реанимация работают лучше.',
    bonus: { hp: 2 },
    passive: '+25 % к лечению и реанимации'
  },
  {
    id: 'engineer',
    name: 'Инженер',
    short: 'Инж',
    desc: 'Взрывчатка, турели и взлом: вскрывает укрепления и технику.',
    bonus: { tu: 2 },
    passive: '+15 % урона гранат и ракет'
  },
  {
    id: 'psion',
    name: 'Псионик',
    short: 'Псион',
    desc: 'Держит мораль отряда и первым чувствует пси-атаки.',
    bonus: { aim: 2, reaction: 3 },
    passive: 'мораль отряда +5, пси-урон по нему слабее'
  }
];

export const CLASS_BY_ID: Record<string, SoldierClass> = Object.fromEntries(CLASSES.map((c) => [c.id, c]));

export function classById(id: string | undefined): SoldierClass | undefined {
  return id ? CLASS_BY_ID[id] : undefined;
}

/** Класс по номеру бойца: отряд всегда получает разные роли. */
export function classForIndex(index: number): SoldierClass {
  return CLASSES[Math.abs(index) % CLASSES.length];
}

export function soldierClass(soldier: Pick<Soldier, 'classId'>): SoldierClass | undefined {
  return classById(soldier.classId);
}

/** Множитель лечения: медик лечит заметно сильнее. */
export const healMultiplier = (classId: string | undefined): number => (classId === 'medic' ? 1.25 : 1);

/** Множитель урона от взрывчатки: инженер собирает гранаты эффективнее. */
export const explosiveMultiplier = (classId: string | undefined): number => (classId === 'engineer' ? 1.15 : 1);
