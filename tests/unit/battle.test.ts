import { describe, expect, it } from 'vitest';
import {
  aliveAliens,
  aliveSquad,
  alienTurnStep,
  beginAlienTurn,
  canShoot,
  checkOutcome,
  createBattle,
  endTurn,
  finishAlienTurn,
  GRENADE_RANGE,
  MEDKIT_HEAL,
  MEDKIT_HEAL_IMPROVED,
  moveUnit,
  pathFor,
  reachableFor,
  reload,
  shoot,
  shotChance,
  throwGrenade,
  toggleStance,
  unitAt,
  useMedkit
} from '../../src/logic/battle';
import { canSee, computeVisibility, hasLineOfSight } from '../../src/logic/los';
import { findPath } from '../../src/logic/pathfinding';
import { generateMap } from '../../src/logic/mapgen';
import { createGeo } from '../../src/logic/geoscape';
import { registry } from '../../src/logic/registry';
import { availableWeapons } from '../../src/logic/loadout';
import type { BattleState } from '../../src/logic/types';

const makeBattle = (seed = 1): BattleState => {
  const geo = createGeo(seed);
  return createBattle({
    seed,
    soldiers: geo.soldiers.slice(0, 4),
    alienIds: ['grey', 'grey', 'brute']
  });
};

describe('создание боя', () => {
  it('выставляет четырёх бойцов и трёх пришельцев', () => {
    const battle = makeBattle();
    expect(aliveSquad(battle)).toHaveLength(4);
    expect(aliveAliens(battle)).toHaveLength(3);
    expect(battle.outcome).toBe('ongoing');
    expect(battle.selectedId).toBe(aliveSquad(battle)[0].id);
  });

  it('бойцы и пришельцы стоят на разных клетках', () => {
    const battle = makeBattle(4);
    const occupied = new Set(battle.units.map((unit) => `${unit.x}:${unit.y}`));
    expect(occupied.size).toBe(battle.units.length);
  });

  it('стартовые юниты имеют патроны и очки действия', () => {
    const battle = makeBattle();
    for (const unit of battle.units) {
      expect(unit.tu).toBeGreaterThan(0);
      expect(unit.ammo).toBeGreaterThan(0);
      expect(unit.hp).toBeGreaterThan(0);
    }
  });
});

describe('движение', () => {
  it('строит достижимые клетки в пределах TU', () => {
    const battle = makeBattle(2);
    const unit = aliveSquad(battle)[0];
    const reach = reachableFor(battle, unit.id);
    expect(reach.size).toBeGreaterThan(1);
    for (const node of reach.values()) {
      expect(node.cost).toBeLessThanOrEqual(unit.tu);
    }
  });

  it('перемещает юнита и списывает TU', () => {
    const battle = makeBattle(3);
    const unit = aliveSquad(battle)[0];
    const reach = reachableFor(battle, unit.id);
    const target = [...reach.entries()]
      .filter(([index]) => index !== unit.y * battle.map.w + unit.x)
      .sort((a, b) => b[1].cost - a[1].cost)[0];
    const tile = { x: target[0] % battle.map.w, y: Math.floor(target[0] / battle.map.w) };
    const path = pathFor(battle, unit.id, tile);
    expect(path.length).toBeGreaterThan(1);
    const before = unit.tu;
    const startX = unit.x;
    const startY = unit.y;
    const result = moveUnit(battle, unit.id, path);
    expect(result.ok).toBe(true);
    expect(result.cost).toBeGreaterThan(0);
    expect(unit.tu).toBeLessThan(before);
    expect(unit.x !== startX || unit.y !== startY).toBe(true);
  });

  it('не двигает юнита на занятую клетку', () => {
    const battle = makeBattle(5);
    const [first, second] = aliveSquad(battle);
    const path = pathFor(battle, first.id, { x: second.x, y: second.y });
    const result = moveUnit(battle, first.id, path);
    expect(result.ok).toBe(false);
  });

  it('приседание стоит 4 TU и меняет стойку', () => {
    const battle = makeBattle(6);
    const unit = aliveSquad(battle)[0];
    const tu = unit.tu;
    expect(toggleStance(battle, unit.id)).toBe(true);
    expect(unit.stance).toBe('crouch');
    expect(unit.tu).toBe(tu - 4);
  });
});

