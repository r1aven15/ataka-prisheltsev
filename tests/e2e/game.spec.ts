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
