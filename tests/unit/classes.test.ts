import { describe, expect, it } from 'vitest';
import { createBattle, shotChance } from '../../src/logic/battle';
import { CLASSES, classForIndex, explosiveMultiplier, healMultiplier } from '../../src/logic/classes';
import { createGeo } from '../../src/logic/geoscape';
import type { BattleUnit, Soldier } from '../../src/logic/types';

const soldierWith = (classId: string | undefined, patch: Partial<Soldier['stats']> = {}): Soldier => {
  const geo = createGeo(1);
  const base = geo.soldiers[0];
  return { ...base, classId, stats: { ...base.stats, ...patch } };
};

const place = (battle: ReturnType<typeof createBattle>, unit: BattleUnit, x: number, y: number) => {
  unit.x = x;
  unit.y = y;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tile = battle.map.tiles[(y + dy) * battle.map.w + (x + dx)];
      if (!tile) continue;
      tile.object = null;
      tile.height = 0;
    }
  }
};

describe('классы бойцов', () => {
  it('шесть классов с уникальными id и бонусами', () => {
    expect(CLASSES).toHaveLength(6);
    expect(new Set(CLASSES.map((c) => c.id)).size).toBe(6);
    for (const cls of CLASSES) {
      expect(cls.name.length).toBeGreaterThan(3);
      expect(cls.passive.length).toBeGreaterThan(5);
    }
  });

  it('класс назначается по номеру бойца и повторяется по кругу', () => {
    expect(classForIndex(0).id).toBe('assault');
    expect(classForIndex(6).id).toBe('assault');
    expect(classForIndex(1).id).toBe('sniper');
  });

  it('бонус класса применяется при выходе на задание', () => {
    const sniper = soldierWith('sniper');
    const battle = createBattle({ seed: 3, soldiers: [sniper], alienIds: ['grey'] });
    const unit = battle.units.find((u) => u.id === sniper.id)!;
    const bonus = CLASSES.find((c) => c.id === 'sniper')!.bonus;
    expect(unit.classId).toBe('sniper');
    expect(unit.aim).toBe(Math.min(95, sniper.stats.aim + (bonus.aim ?? 0)));
  });

  it('снайпер точнее в прицельном режиме, пулемётчик мягче чувствует штраф тяжёлого ствола', () => {
    const soldier = soldierWith(undefined, { aim: 50 });
    const battle = createBattle({ seed: 5, soldiers: [soldier], alienIds: ['grey'] });
    const unit = battle.units.find((u) => u.faction === 'xcom')!;
    const alien = battle.units.find((u) => u.faction === 'alien')!;
    place(battle, unit, 10, 10);
    place(battle, alien, 13, 10);
    unit.aim = 50;
    alien.stance = 'stand';

    unit.classId = undefined;
    const base = shotChance(battle, unit.id, alien.id, 'aimed');
    unit.classId = 'sniper';
    const sniper = shotChance(battle, unit.id, alien.id, 'aimed');
    expect(sniper).toBe(Math.min(95, base + 10));

    unit.weaponId = 'heavy';
    unit.classId = undefined;
    const heavyBase = shotChance(battle, unit.id, alien.id, 'aimed');
    unit.classId = 'gunner';
    const gunner = shotChance(battle, unit.id, alien.id, 'aimed');
    expect(gunner).toBe(Math.min(95, heavyBase + 3));
  });

  it('медик лечит сильнее, инженер бьёт взрывчаткой сильнее', () => {
    expect(healMultiplier('medic')).toBeGreaterThan(1);
    expect(healMultiplier('assault')).toBe(1);
    expect(explosiveMultiplier('engineer')).toBeGreaterThan(1);
    expect(explosiveMultiplier('medic')).toBe(1);
  });
});