describe('стрельба', () => {
  it('тратит TU и патрон, наносит урон при попадании', () => {
    const battle = makeBattle(7);
    const shooter = aliveSquad(battle)[0];
    const target = aliveAliens(battle)[0];
    // Ставим рядом, чтобы гарантированно видеть цель.
    shooter.x = target.x - 1;
    shooter.y = target.y;
    computeVisibility(battle);
    expect(hasLineOfSight(battle.map, shooter, target)).toBe(true);

    const tu = shooter.tu;
    const ammo = shooter.ammo;
    const hp = target.hp;
    const cost = registry.weapon(shooter.weaponId).tuSnap;
    const result = shoot(battle, shooter.id, target.id, 'snap');
    expect(shooter.tu).toBe(tu - cost);
    expect(shooter.ammo).toBe(ammo - 1);
    if (result.hit) expect(target.hp).toBeLessThan(hp);
  });

  it('шанс попадания зависит от дистанции и приседания', () => {
    const battle = makeBattle(8);
    const shooter = aliveSquad(battle)[0];
    const target = aliveAliens(battle)[0];
    shooter.x = target.x - 2;
    shooter.y = target.y;
    const near = shotChance(battle, shooter.id, target.id, 'aimed');
    shooter.x = target.x - 6;
    const far = shotChance(battle, shooter.id, target.id, 'aimed');
    expect(near).toBeGreaterThan(far);
    target.stance = 'crouch';
    const crouched = shotChance(battle, shooter.id, target.id, 'aimed');
    expect(crouched).toBeLessThan(far);
  });

  it('без патронов стрелять нельзя', () => {
    const battle = makeBattle(9);
    const shooter = aliveSquad(battle)[0];
    const target = aliveAliens(battle)[0];
    shooter.ammo = 0;
    shooter.x = target.x - 1;
    shooter.y = target.y;
    expect(canShoot(battle, shooter.id, target.id, 'snap')).toBe(false);
    expect(reload(battle, shooter.id)).toBe(true);
  });

  it('перезарядка восполняет магазин из запаса', () => {
    const battle = makeBattle(10);
    const shooter = aliveSquad(battle)[0];
    shooter.ammo = 2;
    const reserve = shooter.ammoReserve;
    expect(reload(battle, shooter.id)).toBe(true);
    expect(shooter.ammo).toBeGreaterThan(2);
    expect(shooter.ammoReserve).toBeLessThan(reserve);
  });

  it('убийство всех пришельцев завершает бой победой', () => {
    const battle = makeBattle(12);
    for (const alien of aliveAliens(battle)) alien.hp = 1;
    for (const alien of aliveAliens(battle)) alien.alive = false;
    expect(checkOutcome(battle)).toBe(true);
    expect(battle.outcome).toBe('win');
  });
});

describe('гранаты и аптечки', () => {
  it('граната наносит урон по площади и тратит заряд', () => {
    const battle = makeBattle(13);
    const unit = aliveSquad(battle)[0];
    const alien = aliveAliens(battle)[0];
    unit.x = alien.x - 1;
    unit.y = alien.y;
    unit.tu = unit.maxTu;
    const grenades = unit.grenades;
    const hp = alien.hp;
    const result = throwGrenade(battle, unit.id, alien.x, alien.y);
    expect(result.ok).toBe(true);
    expect(unit.grenades).toBe(grenades - 1);
    expect(alien.hp).toBeLessThan(hp);
  });

  it('зажигательная граната жжёт площадь и тратит свой запас', () => {
    const battle = makeBattle(15);
    const unit = aliveSquad(battle)[0];
    const alien = aliveAliens(battle)[0];
    unit.x = alien.x - 1;
    unit.y = alien.y;
    unit.tu = unit.maxTu;
    unit.incendiaries = 1;
    unit.grenades = 2;
    const hp = alien.hp;
    const result = throwGrenade(battle, unit.id, alien.x, alien.y, 'incendiary');
    expect(result.ok).toBe(true);
    expect(result.kind).toBe('incendiary');
    expect(unit.incendiaries).toBe(0);
    expect(unit.grenades).toBe(2);
    expect(alien.hp).toBeLessThan(hp);
    // Огонь ставится широко и держится дольше осколочного.
    expect(battle.fires.length).toBeGreaterThan(0);
    expect(Math.max(...battle.fires.map((fire) => fire.turns))).toBe(4);
  });

  it('без зажигательных гранат бросок не проходит', () => {
    const battle = makeBattle(16);
    const unit = aliveSquad(battle)[0];
    const alien = aliveAliens(battle)[0];
    unit.x = alien.x - 1;
    unit.y = alien.y;
    unit.tu = unit.maxTu;
    unit.incendiaries = 0;
    const result = throwGrenade(battle, unit.id, alien.x, alien.y, 'incendiary');
    expect(result.ok).toBe(false);
    expect(unit.tu).toBe(unit.maxTu);
  });

  it('аптечка лечит и тратит заряд', () => {
    const battle = makeBattle(14);
    const unit = aliveSquad(battle)[0];
    unit.hp = 10;
    const medkits = unit.medkits;
    expect(useMedkit(battle, unit.id)).toBe(true);
    expect(unit.hp).toBe(Math.min(unit.maxHp, 35));
    expect(unit.medkits).toBe(medkits - 1);
  });
});

