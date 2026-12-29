/** Визуальные роли бойцов: цвет брони, значок и подпись в HUD. На логику боя не влияют. */
import type { BattleUnit } from '../logic/types';

export type SoldierRole = 'assault' | 'sniper' | 'medic' | 'heavy';

/** Цвета ролей для моделей (0xRRGGBB) и для интерфейса (CSS). */
export const ROLE_COLORS: Record<SoldierRole, number> = {
  assault: 0xff8a3c,
  sniper: 0x58a6ff,
  medic: 0x5cf0a0,
  heavy: 0xffd24a
};

export const ROLE_CSS: Record<SoldierRole, string> = {
  assault: '#ff8a3c',
  sniper: '#58a6ff',
  medic: '#5cf0a0',
  heavy: '#ffd24a'
};

export const ROLE_NAMES: Record<SoldierRole, string> = {
  assault: 'Штурмовик',
  sniper: 'Снайпер',
  medic: 'Медик',
  heavy: 'Тяжёлый'
};

/** Роль по оружию и снаряжению: только для вида, боевые характеристики не меняются. */
export function soldierRole(unit: Pick<BattleUnit, 'weaponId' | 'aim' | 'rockets' | 'medkits'>): SoldierRole {
  const weapon = unit.weaponId;
  if (weapon === 'heavy' || weapon === 'heavy_plasma' || weapon === 'rocket' || (unit.rockets ?? 0) > 0) return 'heavy';
  if ((unit.medkits ?? 0) >= 2) return 'medic';
  if (weapon === 'laser' || weapon === 'plasma') return 'sniper';
  if (weapon === 'pistol') return 'assault';
  if (unit.aim >= 66) return 'sniper';
  return 'assault';
}
