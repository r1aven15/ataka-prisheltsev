/** Графика: выбор качества, адаптивное разрешение и акценты отряда. */
import { describe, expect, it } from 'vitest';
import { FpsMeter, initialQuality, nextPixelRatio, pixelRatioCap } from '../../src/game/quality';
import { accentIndex, armorTier, SOLDIER_ACCENTS } from '../../src/game/models';
import { ROLE_COLORS, ROLE_CSS, ROLE_NAMES, soldierRole } from '../../src/game/roles';

describe('качество графики', () => {
  it('на телефоне и слабых машинах не включает высокий уровень', () => {
    expect(initialQuality({ dpr: 3, cores: 8, mobile: true })).toBe('medium');
    expect(initialQuality({ dpr: 1, cores: 4, mobile: false })).toBe('medium');
    expect(initialQuality({ dpr: 2.75, cores: 12, mobile: false })).toBe('medium');
  });

  it('на десктопе с запасом даёт высокое качество', () => {
    expect(initialQuality({ dpr: 1, cores: 8, mobile: false })).toBe('high');
  });

  it('предел pixel ratio соответствует уровню', () => {
    expect(pixelRatioCap('high')).toBe(2);
    expect(pixelRatioCap('medium')).toBe(1.5);
    expect(pixelRatioCap('low')).toBe(1);
  });

  it('разрешение снижается быстро, а растёт осторожно', () => {
    // Просадка: шаг вниз возможен уже через 2 секунды.
    expect(nextPixelRatio(2, 30, 2.1, 2)).toBe(1.5);
    // Стабильные 60 FPS: вверх не раньше чем через 5 секунд.
    expect(nextPixelRatio(1.5, 60, 3, 2)).toBe(1.5);
    expect(nextPixelRatio(1.5, 60, 5.1, 2)).toBe(2);
  });

  it('не выходит за границы и не дёргается без причины', () => {
    expect(nextPixelRatio(1, 20, 10, 2)).toBe(1);
    expect(nextPixelRatio(2, 60, 10, 2)).toBe(2);
    expect(nextPixelRatio(1.5, 50, 0.5, 2)).toBe(1.5);
  });

  it('счётчик FPS сглаживает одиночные провалы', () => {
    const meter = new FpsMeter();
    for (let i = 0; i < 30; i++) meter.sample(1 / 60);
    const steady = meter.fps;
    meter.sample(1 / 5);
    expect(steady).toBeGreaterThan(55);
    expect(meter.fps).toBeLessThan(steady);
    expect(meter.fps).toBeGreaterThan(45);
  });
});

describe('модели бойцов', () => {
  it('акцент зависит от имени и стабилен', () => {
    expect(accentIndex('Иванов А.')).toBe(accentIndex('Иванов А.'));
    expect(accentIndex('Иванов А.')).toBeLessThan(SOLDIER_ACCENTS.length);
    const names = ['Иванов А.', 'Соколова М.', 'Кузнецов Д.', 'Лебедева О.', 'Орлов С.'];
    const unique = new Set(names.map((name) => accentIndex(name)));
    expect(unique.size).toBeGreaterThan(2);
  });

  it('тир брони считается по проценту защиты', () => {
    expect(armorTier(0)).toBe(0);
    expect(armorTier(20)).toBe(1);
    expect(armorTier(40)).toBe(2);
    expect(armorTier(55)).toBe(2);
  });
});

describe('роли бойцов', () => {
  it('роль зависит от оружия и снаряжения', () => {
    const base = { aim: 60, rockets: 0, medkits: 1 };
    expect(soldierRole({ ...base, weaponId: 'rifle' })).toBe('assault');
    expect(soldierRole({ ...base, weaponId: 'rifle', aim: 70 })).toBe('sniper');
    expect(soldierRole({ ...base, weaponId: 'laser' })).toBe('sniper');
    expect(soldierRole({ ...base, weaponId: 'heavy' })).toBe('heavy');
    expect(soldierRole({ ...base, weaponId: 'rifle', rockets: 1 })).toBe('heavy');
    expect(soldierRole({ ...base, weaponId: 'pistol', medkits: 2 })).toBe('medic');
  });

  it('у каждой роли свой цвет и название', () => {
    expect(new Set(Object.values(ROLE_COLORS)).size).toBe(4);
    expect(new Set(Object.values(ROLE_CSS)).size).toBe(4);
    expect(Object.values(ROLE_NAMES).every(Boolean)).toBe(true);
  });
});
