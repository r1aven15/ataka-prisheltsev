import { describe, expect, it } from 'vitest';
import {
  activeAliens,
  alienTurnStep,
  aliveAliens,
  beginAlienTurn,
  canStun,
  checkOutcome,
  createBattle,
  finishAlienTurn,
  isStunned,
  STUN_RANGE,
  STUN_TU,
  STUN_TURNS,
  stunChance,
  stunTarget
} from '../../src/logic/battle';
import { applyBattleReport, CONTAINMENT_CAPACITY, createGeo, missionCaptives, stunUpgrade } from '../../src/logic/geoscape';
import type { BattleReport, BattleState } from '../../src/logic/types';

const makeBattle = (seed = 7, alienIds: string[] = ['grey', 'grey'], stun?: { range?: number; chance?: number; turns?: number }): BattleState =>
  createBattle({ seed, soldiers: createGeo(seed).soldiers.slice(0, 3), alienIds, stun });

/**
 * Ставит пришельца вплотную к бойцу и подбирает смещение, при котором стан-луч реально доступен:
 * на карте бывают стены и укрытия, поэтому перебираем соседние клетки и дистанции.
 */
function faceToFace(battle: BattleState, gap = 1) {
  const soldier = battle.units.find((u) => u.faction === 'xcom')!;
  const alien = battle.units.find((u) => u.faction === 'alien')!;
  soldier.tu = soldier.maxTu;
  for (let d = gap; d <= STUN_RANGE; d++) {
    for (const [dx, dy] of [
      [d, 0],
      [-d, 0],
      [0, d],
      [0, -d],
      [d, d],
      [-d, -d]
    ]) {
      alien.x = soldier.x + dx;
      alien.y = soldier.y + dy;
      if (canStun(battle, soldier.id, alien.id)) return { soldier, alien };
    }
  }
  throw new Error('не нашлось клетки для стан-луча');
}

