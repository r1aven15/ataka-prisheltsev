import { describe, expect, it } from 'vitest';
import { ambienceProfile } from '../../src/game/ambience';

describe('атмосфера боя', () => {
  it('у каждого биома свой тембр', () => {
    const forest = ambienceProfile('forest', 'clear');
    const ufo = ambienceProfile('ufo', 'clear');
    const city = ambienceProfile('city', 'clear');
    expect(forest.frequency).not.toBe(ufo.frequency);
    expect(ufo.filter).toBe('bandpass');
    expect(city.frequency).toBeLessThan(forest.frequency);
  });

  it('дождь делает шум выше и громче, снег — тише', () => {
    const clear = ambienceProfile('forest', 'clear');
    const rain = ambienceProfile('forest', 'rain');
    const snow = ambienceProfile('forest', 'snow');
    expect(rain.filter).toBe('highpass');
    expect(rain.frequency).toBeGreaterThan(clear.frequency);
    expect(rain.gain).toBeGreaterThan(clear.gain);
    expect(snow.gain).toBeLessThan(clear.gain);
  });

  it('пыльная буря и туман меняют профиль, а не падают', () => {
    const dust = ambienceProfile('desert', 'dust');
    const fog = ambienceProfile('port', 'fog');
    expect(dust.filter).toBe('bandpass');
    expect(dust.gain).toBeGreaterThan(ambienceProfile('desert', 'clear').gain);
    expect(fog.gain).toBeLessThan(ambienceProfile('port', 'clear').gain);
  });
});
