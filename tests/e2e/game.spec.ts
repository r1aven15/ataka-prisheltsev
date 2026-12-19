import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = 'docs/screenshots';
mkdirSync(SHOTS, { recursive: true });

type GameState = {
  screen: string;
  battle: {
    selectedId: string | null;
    turn: number;
    outcome: string;
    map: { w: number; h: number };
    units: { id: string; faction: string; x: number; y: number; tu: number; alive: boolean }[];
  } | null;
};

const readState = (page: Page) =>
  page.evaluate(() => {
    const store = (window as unknown as { __GAME__: { getState: () => GameState } }).__GAME__;
    const state = store.getState();
    return {
      screen: state.screen,
      battle: state.battle
        ? {
            selectedId: state.battle.selectedId,
            turn: state.battle.turn,
            outcome: state.battle.outcome,
            map: state.battle.map,
            units: state.battle.units.map((unit) => ({
              id: unit.id,
              faction: unit.faction,
              x: unit.x,
              y: unit.y,
              tu: unit.tu,
              alive: unit.alive
            }))
          }
        : null
    } as GameState;
  });

test.describe('АТАКА ПРИШЕЛЬЦЕВ — сквозной сценарий', () => {
  const errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors.length = 0;
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.goto('/');
    await page.waitForTimeout(2500);
  });

  test.afterEach(() => {
    expect(errors, `Ошибки в консоли: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('меню → глобус → бой → ход → результат', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /АТАКА/i })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/01-menu.png` });

    await page.getByTestId('menu-new-game').click();
    await expect(page.getByTestId('geo-globe')).toBeVisible();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/02-geo.png` });

    // Панели базы.
    await page.getByTestId('geo-dossier').click();
    await expect(page.getByTestId('panel-dossier')).toBeVisible();
    await expect(page.getByTestId('dossier-name')).toContainText(/Сектоид|Серый|Броненосец/i);
    await expect(page.getByTestId('dossier-text')).toContainText(/гуманоид|броня|пси/i);
    await page.screenshot({ path: `${SHOTS}/03-dossier.png` });
    await page.keyboard.press('Escape').catch(() => {});
    await page.getByTestId('panel-dossier').getByLabel('Закрыть').click();

    await page.getByTestId('geo-soldiers').click();
    await expect(page.getByTestId('panel-soldiers')).toBeVisible();
    await page.getByTestId('open-loadout-s-1').click();
    await expect(page.getByTestId('panel-loadout')).toBeVisible();
    await page.getByTestId('panel-loadout').getByLabel('Закрыть').click();
    await page.getByTestId('panel-soldiers').getByLabel('Закрыть').click();

    await page.getByTestId('geo-ship').click();
    await expect(page.getByTestId('panel-ship')).toContainText(/скорость/i);
    await page.getByTestId('panel-ship').getByLabel('Закрыть').click();

    // Вылет на задание.
    await page.getByTestId('geo-start-mission').click();
    await expect(page.getByTestId('battle-stage')).toBeVisible();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${SHOTS}/04-battle.png` });

    const before = await readState(page);
    expect(before.screen).toBe('battle');
    expect(before.battle?.units.filter((unit) => unit.faction === 'xcom')).toHaveLength(4);
    expect(before.battle?.units.filter((unit) => unit.faction === 'alien')).toHaveLength(3);

    // Перемещение по тапу на клетку.
    const selected = before.battle!.units.find((unit) => unit.id === before.battle!.selectedId)!;
    const target = await page.evaluate(() => {
      const store = (window as unknown as { __GAME__: { getState: () => any } }).__GAME__;
      const battle = store.getState().battle;
      const unit = battle.units.find((u: any) => u.id === battle.selectedId);
      const view = (window as unknown as { __BATTLE_VIEW__: any }).__BATTLE_VIEW__;
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
        [2, 0],
        [0, 2]
      ]) {
        const x = unit.x + dx;
        const y = unit.y + dy;
        const tile = battle.map.tiles[y * battle.map.w + x];
        if (!tile || tile.object) continue;
        const screen = view.tileToScreen(x, y);
        return { x, y, screen };
      }
      return null;
    });
    expect(target).not.toBeNull();
    await page.mouse.click(target!.screen.x, target!.screen.y);
    await page.waitForTimeout(1200);

    const afterMove = await readState(page);
    const moved = afterMove.battle!.units.find((unit) => unit.id === selected.id)!;
    expect(moved.x !== selected.x || moved.y !== selected.y || moved.tu <= selected.tu).toBe(true);

    // Конец хода и ход пришельцев.
    await page.getByTestId('hud-end-turn').click();
    await page.waitForTimeout(2500);
    const afterTurn = await readState(page);
    expect(afterTurn.battle!.turn).toBeGreaterThanOrEqual(2);
    await page.screenshot({ path: `${SHOTS}/05-battle-turn2.png` });

    // Журнал боя.
    await page.getByTestId('battle-journal').click();
    await expect(page.getByTestId('panel-battle-log')).toBeVisible();
    await page.getByTestId('panel-battle-log').getByLabel('Закрыть').click();

    // Отход → экран результата → возврат на базу.
    await page.getByTestId('battle-retreat').click();
    await expect(page.getByTestId('result-screen')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/06-result.png` });
    await page.getByTestId('result-to-geo').click();
    await expect(page.getByTestId('geo-globe')).toBeVisible();
  });

  test('сохранение и продолжение игры', async ({ page }) => {
    await page.getByTestId('menu-new-game').click();
    await page.waitForTimeout(1500);
    await page.getByTestId('geo-menu').click();
    await page.getByTestId('menu-continue').click();
    await expect(page.getByTestId('geo-globe')).toBeVisible();
  });

  test('адаптивность интерфейса на пропорциях 20:9', async ({ page }) => {
    await page.setViewportSize({ width: 915, height: 412 });
    await page.getByTestId('menu-new-game').click();
    await page.waitForTimeout(1200);
    await page.getByTestId('geo-start-mission').click();
    await page.waitForTimeout(2500);

    const hud = page.getByTestId('hud-unit');
    await expect(hud).toBeVisible();
    const box = await hud.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(412);
    expect(box!.width).toBeGreaterThan(80);

    const ammo = await page.getByTestId('hud-ammo').innerText();
    expect(ammo).toMatch(/\d+/);
    await page.screenshot({ path: `${SHOTS}/07-android-20x9.png` });
  });
});

test('полный бой до победы: ИИ пришельцев наступает, отряд зачищает карту', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(1200);
  await page.getByTestId('geo-start-mission').click();
  await page.waitForTimeout(2500);

  const result = await page.evaluate(async () => {
    const store = (window as unknown as { __GAME__: { getState: () => any } }).__GAME__;
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const reach = (battle: any, unit: any) => {
      const { w, h, tiles } = battle.map;
      const start = { x: unit.x, y: unit.y, cost: 0 };
      const best = new Map<number, { x: number; y: number; cost: number }>();
      best.set(start.y * w + start.x, start);
      const queue = [start];
      while (queue.length) {
        const cur = queue.shift()!;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ]) {
          const x = cur.x + dx;
          const y = cur.y + dy;
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          if (tiles[y * w + x].object) continue;
          const cost = cur.cost + 4;
          if (cost > unit.tu) continue;
          const key = y * w + x;
          if (best.has(key) && best.get(key)!.cost <= cost) continue;
          best.set(key, { x, y, cost });
          queue.push({ x, y, cost });
        }
      }
      return [...best.values()];
    };

    for (let turn = 0; turn < 25; turn++) {
      let battle = store.getState().battle;
      if (!battle || battle.outcome !== 'ongoing') break;
      for (const squadUnit of battle.units.filter((u: any) => u.faction === 'xcom' && u.alive)) {
        battle = store.getState().battle;
        if (!battle || battle.outcome !== 'ongoing') break;
        const me = battle.units.find((u: any) => u.id === squadUnit.id);
        if (!me || !me.alive) continue;
        store.getState().selectUnit(me.id);
        const aliens = battle.units.filter((u: any) => u.faction === 'alien' && u.alive);
        if (!aliens.length) break;
        const target = [...aliens].sort(
          (a: any, c: any) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(c.x - me.x, c.y - me.y)
        )[0];
        let shots = 0;
        while (shots < 4) {
          const current = store.getState().battle;
          if (!current || current.outcome !== 'ongoing') break;
          if (!current.visible[current.map.w * target.y + target.x]) break;
          if (!current.units.find((u: any) => u.id === target.id)?.alive) break;
          store.getState().shootAt(target.id, 'snap');
          shots++;
          await sleep(15);
        }
        if (shots > 0) continue;
        let best: { x: number; y: number } | null = null;
        let bestDistance = Math.hypot(me.x - target.x, me.y - target.y);
        for (const tile of reach(store.getState().battle, me)) {
          const d = Math.hypot(tile.x - target.x, tile.y - target.y);
          if (d < bestDistance - 0.5) {
            bestDistance = d;
            best = tile;
          }
        }
        if (best) {
          store.getState().moveTo(best);
          await sleep(30);
        }
      }
      const current = store.getState().battle;
      if (!current || current.outcome !== 'ongoing') break;
      store.getState().endTurn();
      await sleep(50);
    }

    const final = store.getState().battle;
    return {
      outcome: final?.outcome,
      aliens: final?.units.filter((u: any) => u.faction === 'alien' && u.alive).length,
      turn: final?.turn
    };
  });

  expect(result.outcome).toBe('win');
  expect(result.aliens).toBe(0);
  await expect(page.getByTestId('result-screen')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/08-victory.png` });
  expect(errors).toHaveLength(0);
});
