/** Сохранение прогресса в localStorage с версионированием. */
import type { BattleState, GeoState } from './types';

const KEY = 'ataka-save-v1';
export const SAVE_VERSION = 1;

export interface SaveData {
  version: number;
  savedAt: number;
  geo: GeoState;
  battle: BattleState | null;
}

const hasStorage = (): boolean => typeof localStorage !== 'undefined';

export function saveGame(geo: GeoState, battle: BattleState | null): boolean {
  if (!hasStorage()) return false;
  try {
    const data: SaveData = { version: SAVE_VERSION, savedAt: Date.now(), geo, battle };
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(): SaveData | null {
  if (!hasStorage()) return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as SaveData;
    if (data.version !== SAVE_VERSION || !data.geo) return null;
    return data;
  } catch {
    return null;
  }
}

export function clearSave(): void {
  if (!hasStorage()) return;
  localStorage.removeItem(KEY);
}

export function hasSave(): boolean {
  return loadGame() !== null;
}
