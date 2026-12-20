/** Выбор качества графики и адаптивное разрешение — чистая логика без DOM, покрыта тестами. */
import type { Quality } from './theme';

export interface DeviceInfo {
  /** Плотность пикселей экрана. */
  dpr: number;
  /** Число логических ядер. */
  cores: number;
  /** Мобильный/тач-браузер. */
  mobile: boolean;
}

/** Стартовое качество: мобильные и слабые машины не должны получать 2048-е тени и SMAA. */
export function initialQuality(device: DeviceInfo): Quality {
  if (device.mobile) return 'medium';
  if (device.cores <= 4 || device.dpr >= 2.6) return 'medium';
  return 'high';
}

/** Предел pixel ratio для качества: экономит заливку на Retina-экранах. */
export function pixelRatioCap(quality: Quality): number {
  return quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1;
}

/**
 * Следующий pixel ratio по фактическому FPS.
 * Понижаем быстро (раз в 2 с), повышаем осторожно (раз в 5 с), чтобы картинка не «дышала».
 */
export function nextPixelRatio(current: number, fps: number, secondsSinceChange: number, cap: number): number {
  const clamped = Math.max(1, Math.min(cap, current));
  if (fps < 45 && secondsSinceChange >= 2 && clamped > 1) return Math.max(1, clamped - 0.5);
  if (fps > 57 && secondsSinceChange >= 5 && clamped < cap) return Math.min(cap, clamped + 0.5);
  return clamped;
}

/** Скользящее среднее FPS: сглаживает одиночные просадки от сборки мусора. */
export class FpsMeter {
  private value = 60;

  sample(dt: number): number {
    if (dt > 0) this.value = this.value * 0.9 + (1 / dt) * 0.1;
    return this.value;
  }

  get fps(): number {
    return this.value;
  }
}
