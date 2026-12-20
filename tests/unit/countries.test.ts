/** Мир: страны, финансирование, награды за спасение, наблюдение и свободный поиск. */
import { describe, expect, it } from 'vitest';
import { advanceTime, applyBattleReport, countryMission, createGeo, dailyFunding } from '../../src/logic/geoscape';
import {
  beginAlienTurn,
  createBattle,
  freeSearchTurn,
  hasContact,
  reactionFireAtMover,
  setOverwatch
} from '../../src/logic/battle';
import type { BattleState, GameMap, GeoState, Soldier } from '../../src/logic/types';

const geoWith = (patch: Partial<GeoState>): GeoState => ({ ...createGeo(7), ...patch });

const soldier = (id: string): Soldier => ({
  id,
  name: `Боец ${id}`,
  rank: 'рядовой',
  stats: { hp: 40, tu: 70, energy: 100, aim: 70, reaction: 80, strength: 30 },
  missions: 0,
  kills: 0,
  weaponId: 'rifle',
  armorId: 'armor_kevlar',
  items: [{ itemId: 'magazine', count: 2 }],
  alive: true
});

/** Открытая карта без препятствий: линия обзора всегда есть. */
const openMap = (w = 32, h = 12): GameMap => ({
  w,
  h,
  tiles: Array.from({ length: w * h }, () => ({ ground: 'grass' as const, height: 0, object: null, objHp: 0, cover: 0 })),
  spawn: [{ x: 2, y: 5 }],
  alienSpawn: [{ x: 27, y: 5 }],
  missionName: 'Полигон',
  pickups: []
});

describe('страны и финансирование', () => {
  it('в геоскейпе восемь спонсоров с разной паникой', () => {
    const geo = createGeo(7);
    expect(geo.countries).toHaveLength(8);
    expect(geo.countries.every((country) => country.funding > 0)).toBe(true);
  });

  it('паника уменьшает суточные поступления', () => {
    const calm = createGeo(7);
    const panicked = geoWith({ countries: calm.countries.map((country) => ({ ...country, panic: 90 })) });
    expect(dailyFunding(panicked)).toBeLessThan(dailyFunding(calm));
  });

  it('задание страны тем дороже, чем выше паника', () => {
    const geo = createGeo(7);
    const low = geoWith({ countries: geo.countries.map((c) => ({ ...c, panic: 5 })) });
    const high = geoWith({ countries: geo.countries.map((c) => ({ ...c, panic: 80 })) });
    expect(countryMission(high, 'ru')!.reward).toBeGreaterThan(countryMission(low, 'ru')!.reward);
  });

  it('победа в задании снижает панику и платит премию', () => {
    const geo = geoWith({ money: 1000 });
    const mission = countryMission(geo, 'jp')!;
    const next = applyBattleReport(
      geo,
      { outcome: 'win', missionName: mission.title, kills: 3, losses: 0, turns: 8, salvage: 200, countryId: 'jp' },
      {}
    );
    const japan = next.countries.find((country) => country.id === 'jp')!;
    expect(japan.panic).toBeLessThan(geo.countries.find((country) => country.id === 'jp')!.panic);
    expect(japan.saved).toBe(1);
    expect(next.money).toBeGreaterThanOrEqual(1000 + 200 + mission.reward);
    expect(next.log.some((line) => line.includes('премия'))).toBe(true);
  });

  it('поражение поднимает панику у всех спонсоров', () => {
    const geo = createGeo(7);
    const next = applyBattleReport(
      geo,
      { outcome: 'lose', missionName: 'Провал', kills: 0, losses: 2, turns: 5, salvage: 0, countryId: 'de' },
      {}
    );
    const germany = next.countries.find((country) => country.id === 'de')!;
    const other = next.countries.find((country) => country.id === 'fr')!;
    expect(germany.panic).toBeGreaterThan(geo.countries.find((country) => country.id === 'de')!.panic);
    expect(other.panic).toBeGreaterThan(geo.countries.find((country) => country.id === 'fr')!.panic);
  });

  it('сутки приносят финансирование и меняют панику', () => {
    const geo = createGeo(7);
    const next = advanceTime(geo, 1500, 3);
    expect(next.money).toBeGreaterThan(geo.money);
    expect(next.log.some((line) => line.includes('финансирование'))).toBe(true);
  });
});

describe('наблюдение и свободный поиск', () => {
  const battle = (): BattleState => createBattle({ seed: 42, soldiers: [soldier('s-1')], alienIds: ['grey'], map: openMap() });

  it('наблюдение включается только при запасе TU', () => {
    const state = battle();
    const unit = state.units[0];
    expect(setOverwatch(state, unit.id)).toBe(true);
    expect(unit.overwatch).toBe(true);
    unit.tu = 1;
    unit.overwatch = false;
    expect(setOverwatch(state, unit.id)).toBe(false);
  });

  it('в начале хода пришельцев наблюдение само не включается', () => {
    const state = battle();
    state.contact = true;
    beginAlienTurn(state);
    // Раньше бойцы вставали в наблюдение автоматически — и пришельцы всегда получали ответный огонь.
    expect(state.units[0].overwatch).toBeFalsy();
  });

  it('контакт появляется, когда боец видит пришельца', () => {
    const state = battle();
    expect(hasContact(state)).toBe(false);
    const alien = state.units.find((unit) => unit.faction === 'alien')!;
    const me = state.units[0];
    alien.x = me.x + 3;
    alien.y = me.y;
    expect(hasContact(state)).toBe(true);
  });

  it('без контакта ход пришельцев не наступает, TU восстанавливаются', () => {
    const state = battle();
    state.units[0].tu = 5;
    const alien = state.units.find((unit) => unit.faction === 'alien')!;
    const start = { x: alien.x, y: alien.y };
    freeSearchTurn(state);
    expect(state.phase).toBe('player');
    expect(state.units[0].tu).toBe(state.units[0].maxTu);
    expect(state.log[0]).toContain('поиск');
    // Пришельцы при этом патрулируют, а не стоят на месте.
    expect({ x: alien.x, y: alien.y }).not.toEqual(start);
  });

  it('реакционный огонь в наблюдении ранит движущегося пришельца', () => {
    let hits = 0;
    for (let attempt = 0; attempt < 25; attempt++) {
      const state = battle();
      const me = state.units[0];
      const alien = state.units.find((unit) => unit.faction === 'alien')!;
      alien.x = me.x + 2;
      alien.y = me.y;
      me.overwatch = true;
      me.tu = me.maxTu;
      const hpBefore = alien.hp;
      reactionFireAtMover(state, alien);
      if (!alien.alive || alien.hp < hpBefore) hits++;
    }
    expect(hits).toBeGreaterThan(0);
  });

  it('без наблюдения реакционного огня нет', () => {
    const state = battle();
    const me = state.units[0];
    const alien = state.units.find((unit) => unit.faction === 'alien')!;
    alien.x = me.x + 2;
    alien.y = me.y;
    me.overwatch = false;
    const hpBefore = alien.hp;
    for (let attempt = 0; attempt < 10; attempt++) reactionFireAtMover(state, alien);
    expect(alien.hp).toBe(hpBefore);
  });
});