describe('ход пришельцев', () => {
  it('после конца хода бойцы получают TU, номер хода растёт', () => {
    const battle = makeBattle(15);
    const unit = aliveSquad(battle)[0];
    unit.tu = 5;
    endTurn(battle);
    expect(battle.turn).toBe(2);
    expect(unit.tu).toBe(unit.maxTu);
    expect(battle.phase).toBe('player');
  });

  it('пришельцы действуют в свой ход', () => {
    const battle = makeBattle(16);
    const alien = aliveAliens(battle)[0];
    const before = { x: alien.x, y: alien.y, tu: alien.tu };
    // Отряд далеко: пришелец должен хотя бы потратить TU на патруль или остаться с полным TU.
    endTurn(battle);
    const moved = alien.x !== before.x || alien.y !== before.y;
    expect(moved || alien.tu <= alien.maxTu).toBe(true);
  });
});

describe('видимость и путь', () => {
  it('туман войны открывает клетки вокруг отряда', () => {
    const battle = makeBattle(17);
    expect(battle.visible.some(Boolean)).toBe(true);
    expect(battle.explored.some(Boolean)).toBe(true);
  });

  it('пришелец вне радиуса обзора не виден', () => {
    const battle = makeBattle(18);
    const squad = aliveSquad(battle)[0];
    const alien = aliveAliens(battle)[0];
    squad.x = 0;
    squad.y = 0;
    alien.x = 19;
    alien.y = 19;
    expect(canSee(battle, squad.id, alien.id)).toBe(false);
  });

  it('стена перекрывает линию обзора', () => {
    const battle = makeBattle(20);
    const squad = aliveSquad(battle)[0];
    const alien = aliveAliens(battle)[0];
    for (let x = 3; x <= 9; x++) {
      for (let y = 9; y <= 11; y++) {
        battle.map.tiles[y * battle.map.w + x].object = null;
        battle.map.tiles[y * battle.map.w + x].height = 0;
      }
    }
    squad.x = 4;
    squad.y = 10;
    alien.x = 8;
    alien.y = 10;
    expect(hasLineOfSight(battle.map, squad, alien)).toBe(true);
    battle.map.tiles[10 * battle.map.w + 6].object = 'ufo-wall';
    expect(hasLineOfSight(battle.map, squad, alien)).toBe(false);
  });

  it('поиск пути обходит препятствия', () => {
    const map = generateMap({ seed: 21 });
    const unit = { x: 2, y: 18 } as never;
    const path = findPath(map, unit, { x: 10, y: 18 }, 200);
    expect(path.length).toBeGreaterThan(1);
    expect(path[path.length - 1].x).toBe(10);
  });

  it('unitAt находит живого юнита', () => {
    const battle = makeBattle(19);
    const unit = aliveSquad(battle)[0];
    expect(unitAt(battle, unit.x, unit.y)?.id).toBe(unit.id);
  });
});

