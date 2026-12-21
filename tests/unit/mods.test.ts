import { afterEach, describe, expect, it } from 'vitest';
import { loadModFiles, parseMod, parseModIndex, validateModLinks } from '../../src/logic/mods';
import { registry } from '../../src/logic/registry';
import { alienTurnStep, battleLoot, beginAlienTurn, createBattle, shotChance } from '../../src/logic/battle';
import { computeVisibility } from '../../src/logic/los';
import { createGeo, missionEnemies } from '../../src/logic/geoscape';
import type { BattleState } from '../../src/logic/types';

afterEach(() => registry.reset());

const weaponMod = {
  name: 'Тестовый мод',
  weapons: [
    {
      id: 'arc_rifle',
      name: 'Дуговой карабин',
      short: 'Дуга',
      damage: 34,
      aim: 12,
      tuShot: 44,
      tuSnap: 24,
      range: 15,
      ammo: 8,
      weight: 6,
      cost: 1400,
      tier: 2,
      desc: 'Тестовое оружие.'
    }
  ]
};

describe('JSON-моды', () => {
  it('принимает корректный файл и добавляет оружие', () => {
    const parsed = parseMod(weaponMod, 'arc.json');
    expect(parsed.issues).toEqual([]);
    expect(parsed.mod?.weapons).toHaveLength(1);

    const result = loadModFiles([{ file: 'arc.json', data: weaponMod }]);
    expect(result.issues).toEqual([]);
    expect(result.names).toEqual(['Тестовый мод']);
    expect(registry.weapon('arc_rifle').damage).toBe(34);
  });

  it('мод с существующим id меняет поля, а не дублирует запись', () => {
    const before = registry.get().weapons.length;
    const result = loadModFiles([
      { file: 'balance.json', data: { name: 'Баланс', weapons: [{ id: 'rifle', damage: 44 }] } }
    ]);
    expect(result.issues).toEqual([]);
    expect(registry.get().weapons).toHaveLength(before);
    expect(registry.weapon('rifle').damage).toBe(44);
  });

  it('отклоняет файл с опечаткой целиком', () => {
    const result = loadModFiles([
      { file: 'bad.json', data: { name: 'Плохой', weapons: [{ id: 'Bad ID', damage: 10 }] } }
    ]);
    expect(result.names).toEqual([]);
    expect(result.issues[0].file).toBe('bad.json');
    expect(registry.get().weapons.some((weapon) => weapon.id === 'Bad ID')).toBe(false);
  });

  it('требует числовые поля и хотя бы одну запись', () => {
    const missing = parseMod({ weapons: [{ id: 'arc_rifle', damage: 'много' }] }, 'x.json');
    expect(missing.mod).toBeNull();
    expect(missing.issues[0].message).toContain('damage');

    const empty = parseMod({ name: 'пусто' }, 'empty.json');
    expect(empty.mod).toBeNull();
  });

  it('не пропускает пришельца со ссылкой на несуществующее оружие', () => {
    const result = loadModFiles([
      {
        file: 'alien.json',
        data: {
          name: 'Чужой',
          aliens: [
            { id: 'phantom', name: 'Фантом', hp: 40, tu: 60, aim: 70, reaction: 40, armor: 10, weaponId: 'ghost_gun', psionic: false, dossier: 'x' }
          ]
        }
      }
    ]);
    expect(result.names).toEqual([]);
    expect(result.issues[0].message).toContain('ghost_gun');
    expect(registry.get().aliens.some((alien) => alien.id === 'phantom')).toBe(false);
  });

  it('разбирает индекс модов и отбрасывает не-JSON пути', () => {
    expect(parseModIndex({ mods: ['mods/a.json', 'mods/b.txt', 7] })).toEqual(['mods/a.json']);
    expect(parseModIndex({ mods: 'нет' })).toEqual([]);
  });

  it('проверка ссылок находит неизвестную тему исследования', () => {
    const issues = validateModLinks({
      ...registry.get(),
      research: [{ id: 'mod_x', name: 'X', cost: 10, requires: ['nope'], unlocks: [], dossier: '' }]
    });
    expect(issues[0].message).toContain('nope');
  });
});

describe('масштаб миссий', () => {
  it('на старте высаживаются два пришельца: первый бой должен быть посильным', () => {
    expect(missionEnemies(createGeo(1))).toEqual(['grey', 'grey']);
  });

  it('с ростом числа миссий отряд встречает больше врагов, но не больше шести', () => {
    const geo = { ...createGeo(1), stats: { missions: 5, wins: 0, losses: 0, kills: 0, ufosDown: 0 } };
    const early = missionEnemies(createGeo(1));
    const enemies = missionEnemies(geo);
    expect(enemies.length).toBeGreaterThan(early.length);
    expect(enemies.filter((id) => id === 'brute').length).toBeGreaterThanOrEqual(1);

    const late = { ...geo, stats: { ...geo.stats, missions: 30, wins: 10 } };
    expect(missionEnemies(late)).toHaveLength(6);
  });

  it('на сложности «сложно» добавляется пришелец', () => {
    const geo = createGeo(1, 'сложно');
    expect(missionEnemies(geo)).toHaveLength(3);
  });

  it('после семи миссий в бой выходит Мутон', () => {
    const geo = { ...createGeo(1), stats: { missions: 7, wins: 0, losses: 0, kills: 0, ufosDown: 0 } };
    expect(missionEnemies(geo)).toContain('muton');
  });
});

const makeBattle = (seed = 1): BattleState => {
  const geo = createGeo(seed);
  return createBattle({ seed, soldiers: geo.soldiers.slice(0, 4), alienIds: ['grey', 'grey', 'brute'] });
};

describe('мораль и боеприпасы ИИ', () => {
  it('низкая мораль снижает шанс попадания', () => {
    const battle = makeBattle(7);
    const soldier = battle.units.find((unit) => unit.faction === 'xcom')!;
    const alien = battle.units.find((unit) => unit.faction === 'alien')!;
    soldier.x = alien.x + 3;
    soldier.y = alien.y;
    soldier.morale = 100;
    const calm = shotChance(battle, soldier.id, alien.id, 'aimed');
    soldier.morale = 0;
    const shaken = shotChance(battle, soldier.id, alien.id, 'aimed');
    expect(shaken).toBeLessThan(calm);
    expect(calm - shaken).toBeGreaterThanOrEqual(20);
  });

  it('трофеи различают трупы Броненосца и Мутона', () => {
    const battle = makeBattle(3);
    const alien = battle.units.find((unit) => unit.faction === 'alien')!;
    alien.alienId = 'brute';
    alien.alive = false;
    expect(battleLoot(battle).corpse_armored).toBe(1);

    const withMuton = makeBattle(3);
    const muton = withMuton.units.find((unit) => unit.faction === 'alien')!;
    muton.alienId = 'muton';
    muton.alive = false;
    expect(battleLoot(withMuton).corpse_muton).toBe(1);
  });

  it('пришелец меняет магазин, когда патроны кончились', () => {
    const battle = makeBattle(11);
    const alien = battle.units.find((unit) => unit.faction === 'alien')!;
    const soldier = battle.units.find((unit) => unit.faction === 'xcom')!;
    soldier.x = alien.x + 2;
    soldier.y = alien.y;
    alien.ammo = 0;
    alien.ammoReserve = 20;
    computeVisibility(battle);
    beginAlienTurn(battle);
    alienTurnStep(battle);
    expect(alien.ammo + alien.ammoReserve).toBeLessThanOrEqual(20);
    expect(alien.ammo).toBeGreaterThan(0);
  });
});
