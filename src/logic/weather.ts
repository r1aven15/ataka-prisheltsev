/** Параметры отрисовки погоды: один источник правды для сцены и тестов. */
import type { Weather } from './types';

export interface WeatherStyle {
  kind: 'rain' | 'snow' | 'dust' | 'fog';
  color: number;
  size: number;
  speed: number;
  drift: number;
  opacity: number;
  /** Длина штриха дождя; 0 — частицы точками. */
  streak: number;
  lightning: boolean;
}

export function weatherStyle(weather: Weather): WeatherStyle | null {
  switch (weather) {
    case 'rain':
      return { kind: 'rain', color: 0x9fc4d8, size: 0.075, speed: 22, drift: 1.5, opacity: 0.55, streak: 0.9, lightning: true };
    case 'snow':
      return { kind: 'snow', color: 0xeaf6ff, size: 0.09, speed: 2.6, drift: 0.8, opacity: 0.55, streak: 0, lightning: false };
    case 'dust':
      return { kind: 'dust', color: 0xd8b888, size: 0.1, speed: 1.8, drift: 2.6, opacity: 0.45, streak: 0, lightning: false };
    case 'fog':
      return { kind: 'fog', color: 0xbfd4e0, size: 0.16, speed: 0.7, drift: 0.4, opacity: 0.3, streak: 0, lightning: false };
    default:
      return null;
  }
}