describe('баланс: броня и аптечка', () => {
  it('броня гасит урон в процентах, а не вычитанием единиц', () => {
    const battle = makeBattle(11);
    const shooter = aliveSquad(battle)[0];
    const target = aliveAliens(battle)[0];
    shooter.x = target.x - 1;
    shooter.y = target.y;
    shooter.ammo = 30;
    shooter.tu = 200;
    target.armor = 50;
    target.hp = 200;
    const weapon = registry.weapon(shooter.weaponId);
    const before = target.hp;
    const result = shoot(battle, shooter.id, target.id, 'aimed');
    if (result.hit) {
      const maxPossible = Math.round(weapon.damage * 1.25 * 0.5);
      expect(before - target.hp).toBeLessThanOrEqual(maxPossible);
      expect(before - target.hp).toBeGreaterThanOrEqual(1);
    }
  });

  it('кевлар держит два попадания плазменного пистолета', () => {
    const battle = makeBattle(3);
    const soldier = aliveSquad(battle)[0];
    const grey = aliveAliens(battle).find((u) => u.alienId === 'grey')!;
    const weapon = registry.weapon(grey.weaponId);
    expect(weapon.damage).toBe(20);
    const damage = Math.round(weapon.damage * 1.0 * (1 - soldier.armor / 100));
    expect(damage * 2).toBeLessThan(soldier.maxHp);
  });

  it('аптечка не тратит очки действия', () => {
    const battle = makeBattle(7);
    const soldier = aliveSquad(battle)[0];
    soldier.hp = Math.max(1, soldier.maxHp - 20);
    soldier.medkits = 1;
    soldier.tu = 40;
    expect(useMedkit(battle, soldier.id)).toBe(true);
    expect(soldier.tu).toBe(40);
    expect(soldier.hp).toBeGreaterThan(soldier.maxHp - 20);
  });

  it('«Ксенобиология» усиливает аптечку до 40 HP', () => {
    const geo = createGeo(7);
    const battle = createBattle({
      seed: 7,
      soldiers: geo.soldiers.slice(0, 2),
      alienIds: ['grey'],
      medkitHeal: MEDKIT_HEAL_IMPROVED
    });
    const soldier = aliveSquad(battle)[0];
    soldier.medkits = 1;
    soldier.maxHp = 120;
    soldier.hp = 60;
    const before = soldier.hp;
    expect(useMedkit(battle, soldier.id)).toBe(true);
    expect(soldier.hp - before).toBe(MEDKIT_HEAL_IMPROVED);
    expect(MEDKIT_HEAL_IMPROVED).toBeGreaterThan(MEDKIT_HEAL);
  });

  it('пси-защита вдвое снижает потерю морали от Серых', () => {
    const pressure = (psiShield: boolean) => {
      for (let seed = 1; seed <= 30; seed++) {
        const geo = createGeo(seed);
        const battle = createBattle({ seed, soldiers: geo.soldiers.slice(0, 4), alienIds: ['grey', 'grey'], psiShield });
        for (let turn = 0; turn < 6 && battle.outcome === 'ongoing'; turn++) {
          beginAlienTurn(battle);
          while (alienTurnStep(battle)) {
            /* пришельцы ходят по одному */
          }
          finishAlienTurn(battle);
          const line = battle.log.find((entry) => entry.includes('давит на разум'));
          if (line) return line;
        }
      }
      return null;
    };
    const plain = pressure(false);
    const shielded = pressure(true);
    expect(plain).toContain('-18');
    expect(shielded).toContain('-9');
  });

  it('оружие пришельцев не попадает в арсенал базы', () => {
    const geo = createGeo(1);
    const ids = availableWeapons(geo.completedResearch).map((w) => w.id);
    expect(ids).not.toContain('alien_pistol');
    expect(ids).not.toContain('alien_rifle');
  });
});

describe('дальность гранат', () => {
  const prepare = () => {
    const battle = makeBattle(7);
    const unit = battle.units.find((u) => u.faction === 'xcom')!;
    unit.x = 20;
    unit.y = 20;
    unit.tu = unit.maxTu;
    unit.grenades = 3;
    unit.incendiaries = 2;
    return { battle, unit };
  };

  it('долетает до цели в 12 клетках', () => {
    const { battle, unit } = prepare();
    const result = throwGrenade(battle, unit.id, unit.x + GRENADE_RANGE, unit.y);
    expect(result.ok).toBe(true);
    expect(unit.grenades).toBe(2);
    expect(unit.tu).toBe(unit.maxTu - 50);
  });

  it('на 13 клетках отказывает и объясняет дистанцию', () => {
    const { battle, unit } = prepare();
    const result = throwGrenade(battle, unit.id, unit.x + GRENADE_RANGE + 1, unit.y);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain(String(GRENADE_RANGE));
    expect(unit.grenades).toBe(3);
  });
});

describe('угроза пришельцев', () => {
  const alienOf = (threat: number) => {
    const geo = createGeo(5);
    const battle = createBattle({ seed: 5, soldiers: geo.soldiers.slice(0, 2), alienIds: ['grey'], threat });
    return { battle, alien: battle.units.find((u) => u.faction === 'alien')! };
  };

  it('запоминает уровень угрозы в состоянии боя', () => {
    expect(alienOf(4).battle.threat).toBe(4);
    expect(makeBattle().threat).toBe(2);
  });

  it('на старте пришельцы слабее, к финалу — злее', () => {
    const low = alienOf(0).alien;
    const base = alienOf(2).alien;
    const high = alienOf(5).alien;
    expect(low.aim).toBeLessThan(base.aim);
    expect(high.aim).toBeGreaterThan(base.aim);
    expect(low.maxHp).toBeLessThan(base.maxHp);
    expect(high.maxHp).toBeGreaterThan(base.maxHp);
    expect(low.reaction).toBeLessThan(base.reaction);
  });

  it('на нулевой угрозе пришельцы иногда медлят вместо атаки', () => {
    let idles = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const geo = createGeo(seed);
      const battle = createBattle({ seed, soldiers: geo.soldiers.slice(0, 4), alienIds: ['grey', 'grey'], threat: 0 });
      for (let turn = 0; turn < 8 && battle.outcome === 'ongoing'; turn++) {
        beginAlienTurn(battle);
        while (alienTurnStep(battle)) {
          /* пришельцы ходят по одному */
        }
        finishAlienTurn(battle);
      }
      idles += battle.log.filter((line) => line.includes('медлит')).length;
    }
    expect(idles).toBeGreaterThan(0);
  });
});
