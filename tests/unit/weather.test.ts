import { describe, expect, it } from 'vitest';
import { weatherStyle } from '../../src/logic/weather';

describe('погода', () => {
  it('ясно — без частиц', () => {
    expect(weatherStyle('clear')).toBeNull();
  });

  it('дождь рисуется штрихами и даёт молнии', () => {
    const rain = weatherStyle('rain')!;
    expect(rain.kind).toBe('rain');
    expect(rain.streak).toBeGreaterThan(0);
    expect(rain.lightning).toBe(true);
    expect(rain.speed).toBeGreaterThan(weatherStyle('snow')!.speed);
  });

  it('снег медленный и плотный, пыль сильно дрейфует', () => {
    const snow = weatherStyle('snow')!;
    const dust = weatherStyle('dust')!;
    expect(snow.streak).toBe(0);
    expect(snow.opacity).toBeGreaterThan(dust.opacity);
    expect(dust.drift).toBeGreaterThan(snow.drift);
  });

  it('туман — самый медленный слой', () => {
    const fog = weatherStyle('fog')!;
    expect(fog.speed).toBeLessThan(weatherStyle('snow')!.speed);
    expect(fog.lightning).toBe(false);
  });
});