describe('стан-луч', () => {
  it('оглушает пришельца на пять ходов, не снимая HP', () => {
    const battle = makeBattle();
    const { soldier, alien } = faceToFace(battle);
    const hp = alien.hp;
    const tu = soldier.tu;
    const result = stunTarget(battle, soldier.id, alien.id);
    expect(result.ok).toBe(true);
    if (!result.hit) return; // промах допустим: шанс не 100%
    expect(alien.stunTurns).toBe(STUN_TURNS);
    expect(alien.hp).toBe(hp);
    expect(soldier.tu).toBe(tu - STUN_TU);
    expect(isStunned(alien)).toBe(true);
    expect(alien.alive).toBe(true);
  });

  it('«Резонатор стан-луча» даёт 7 клеток, +10 % шанса и 6 ходов', () => {
    expect(stunUpgrade([])).toEqual({});
    expect(stunUpgrade(['stun_amplifier'])).toEqual({ range: 7, chance: 10, turns: 6 });

    const base = makeBattle();
    const upgraded = makeBattle(7, ['grey', 'grey'], stunUpgrade(['stun_amplifier']));
    expect(upgraded.stunRange).toBe(7);
    expect(upgraded.stunTurns).toBe(6);

    // Одна и та же расстановка: дальше и точнее, чем без резонатора.
    for (const battle of [base, upgraded]) {
      const soldier = battle.units.find((u) => u.faction === 'xcom')!;
      const alien = battle.units.find((u) => u.faction === 'alien')!;
      alien.x = soldier.x + 3;
      alien.y = soldier.y;
    }
    const shot = (b: BattleState) => {
      const soldier = b.units.find((u) => u.faction === 'xcom')!;
      const alien = b.units.find((u) => u.faction === 'alien')!;
      return stunChance(b, soldier.id, alien.id);
    };
    expect(shot(upgraded)).toBe(shot(base) + 10);

    // Шестая клетка: без резонатора не достаёт, с резонатором — да.
    const farBase = base.units.find((u) => u.faction === 'xcom')!;
    const farAlien = base.units.find((u) => u.faction === 'alien')!;
    farAlien.x = farBase.x + 6;
    farAlien.y = farBase.y;
    expect(stunTarget(base, farBase.id, farAlien.id).ok).toBe(false);
    const farUp = upgraded.units.find((u) => u.faction === 'xcom')!;
    const farTarget = upgraded.units.find((u) => u.faction === 'alien')!;
    farTarget.x = farUp.x + 6;
    farTarget.y = farUp.y;
    farUp.tu = farUp.maxTu;
    const res = stunTarget(upgraded, farUp.id, farTarget.id);
    expect(res.ok).toBe(true);
    if (res.hit) expect(farTarget.stunTurns).toBe(6);
  });

  it('шанс падает с расстоянием', () => {
    const battle = makeBattle();
    const soldier = battle.units.find((u) => u.faction === 'xcom')!;
    const alien = battle.units.find((u) => u.faction === 'alien')!;
    alien.x = soldier.x + 1;
    alien.y = soldier.y;
    const near = stunChance(battle, soldier.id, alien.id);
    alien.x = soldier.x + STUN_RANGE;
    const far = stunChance(battle, soldier.id, alien.id);
    expect(near).toBeGreaterThan(far);
  });

  it('не бьёт дальше пяти клеток и без TU', () => {
    const battle = makeBattle();
    const soldier = battle.units.find((u) => u.faction === 'xcom')!;
    const alien = battle.units.find((u) => u.faction === 'alien')!;
    alien.x = soldier.x + STUN_RANGE + 1;
    alien.y = soldier.y;
    expect(canStun(battle, soldier.id, alien.id)).toBe(false);
    const far = stunTarget(battle, soldier.id, alien.id);
    expect(far.ok).toBe(false);
    expect(far.reason).toContain(String(STUN_RANGE));

    const { soldier: close, alien: target } = faceToFace(battle);
    close.tu = STUN_TU - 1;
    expect(canStun(battle, close.id, target.id)).toBe(false);
    expect(stunTarget(battle, close.id, target.id).ok).toBe(false);
  });

  it('оглушённый пришелец не ходит, пока не очнётся', () => {
    const battle = makeBattle();
    const { soldier, alien } = faceToFace(battle);
    // Гарантируем попадание: промах не должен ломать проверку логики ходов.
    alien.stunTurns = STUN_TURNS;
    expect(activeAliens(battle)).toHaveLength(aliveAliens(battle).length - 1);
    const stunnedAt = { x: alien.x, y: alien.y };
    // За ход ИИ обрабатываются только действующие пришельцы.
    beginAlienTurn(battle);
    let steps = 0;
    while (alienTurnStep(battle)) steps++;
    expect(steps).toBe(0);
    expect(battle.alienCursor).toBe(activeAliens(battle).length);
    finishAlienTurn(battle);

    for (let i = 1; i < STUN_TURNS; i++) {
      beginAlienTurn(battle);
      finishAlienTurn(battle);
    }
    expect(alien.stunTurns).toBe(0);
    expect(isStunned(alien)).toBe(false);
    expect(activeAliens(battle)).toHaveLength(aliveAliens(battle).length);
    // Оглушённый всё это время стоял на месте.
    expect({ x: alien.x, y: alien.y }).toEqual(stunnedAt);
    expect(soldier.alive).toBe(true);
  });

  it('победа, когда все оставшиеся пришельцы оглушены', () => {
    const battle = makeBattle(11, ['grey']);
    const { alien } = faceToFace(battle);
    alien.stunTurns = STUN_TURNS;
    expect(activeAliens(battle)).toHaveLength(0);
    expect(checkOutcome(battle)).toBe(true);
    expect(battle.outcome).toBe('win');
    // Пленный остался жив: его заберут на базу.
    expect(alien.alive).toBe(true);
    expect(battle.log.some((line) => line.includes('Содержание'))).toBe(true);
  });

  it('оглушённый пришелец попадает в «Содержание» живым', () => {
    const geo = createGeo(3);
    const report: BattleReport = {
      outcome: 'win',
      missionName: 'шоссе',
      kills: 2,
      losses: 0,
      turns: 7,
      salvage: 300,
      capturedAliens: ['muton']
    };
    const captives = missionCaptives(geo, report);
    expect(captives).toEqual({ muton: 1 });

    const after = applyBattleReport(geo, report, {});
    expect(after.captives?.muton).toBe(1);
    expect(report.captured).toEqual({ muton: 1 });
    expect(after.log.some((line) => line.includes('Содержание'))).toBe(true);
  });

  it('несколько оглушённых не переполняют «Содержание»', () => {
    const geo = createGeo(3);
    const report: BattleReport = {
      outcome: 'win',
      missionName: 'база',
      kills: 0,
      losses: 0,
      turns: 9,
      salvage: 250,
      capturedAliens: Array.from({ length: CONTAINMENT_CAPACITY + 2 }, () => 'grey')
    };
    const captives = missionCaptives(geo, report);
    const total = Object.values(captives).reduce<number>((sum, n) => sum + n, 0);
    expect(total).toBe(CONTAINMENT_CAPACITY);
  });

  it('без оглушённых победа даёт одного случайного пленного, как раньше', () => {
    const geo = createGeo(5);
    const report: BattleReport = {
      outcome: 'win',
      missionName: 'шоссе',
      kills: 4,
      losses: 0,
      turns: 6,
      salvage: 400
    };
    const captives = missionCaptives(geo, report);
    expect(Object.values(captives).reduce<number>((sum, n) => sum + n, 0)).toBe(1);
  });

  it('поражение не даёт пленных даже с оглушёнными', () => {
    const geo = createGeo(5);
    const report: BattleReport = {
      outcome: 'lose',
      missionName: 'шоссе',
      kills: 0,
      losses: 4,
      turns: 5,
      salvage: 0,
      capturedAliens: ['grey']
    };
    expect(missionCaptives(geo, report)).toEqual({});
  });
});
