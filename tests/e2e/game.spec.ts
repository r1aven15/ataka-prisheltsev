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

/**
 * Точки экрана, тап по которым действительно двигает выбранного бойца.
 *
 * Перебирать клетки «на глаз» нельзя: камера приближена, часть клеток перекрыта деревьями
 * и ящиками, а на узком экране часть уходит под шапку или панель. Поэтому сканируем экран
 * вокруг бойца и оставляем только те точки, где `pick()` вернул ровную свободную клетку.
 */
async function moveTargets(page: Page) {
  return page.evaluate(() => {
    const store = (window as unknown as { __GAME__: { getState: () => any } }).__GAME__;
    const view = (window as unknown as { __BATTLE_VIEW__: any }).__BATTLE_VIEW__;
    const battle = store.getState().battle;
    const unit = battle.units.find((item: any) => item.id === battle.selectedId);
    const stage = document.querySelector('[data-testid="battle-stage"]')?.getBoundingClientRect();
    if (!unit || !stage) return [];
    const center = view.tileToScreen(unit.x, unit.y);
    const found: { x: number; y: number; screen: { x: number; y: number } }[] = [];
    for (let dy = -100; dy <= 100; dy += 8) {
      for (let dx = -140; dx <= 140; dx += 8) {
        const sx = center.x + dx;
        const sy = center.y + dy;
        if (sy < stage.top + 58 || sy > stage.bottom - 44) continue;
        if (sx < stage.left + 6 || sx > stage.right - 6) continue;
        const hit = view.pick(sx, sy);
        // pick() отдаёт только координаты клетки — объект и высоту берём из карты.
        if (!hit?.tile || hit.unitId) continue;
        const tile = battle.map.tiles[hit.tile.y * battle.map.w + hit.tile.x];
        if (!tile || tile.object || tile.height !== 0) continue;
        if (Math.abs(tile.x - unit.x) + Math.abs(tile.y - unit.y) > 3) continue;
        found.push({ x: tile.x, y: tile.y, screen: { x: sx, y: sy } });
      }
    }
    return found;
  });
}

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
    await page.getByTestId('squad-launch').click();
    await expect(page.getByTestId('battle-stage')).toBeVisible();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${SHOTS}/04-battle.png` });

    const before = await readState(page);
    expect(before.screen).toBe('battle');
    expect(before.battle?.units.filter((unit) => unit.faction === 'xcom')).toHaveLength(4);
    // Первый бой намеренно лёгкий: штаб высаживает двоих пришельцев.
    expect(before.battle?.units.filter((unit) => unit.faction === 'alien')).toHaveLength(2);

    // Перемещение по тапу на клетку: ищем точки экрана, где луч попадает в ровную свободную клетку.
    const selected = before.battle!.units.find((unit) => unit.id === before.battle!.selectedId)!;
    let candidates: { x: number; y: number; screen: { x: number; y: number } }[] = [];
    for (let attempt = 0; attempt < 6 && !candidates.length; attempt++) {
      if (attempt) await page.waitForTimeout(500);
      candidates = await moveTargets(page);
    }
    expect(candidates.length).toBeGreaterThan(0);

    let moved = selected;
    for (const candidate of candidates) {
      await page.mouse.click(candidate.screen.x, candidate.screen.y);
      await page.waitForTimeout(700);
      const afterMove = await readState(page);
      moved = afterMove.battle!.units.find((unit) => unit.id === selected.id)!;
      if (moved.x !== selected.x || moved.y !== selected.y) break;
    }
    expect({ x: moved.x, y: moved.y }).not.toEqual({ x: selected.x, y: selected.y });
    expect(moved.tu).toBeLessThan(selected.tu);

    // Конец хода: до контакта идёт свободный поиск, ход за игроком сохраняется.
    await expect(page.getByTestId('battle-contact')).toBeVisible();
    // Конец хода требует подтверждения: первый тап только спрашивает.
    await page.getByTestId('hud-end-turn').click();
    await expect(page.getByTestId('hud-confirm')).toBeVisible();
    await page.getByTestId('hud-confirm-cancel').click();
    await expect(page.getByTestId('hud-confirm')).toHaveCount(0);
    await page.getByTestId('hud-end-turn').click();
    await page.getByTestId('hud-end-turn-confirm').click();
    await expect
      .poll(async () => (await readState(page)).battle!.turn, { timeout: 12_000 })
      .toBeGreaterThanOrEqual(2);
    await expect(page.getByTestId('battle-phase')).toContainText('ваш ход');
    await expect(page.getByTestId('hud-overwatch')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/05-battle-turn2.png` });

    // Журнал боя.
    await page.getByTestId('battle-journal').click();
    await expect(page.getByTestId('panel-battle-log')).toBeVisible();
    await page.getByTestId('panel-battle-log').getByLabel('Закрыть').click();

    // Отход → экран результата → возврат на базу.
    await page.getByTestId('battle-retreat').click();
    await page.getByTestId('hud-retreat-confirm').click();
    await expect(page.getByTestId('result-screen')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/06-result.png` });
    await page.getByTestId('result-to-geo').click();
    await expect(page.getByTestId('geo-globe')).toBeVisible();
  });

  test('глобус вращается со скоростью времени: пауза → 1× → 30×', async ({ page }) => {
    await page.getByTestId('menu-new-game').click();
    // Автопрокрутка включается после простоя; в headless dt урезан, поэтому ждём по счётчику.
    await page.waitForFunction(() => ((window as unknown as { __GLOBE__?: { idle: number } }).__GLOBE__?.idle ?? 0) > 2.6, undefined, {
      timeout: 30_000
    });
    const angle = () => page.evaluate(() => (window as unknown as { __GLOBE__: { spinAngle: number } }).__GLOBE__.spinAngle);
    const measure = async () => {
      const from = await angle();
      await page.waitForTimeout(1000);
      return Math.abs((await angle()) - from);
    };

    const slow = await measure();
    await page.getByTestId('speed-60').click();
    const fast = await measure();
    await page.getByTestId('speed-0').click();
    const paused = await measure();

    expect(slow).toBeGreaterThan(0);
    expect(fast).toBeGreaterThan(slow * 3);
    expect(paused).toBeLessThan(0.02);
  });

  test('сохранение и продолжение игры', async ({ page }) => {
    await page.getByTestId('menu-new-game').click();
    await page.waitForTimeout(1500);
    await page.getByTestId('geo-menu').click();
    await page.getByTestId('menu-continue').click();
    await expect(page.getByTestId('geo-globe')).toBeVisible();
  });

  test('камера тянется, бойцы переключаются', async ({ page }) => {
    await page.getByTestId('menu-new-game').click();
    await page.waitForTimeout(1200);
    await page.getByTestId('geo-start-mission').click();
    await page.getByTestId('squad-launch').click();
    // Баннер хода живёт полторы секунды и на медленном раннере успевает исчезнуть до проверки,
    // поэтому ждём постоянные индикаторы боя, а не всплывающий баннер.
    await expect(page.getByTestId('battle-stage')).toBeVisible();
    await expect(page.getByText(/ваш ход/i).first()).toBeVisible();
    await page.waitForTimeout(600);

    const camBefore = await page.evaluate(() => {
      const view = (window as unknown as { __BATTLE_VIEW__: any }).__BATTLE_VIEW__;
      return { x: view.desired.x, z: view.desired.z };
    });
    const stage = await page.getByTestId('battle-stage').boundingBox();
    await page.mouse.move(stage!.x + stage!.width / 2, stage!.y + stage!.height / 2);
    await page.mouse.down();
    await page.mouse.move(stage!.x + stage!.width / 2 + 140, stage!.y + stage!.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const camAfter = await page.evaluate(() => {
      const view = (window as unknown as { __BATTLE_VIEW__: any }).__BATTLE_VIEW__;
      return { x: view.desired.x, z: view.desired.z };
    });
    expect(Math.abs(camAfter.x - camBefore.x) + Math.abs(camAfter.z - camBefore.z)).toBeGreaterThan(1);

    const first = await page.evaluate(() => (window as unknown as { __GAME__: any }).__GAME__.getState().battle.selectedId);
    await page.getByTestId('hud-next').click();
    // Смена бойца с остатком TU спрашивает подтверждение: ход бойца не должен сгорать случайно.
    await expect(page.getByTestId('hud-switch-confirm')).toBeVisible();
    await page.getByTestId('hud-switch-yes').click();
    await page.waitForTimeout(150);
    const second = await page.evaluate(() => (window as unknown as { __GAME__: any }).__GAME__.getState().battle.selectedId);
    expect(second).not.toBe(first);

    await page.keyboard.press('Tab');
    await expect(page.getByTestId('hud-switch-confirm')).toBeVisible();
    await page.getByTestId('hud-confirm-cancel').click();
    const third = await page.evaluate(() => (window as unknown as { __GAME__: any }).__GAME__.getState().battle.selectedId);
    expect(third).toBe(second);

    await page.screenshot({ path: `${SHOTS}/09-turn-banner.png` });
  });

  test('адаптивность интерфейса на пропорциях 20:9', async ({ page }) => {
    await page.setViewportSize({ width: 915, height: 412 });
    await page.getByTestId('menu-new-game').click();
    await page.waitForTimeout(1200);
    await page.getByTestId('geo-start-mission').click();
    await page.getByTestId('squad-launch').click();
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

  test('HUD боя компактный: карта занимает большую часть экрана', async ({ page }) => {
    await page.setViewportSize({ width: 915, height: 412 });
    await page.getByTestId('menu-new-game').click();
    await page.waitForTimeout(1200);
    await page.getByTestId('geo-start-mission').click();
    await page.getByTestId('squad-launch').click();
    await page.waitForTimeout(2500);

    const unit = await page.getByTestId('hud-unit').boundingBox();
    const actions = await page.getByTestId('hud-move').boundingBox();
    // Две плотные строки HUD не должны съедать больше трети экрана.
    expect(unit!.height).toBeLessThan(412 * 0.3);
    expect(actions!.y + actions!.height).toBeLessThanOrEqual(412);
    await page.screenshot({ path: `${SHOTS}/26-hud-compact-landscape.png` });

    await page.getByTestId('hud-collapse').click();
    await expect(page.getByTestId('hud-compact')).toBeVisible();
    const collapsed = await page.getByTestId('hud-compact').boundingBox();
    expect(collapsed!.height).toBeLessThan(46);
    await page.screenshot({ path: `${SHOTS}/27-hud-collapsed.png` });

    await page.getByTestId('hud-expand').click();
    await expect(page.getByTestId('hud-move')).toBeVisible();

    // Рюкзак прямо из HUD: смена оружия не тратит очки действия и сразу видна в бою.
    const before = await page.evaluate(() => {
      const state = (window as unknown as { __GAME__: any }).__GAME__.getState();
      const unit = state.battle.units.find((u: any) => u.id === state.battle.selectedId);
      return { tu: unit.tu, weaponId: unit.weaponId };
    });
    await expect(page.getByTestId('hud-grenade-inc')).toBeVisible();
    await page.getByTestId('hud-weapon').click();
    await expect(page.getByTestId('panel-loadout')).toBeVisible();
    // Рюкзак — человечек и картинки: зажигательная граната видна отдельной карточкой.
    await expect(page.getByTestId('loadout-item-grenade_inc')).toBeVisible();
    await expect(page.getByTestId('loadout-weight')).toBeVisible();
    const target = before.weaponId === 'pistol' ? 'rifle' : 'pistol';
    // Оружие выбирается кликом по картинке, а не выпадающим списком.
    await page.getByTestId(`loadout-weapon-${target}`).click();
    await page.getByTestId('panel-loadout').getByLabel('Закрыть').click();
    const after = await page.evaluate(() => {
      const state = (window as unknown as { __GAME__: any }).__GAME__.getState();
      const unit = state.battle.units.find((u: any) => u.id === state.battle.selectedId);
      return { tu: unit.tu, weaponId: unit.weaponId, ammo: unit.ammo };
    });
    expect(after.weaponId).toBe(target);
    expect(after.tu).toBe(before.tu);
    expect(after.ammo).toBeGreaterThan(0);
  });

  test('мобильная вёрстка боя 360×800 без горизонтальной прокрутки', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByTestId('menu-new-game').click();
    await page.waitForTimeout(1200);
    await page.getByTestId('geo-start-mission').click();
    await page.getByTestId('squad-launch').click();
    await page.waitForTimeout(2500);

    await expect(page.getByTestId('hud-unit')).toBeVisible();
    await expect(page.getByTestId('hud-end-turn')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}/24-battle-mobile.png` });
  });
});

test('полный бой до победы: ИИ пришельцев наступает, отряд зачищает карту', async ({ page }) => {
  // Большая карта 100×100: полный бой с поиском пришельцев идёт дольше обычного теста.
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(800);
  // Фиксированное зерно и старт миссии в одном такте: бой воспроизводим в CI.
  await page.evaluate(() => {
    const store = (window as unknown as { __GAME__: { setState: (s: Record<string, unknown>) => void; getState: () => any } }).__GAME__;
    store.setState({ seed: 555, alienDelayMs: 0 });
    store.getState().startMission();
  });
  await page.waitForTimeout(2500);

  const result = await page.evaluate(async () => {
    const store = (window as unknown as { __GAME__: { getState: () => any } }).__GAME__;
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const steps = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    const fieldFrom = (battle: any, x: number, y: number) => {
      const { w, h, tiles } = battle.map;
      const dist = new Map<number, number>([[y * w + x, 0]]);
      const queue = [[x, y]];
      while (queue.length) {
        const [cx, cy] = queue.shift()!;
        const base = dist.get(cy * w + cx)!;
        for (const [dx, dy] of steps) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (tiles[ny * w + nx].object) continue;
          const key = ny * w + nx;
          if (dist.has(key)) continue;
          dist.set(key, base + 1);
          queue.push([nx, ny]);
        }
      }
      return dist;
    };
    const reachable = (battle: any, unit: any) => {
      const { w, h, tiles } = battle.map;
      const start = { x: unit.x, y: unit.y, cost: 0 };
      const best = new Map<number, { x: number; y: number; cost: number }>([[start.y * w + start.x, start]]);
      const queue = [start];
      while (queue.length) {
        const cur = queue.shift()!;
        for (const [dx, dy] of steps) {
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
      return best;
    };

    for (let turn = 0; turn < 60; turn++) {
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
        const target = aliens[0];
        let shots = 0;
        while (shots < 4) {
          const current = store.getState().battle;
          if (!current || current.outcome !== 'ongoing') break;
          if (!current.visible[current.map.w * target.y + target.x]) break;
          if (!current.units.find((u: any) => u.id === target.id)?.alive) break;
          store.getState().shootAt(target.id, 'snap');
          shots++;
          await sleep(10);
        }
        if (shots > 0) continue;
        const dist = fieldFrom(store.getState().battle, target.x, target.y);
        let best: { x: number; y: number } | null = null;
        let bestDistance = dist.get(me.y * battle.map.w + me.x) ?? Number.MAX_SAFE_INTEGER;
        for (const [key, node] of reachable(store.getState().battle, me)) {
          const d = dist.get(key);
          if (d !== undefined && d < bestDistance) {
            bestDistance = d;
            best = node;
          }
        }
        if (best) {
          store.getState().moveTo({ x: best.x, y: best.y });
          await sleep(20);
        }
      }
      const current = store.getState().battle;
      if (!current || current.outcome !== 'ongoing') break;
      await store.getState().endTurn();
      await sleep(20);
    }

    const final = store.getState().battle;
    return {
      outcome: final?.outcome,
      aliens: final?.units.filter((u: any) => u.faction === 'alien' && u.alive).length,
      turn: final?.turn,
      squad: final?.units.filter((u: any) => u.faction === 'xcom' && u.alive).length,
      contact: final?.contact,
      aliensAt: final?.units.filter((u: any) => u.faction === 'alien').map((u: any) => [u.x, u.y, u.hp]),
      squadAt: final?.units.filter((u: any) => u.faction === 'xcom').map((u: any) => [u.x, u.y, u.hp, u.ammo])
    };
  });

  expect(result.outcome, JSON.stringify(result)).toBe('win');
  expect(result.aliens).toBe(0);
  await expect(page.getByTestId('result-screen')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/08-victory.png` });
  expect(errors).toHaveLength(0);
});

test('большая карта: туман войны, мини-карта и артефакты на обломках', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(800);
  await page.getByTestId('geo-start-mission').click();
  await page.getByTestId('squad-launch').click();
  await page.waitForSelector('[data-testid="battle-stage"]', { timeout: 20_000 });
  await page.waitForTimeout(1500);

  const map = await page.evaluate(() => {
    const battle = (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().battle;
    return {
      w: battle.map.w,
      h: battle.map.h,
      pickups: battle.pickups.length,
      explored: battle.explored.filter(Boolean).length,
      visible: battle.visible.filter(Boolean).length
    };
  });
  expect(map.w).toBe(100);
  expect(map.h).toBe(100);
  expect(map.pickups).toBeGreaterThanOrEqual(6);
  // Стартовый обзор: туман раскрыт только вокруг отряда.
  expect(map.explored).toBeGreaterThan(40);
  expect(map.explored).toBeLessThan(map.w * map.h * 0.4);

  await expect(page.getByTestId('battle-minimap')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/09-big-map.png` });

  // Артефакт: ставим бойца рядом и идём на клетку с усилением.
  const pickup = await page.evaluate(async () => {
    const store = (window as unknown as { __GAME__: { getState: () => any } }).__GAME__;
    const battle = store.getState().battle;
    const target = battle.pickups.find((p: any) => p.kind === 'stim');
    const unit = battle.units.find((u: any) => u.faction === 'xcom');
    battle.selectedId = unit.id;
    unit.x = target.x - 1;
    unit.y = target.y;
    unit.hp = Math.max(10, unit.maxHp - 40);
    unit.tu = unit.maxTu;
    const before = unit.hp;
    store.getState().moveTo(target.x, target.y);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const after = store.getState().battle;
    const mover = after.units.find((u: any) => u.id === unit.id);
    return {
      before,
      after: mover.hp,
      taken: after.pickups.find((p: any) => p.id === target.id).taken,
      explored: after.explored.filter(Boolean).length
    };
  });
  expect(pickup.taken).toBe(true);
  expect(pickup.after).toBeGreaterThan(pickup.before);
  expect(pickup.explored).toBeGreaterThanOrEqual(map.explored);
  expect(errors).toHaveLength(0);
});

test('экономика базы: исследование за деньги, склад, мастерская и ангар', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(900);

  const money = async () =>
    page.evaluate(() => (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().geo.money as number);
  const startMoney = await money();

  // Исследование списывает деньги и запускается.
  await page.getByTestId('geo-research').click();
  await expect(page.getByTestId('panel-research')).toBeVisible();
  await page.getByTestId('research-xeno_biology').click();
  await expect(page.getByTestId('panel-research')).toContainText('в работе');
  await expect.poll(money).toBe(startMoney - 300);
  await page.screenshot({ path: `${SHOTS}/10-research.png` });
  await page.getByTestId('panel-research').getByLabel('Закрыть').click();

  // Склад показывает трофеи со старта.
  await page.getByTestId('geo-storage').click();
  await expect(page.getByTestId('panel-storage')).toBeVisible();
  await expect(page.getByTestId('storage-alien_alloy')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/11-storage.png` });
  await page.getByTestId('panel-storage').getByLabel('Закрыть').click();

  // Мастерская принимает заказ и списывает деньги.
  const beforeOrder = await money();
  await page.getByTestId('geo-workshop').click();
  await expect(page.getByTestId('panel-workshop')).toBeVisible();
  await page.getByTestId('produce-medkit').click();
  await expect.poll(async () =>
    page.evaluate(() => (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().geo.production?.itemId ?? null)
  ).toBe('medkit');
  await expect.poll(money).toBe(beforeOrder - 80);
  await page.screenshot({ path: `${SHOTS}/12-workshop.png` });
  await page.getByTestId('panel-workshop').getByLabel('Закрыть').click();

  // Ангар: покупка второго перехватчика.
  await page.getByTestId('geo-hangar').click();
  await expect(page.getByTestId('panel-hangar')).toBeVisible();
  await page.getByTestId('buy-interceptor').click();
  await expect
    .poll(async () =>
      page.evaluate(() => (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().geo.aircraft.length)
    )
    .toBe(2);
  await page.screenshot({ path: `${SHOTS}/13-hangar.png` });
  await page.getByTestId('panel-hangar').getByLabel('Закрыть').click();

  // Проверка обновлений открывается и показывает версию.
  await page.getByTestId('geo-update').click();
  await expect(page.getByTestId('panel-update')).toBeVisible();
  // Версия берётся из сборки — тест не должен ломаться на каждом релизе.
  await expect(page.getByTestId('panel-update')).toContainText(/версия \d+\.\d+/);
  await page.screenshot({ path: `${SHOTS}/14-update.png` });
  expect(errors).toHaveLength(0);
});

test('офлайн: PWA запускается без сети из кеша service worker', async ({ page, context }) => {
  await page.goto('/');
  await page.waitForTimeout(2500);
  // Ждём установки service worker, затем уходим в офлайн и перезагружаемся.
  const ready = await page.evaluate(() =>
    Promise.race([
      navigator.serviceWorker.ready.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 15_000))
    ])
  );
  expect(ready).toBe(true);
  await page.waitForTimeout(1500);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'load' });
  await expect(page.getByTestId('menu-new-game')).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: `${SHOTS}/15-offline.png` });
  await context.setOffline(false);
});

test('галактический рынок: продажа трофея, покупка и оценка склада', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(900);

  const geo = async () =>
    page.evaluate(() => {
      const state = (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState();
      return { money: state.geo.money as number, alloy: (state.geo.storage.alien_alloy ?? 0) as number };
    });

  const before = await geo();
  await page.getByTestId('geo-market').click();
  await expect(page.getByTestId('panel-market')).toBeVisible();
  await expect(page.getByTestId('panel-market')).toContainText('Галактический рынок');
  await page.screenshot({ path: `${SHOTS}/14-market.png` });

  // Продажа трофея: деньги приходят, склад пустеет.
  await page.getByTestId('market-sell-alien_alloy').click();
  await expect.poll(async () => (await geo()).alloy).toBe(before.alloy - 1);
  await expect.poll(async () => (await geo()).money).toBeGreaterThan(before.money);

  // Покупка трофея обратно дороже продажи.
  const afterSell = await geo();
  await page.getByTestId('market-buy-alien_alloy').click();
  await expect.poll(async () => (await geo()).alloy).toBe(afterSell.alloy + 1);
  await expect.poll(async () => (await geo()).money).toBeLessThan(afterSell.money);

  // Вкладки рынка переключаются.
  await page.getByTestId('market-tab-weapon').click();
  await expect(page.getByTestId('panel-market')).toContainText('покупка');
  await page.screenshot({ path: `${SHOTS}/15-market-weapons.png` });
  expect(errors).toHaveLength(0);
});

test('командный центр: страны, паника и задание спонсора', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(900);

  await page.getByTestId('geo-command').click();
  await expect(page.getByTestId('panel-command')).toBeVisible();
  await expect(page.getByTestId('country-ru')).toBeVisible();
  await expect(page.getByTestId('country-jp')).toContainText('паника');
  await page.screenshot({ path: `${SHOTS}/16-command.png` });

  // Задание страны запускает бой с её названием в заголовке.
  await page.getByTestId('country-mission-ru').click();
  // Контракт страны тоже идёт через сбор отряда.
  await expect(page.getByTestId('panel-squad-picker')).toBeVisible();
  await page.getByTestId('squad-launch').click();
  await expect(page.getByTestId('battle-mission')).toContainText('Россия', { timeout: 20_000 });
  const countryId = await page.evaluate(
    () => (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().battle?.countryId ?? null
  );
  expect(countryId).toBe('ru');
  expect(errors).toHaveLength(0);
});

test('наблюдение и свободный поиск: бейдж контакта и режим огня', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const store = (window as unknown as { __GAME__: { setState: (s: Record<string, unknown>) => void; getState: () => any } }).__GAME__;
    store.setState({ seed: 777, alienDelayMs: 0 });
    store.getState().startMission();
  });
  await page.waitForTimeout(2500);

  // Бейдж показывает поиск или бой — в зависимости от видимости пришельцев.
  await expect(page.getByTestId('battle-contact')).toBeVisible();
  const badge = (await page.getByTestId('battle-contact').innerText()).trim().toLowerCase();
  expect(['поиск', 'бой']).toContain(badge);

  // Кнопка наблюдения переводит бойца в режим реакции.
  const selected = await page.evaluate(
    () => (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().battle.selectedId as string
  );
  await page.getByTestId('hud-overwatch').click();
  await expect
    .poll(async () =>
      page.evaluate(
        (id) =>
          (window as unknown as { __GAME__: { getState: () => any } })
            .__GAME__.getState()
            .battle.units.find((unit: any) => unit.id === id)?.overwatch ?? false,
        selected
      )
    )
    .toBe(true);
  await page.screenshot({ path: `${SHOTS}/17-overwatch.png` });
  expect(errors).toHaveLength(0);
});

test('реанимация раненого и ракетница: HUD, аптечка и возврат в строй', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const store = (window as unknown as { __GAME__: { setState: (s: Record<string, unknown>) => void; getState: () => any } }).__GAME__;
    store.setState({ seed: 888, alienDelayMs: 0 });
    store.getState().startMission();
  });
  await page.waitForTimeout(2500);

  // Раненый боец и медик рядом с ним: аптечка, TU и позиция задаются напрямую.
  const ids = await page.evaluate(() => {
    const store = (window as unknown as { __GAME__: { setState: (s: Record<string, unknown>) => void; getState: () => any } }).__GAME__;
    const battle = store.getState().battle;
    const squad = battle.units.filter((u: any) => u.faction === 'xcom');
    const wounded = squad[0];
    const medic = squad[1];
    const units = battle.units.map((u: any) => {
      if (u.id === wounded.id) return { ...u, hp: 0, alive: false, downed: true, bleedOut: 5 };
      if (u.id === medic.id) {
        return { ...u, x: wounded.x + 1, y: wounded.y, tu: u.maxTu, medkits: 2, rockets: 2 };
      }
      return u;
    });
    store.setState({ battle: { ...battle, units, selectedId: medic.id, events: [] } });
    return { wounded: wounded.id, medic: medic.id };
  });

  await expect(page.getByTestId(`squad-down-${ids.wounded}`)).toBeVisible();
  await expect(page.getByTestId('hud-revive')).toBeEnabled();
  await expect(page.getByTestId('hud-rockets')).toContainText('2');
  await page.getByTestId('hud-rocket').click();

  // Раненый должен лежать на карте и находиться кликом: тело + крест над ним.
  await page.evaluate((id) => {
    (window as unknown as { __BATTLE_VIEW__: { focusUnit: (id: string) => void } }).__BATTLE_VIEW__.focusUnit(id);
  }, ids.wounded);
  // Ждём, пока тело осядет: по летящей фигуре луч мыши может промахнуться.
  await expect
    .poll(
      () =>
        page.evaluate((id) => {
          const view = (window as unknown as { __BATTLE_VIEW__: any }).__BATTLE_VIEW__;
          return view.unitViews.get(id)?.death as number;
        }, ids.wounded),
      { timeout: 5000 }
    )
    .toBe(1);
  const body = await page.evaluate((id) => {
    const view = (window as unknown as { __BATTLE_VIEW__: any }).__BATTLE_VIEW__;
    return view.unitScreenPoint(id) as { x: number; y: number };
  }, ids.wounded);
  const picked = await page.evaluate((point) => {
    const view = (window as unknown as { __BATTLE_VIEW__: any }).__BATTLE_VIEW__;
    return view.pick(point.x, point.y) as { unitId?: string };
  }, body);
  expect(picked.unitId, `тело раненого не находится под курсором (${JSON.stringify(body)})`).toBe(ids.wounded);
  await page.screenshot({ path: `${SHOTS}/31-wounded-hud.png` });

  // Клик по телу раненого поднимает его так же, как кнопка «реаним.».
  await page.mouse.click(body.x, body.y);
  await expect
    .poll(async () =>
      page.evaluate(
        (id) =>
          (window as unknown as { __GAME__: { getState: () => any } })
            .__GAME__.getState()
            .battle.units.find((unit: any) => unit.id === id)?.alive ?? false,
        ids.wounded
      )
    )
    .toBe(true);
  const afterRevive = await page.evaluate(
    (args) => {
      const battle = (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().battle;
      const wounded = battle.units.find((u: any) => u.id === args.wounded);
      const medic = battle.units.find((u: any) => u.id === args.medic);
      return { hp: wounded.hp, tu: wounded.tu, medkits: medic.medkits };
    },
    ids
  );
  expect(afterRevive.hp).toBeGreaterThan(0);
  expect(afterRevive.tu).toBe(0);
  expect(afterRevive.medkits).toBe(1);

  // Ракетный залп по пустой клетке: тратит ракету и очки действия.
  const rocket = await page.evaluate(
    (id) => {
      const store = (window as unknown as { __GAME__: { getState: () => any } }).__GAME__;
      const battle = store.getState().battle;
      // Реанимация съела 25 TU: на залп (38) нужен полный запас.
      const units = battle.units.map((u: any) => (u.id === id ? { ...u, tu: u.maxTu } : u));
      store.setState({ battle: { ...battle, units } });
      const unit = units.find((u: any) => u.id === id);
      // Клетка для залпа выбирается перебором: рядом могут быть деревья и обломки, закрывающие обзор.
      const offsets = [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
        [3, 0],
        [0, 3]
      ];
      for (const [dx, dy] of offsets) {
        store.getState().fireRocketAt(unit.x + dx, unit.y + dy);
        const rockets = store.getState().battle.units.find((u: any) => u.id === id).rockets;
        if (rockets === 1) break;
      }
      const final = store.getState();
      return {
        rockets: final.battle.units.find((u: any) => u.id === id).rockets,
        tu: final.battle.units.find((u: any) => u.id === id).tu,
        phase: final.battle.phase,
        toast: final.toasts.map((t: any) => t.text).slice(-3)
      };
    },
    ids.medic
  );
  expect(rocket.rockets).toBe(1);
  await page.screenshot({ path: `${SHOTS}/32-rocket.png` });
  expect(errors).toHaveLength(0);
});

test('графика: бюджет draw calls и качество моделей в тактической сцене', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const store = (window as unknown as { __GAME__: { setState: (s: Record<string, unknown>) => void; getState: () => any } }).__GAME__;
    store.setState({ seed: 4242, alienDelayMs: 0 });
    store.getState().startMission();
  });
  await expect(page.getByTestId('battle-stage')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(2500);

  const stats = await page.evaluate(
    () => (window as unknown as { __BATTLE__?: { stats: () => { calls: number; triangles: number; fps: number } } }).__BATTLE__?.stats() ?? null
  );
  expect(stats).not.toBeNull();
  // Бюджет из спецификации: 120 вызовов на кадр вместе с постобработкой.
  expect(stats!.calls).toBeGreaterThan(0);
  expect(stats!.calls).toBeLessThanOrEqual(120);
  expect(stats!.triangles).toBeLessThan(600_000);

  // Модели юнитов собраны из слитых мешей: не больше 16 мешей на фигуру.
  const detail = await page.evaluate(
    () => (window as unknown as { __BATTLE__: { unitMeshCount: () => { meshes: number; units: number } } }).__BATTLE__.unitMeshCount()
  );
  expect(detail.units).toBeGreaterThan(0);
  expect(detail.meshes / detail.units).toBeLessThanOrEqual(16);

  await page.screenshot({ path: `${SHOTS}/28-graphics-battle.png` });
  expect(errors).toHaveLength(0);
});

test('геоскейп на телефоне: панели не закрывают глобус', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await expect(page.getByTestId('geo-globe')).toBeVisible();
  await page.waitForTimeout(1200);

  // Колонки базы на телефоне скрыты, вместо них — строка статуса и лента действий.
  await expect(page.getByTestId('geo-status-mobile')).toBeVisible();
  await expect(page.getByTestId('geo-actions-mobile')).toBeVisible();
  await expect(page.getByTestId('geo-base')).toBeHidden();

  // Глобус занимает почти всю ширину: ни одна панель его не перекрывает.
  const globe = await page.getByTestId('geo-globe').boundingBox();
  expect(globe!.width).toBeGreaterThan(340);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // Действия доступны через мобильную ленту.
  await page.getByTestId('geo-research-m').click();
  await expect(page.getByTestId('panel-research')).toBeVisible();
  await page.getByTestId('panel-research').getByLabel('Закрыть').click();
  await page.getByTestId('geo-mods-m').click();
  await expect(page.getByTestId('panel-mods')).toBeVisible();
  await page.getByTestId('panel-mods').getByLabel('Закрыть').click();

  await page.screenshot({ path: `${SHOTS}/29-geo-mobile.png` });
  expect(errors).toHaveLength(0);
});

test('моды: окно показывает состояние и перечитывает index.json', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(900);

  await page.getByTestId('geo-mods').click();
  await expect(page.getByTestId('panel-mods')).toBeVisible();
  await expect(page.getByTestId('panel-mods')).toContainText('mods/index.json');
  await expect(page.getByTestId('mods-empty')).toBeVisible();
  await page.getByTestId('mods-reload').click();
  await expect.poll(async () =>
    page.evaluate(() => (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().mods.loaded)
  ).toBe(true);
  await page.screenshot({ path: `${SHOTS}/30-mods.png` });

  // Образец мода лежит в сборке и описывает оружие с числовыми полями.
  const example = await page.evaluate(async () => {
    const response = await fetch('mods/example.json');
    const data = await response.json();
    return { name: data.name as string, weapon: data.weapons?.[0] as Record<string, unknown> };
  });
  expect(example.name).toContain('карабин');
  expect(example.weapon.id).toBe('arc_rifle');
  expect(typeof example.weapon.damage).toBe('number');
  expect(errors).toHaveLength(0);
});

test('граната летит на 12 клеток, бойца меняют только с подтверждением', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(800);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(1200);
  await page.getByTestId('geo-start-mission').click();
  await page.getByTestId('squad-launch').click();
  await expect(page.getByTestId('battle-stage')).toBeVisible();
  await page.waitForTimeout(1500);

  // Дальность: бросок на 12 клеток проходит, на 13 — отказ с объяснением дистанции.
  const near = await page.evaluate(() => {
    const game = (window as unknown as { __GAME__: any }).__GAME__;
    const battle = game.getState().battle;
    const unit = battle.units.find((u: any) => u.id === battle.selectedId);
    unit.grenades = 2;
    unit.tu = unit.maxTu;
    game.getState().throwGrenadeAt(unit.x + 12, unit.y, 'frag');
    const after = game.getState().battle.units.find((u: any) => u.id === unit.id);
    return { grenades: after.grenades, tu: after.tu };
  });
  expect(near.grenades).toBe(1);
  expect(near.tu).toBeLessThan(50);

  const far = await page.evaluate(() => {
    const game = (window as unknown as { __GAME__: any }).__GAME__;
    const battle = game.getState().battle;
    const unit = battle.units.find((u: any) => u.id === battle.selectedId);
    unit.tu = unit.maxTu;
    const before = unit.grenades;
    game.getState().throwGrenadeAt(unit.x + 13, unit.y, 'frag');
    const state = game.getState();
    const after = state.battle.units.find((u: any) => u.id === unit.id);
    return { before, after: after.grenades, toast: state.toasts.at(-1)?.text ?? '' };
  });
  expect(far.after).toBe(far.before);
  expect(far.toast).toContain('12');

  // Смена бойца: у текущего остались TU — сначала спрашиваем.
  const first = (await readState(page)).battle!.selectedId;
  await page.getByTestId('hud-next').click();
  await expect(page.getByTestId('hud-switch-confirm')).toBeVisible();
  await expect(page.getByTestId('hud-switch-confirm')).toContainText(/TU/);
  await page.screenshot({ path: `${SHOTS}/36-switch-confirm.png` });
  await page.getByTestId('hud-confirm-cancel').click();
  await expect(page.getByTestId('hud-switch-confirm')).toHaveCount(0);
  expect((await readState(page)).battle!.selectedId).toBe(first);

  await page.getByTestId('hud-next').click();
  await page.getByTestId('hud-switch-yes').click();
  await page.waitForTimeout(200);
  expect((await readState(page)).battle!.selectedId).not.toBe(first);
});

test('исследование показывает срок и идёт впятеро быстрее', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(800);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(1200);
  await page.getByTestId('geo-research').click();
  await expect(page.getByTestId('panel-research')).toBeVisible();
  await page.getByTestId('research-xeno_biology').click();
  await expect(page.getByTestId('research-eta')).toContainText('минут');

  const progress = await page.evaluate(() => {
    const game = (window as unknown as { __GAME__: any }).__GAME__;
    const before = game.getState().geo.research.progress;
    game.getState().advance(60);
    return { before, after: game.getState().geo.research?.progress ?? 999 };
  });
  // 6 учёных × 60 минут / 12 = 30 очков за игровой час.
  expect(progress.after - progress.before).toBeCloseTo(30, 0);
});

test('лазер: исследование открывает винтовку, склад выдаёт её одному бойцу', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(2500);
  await page.getByTestId('menu-new-game').click();
  await expect(page.getByTestId('geo-globe')).toBeVisible();

  const read = () =>
    page.evaluate(() => {
      const state = (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState();
      return {
        laserStock: state.geo.storage.laser ?? 0,
        weapons: state.geo.soldiers.slice(0, 2).map((soldier: any) => soldier.weaponId),
        toast: state.toasts.at(-1)?.text ?? ''
      };
    });

  // До исследования лазера в рюкзаке нет.
  const ids: string[] = await page.evaluate(() =>
    (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().geo.soldiers.slice(0, 2).map((soldier: any) => soldier.id)
  );
  await page.evaluate((id) => (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().openLoadout(id), ids[0]);
  await expect(page.getByTestId('panel-loadout')).toBeVisible();
  await expect(page.getByTestId('loadout-weapon-laser')).toHaveCount(0);
  // На телефоне список оружия идёт первым: манекен не должен выдавливать его за экран.
  const layout = await page.evaluate(() => {
    const rifle = document.querySelector('[data-testid="loadout-weapon-rifle"]')!.getBoundingClientRect();
    const weight = document.querySelector('[data-testid="loadout-weight"]')!.getBoundingClientRect();
    return { rifleTop: rifle.top, rifleBottom: rifle.bottom, weightTop: weight.top, viewport: innerHeight };
  });
  expect(layout.rifleTop).toBeLessThan(layout.weightTop);
  expect(layout.rifleBottom).toBeLessThan(layout.viewport);
  await page.getByTestId('panel-loadout').getByLabel('Закрыть').click();

  // Изучили «Лазерную оптику» и мастерская выпустила одну винтовку.
  await page.evaluate(() => {
    const store = (window as unknown as { __GAME__: { getState: () => any; setState: (state: any) => void } }).__GAME__;
    const geo = store.getState().geo;
    store.setState({
      geo: {
        ...geo,
        completedResearch: [...new Set([...geo.completedResearch, 'xeno_biology', 'laser_theory'])],
        storage: { ...geo.storage, laser: 1 }
      }
    });
  });

  await page.evaluate((id) => (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().openLoadout(id), ids[0]);
  await expect(page.getByTestId('loadout-weapon-laser')).toBeVisible();
  await expect(page.getByTestId('loadout-weapon-stock-laser')).toHaveText('склад 1');
  await page.getByTestId('loadout-weapon-laser').click();
  await expect.poll(async () => (await read()).weapons[0]).toBe('laser');
  await expect.poll(async () => (await read()).laserStock).toBe(0);
  await page.screenshot({ path: `${SHOTS}/38-laser-equipped.png` });
  await page.getByTestId('panel-loadout').getByLabel('Закрыть').click();

  // Второму бойцу винтовки не хватает: смена отменяется с понятной причиной.
  await page.evaluate((id) => (window as unknown as { __GAME__: { getState: () => any } }).__GAME__.getState().openLoadout(id), ids[1]);
  await expect(page.getByTestId('loadout-weapon-stock-laser')).toHaveText('нет на складе');
  await page.getByTestId('loadout-weapon-laser').click();
  await expect.poll(async () => (await read()).toast).toContain('на складе нет');
  expect((await read()).weapons[1]).not.toBe('laser');
  await page.screenshot({ path: `${SHOTS}/39-laser-denied.png` });
  expect(errors).toHaveLength(0);
});

test('исследования расширяют отсек до шести мест и усиливают стан-луч', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(1200);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(800);

  // Отсеки изучены: в сборах появляется шесть мест, и все шесть бойцов влезают.
  await page.evaluate(() => {
    const game = (window as unknown as { __GAME__: any }).__GAME__;
    const geo = game.getState().geo;
    game.setState({
      seed: 99,
      alienDelayMs: 0,
      geo: { ...geo, completedResearch: ['laser_theory', 'ufo_nav', 'squad_bay', 'squad_bay_2', 'stun_amplifier'] }
    });
  });
  await page.getByTestId('geo-start-mission').click();
  await expect(page.getByTestId('squad-counter')).toContainText('6 / 6');
  await page.getByTestId('squad-auto').click();
  await expect(page.getByTestId('squad-counter')).toContainText('6 / 6');
  await page.screenshot({ path: `${SHOTS}/46-six-soldiers-squad.png` });

  await page.getByTestId('squad-launch').click();
  await expect.poll(async () => (await readState(page)).battle !== null, { timeout: 15000 }).toBe(true);
  await page.waitForTimeout(1500);

  const squad = await page.evaluate(() => {
    const battle = (window as unknown as { __GAME__: any }).__GAME__.getState().battle;
    const soldiers = battle.units.filter((u: any) => u.faction === 'xcom');
    return {
      count: soldiers.length,
      cells: new Set(soldiers.map((u: any) => `${u.x}:${u.y}`)).size,
      stunRange: battle.stunRange,
      stunTurns: battle.stunTurns,
      stunBonus: battle.stunChanceBonus
    };
  });
  expect(squad).toEqual({ count: 6, cells: 6, stunRange: 7, stunTurns: 6, stunBonus: 10 });
  await expect(page.getByTestId('hud-stun')).toHaveAttribute('title', /дальность 7 клеток/);
  await page.screenshot({ path: `${SHOTS}/47-six-soldiers-battle.png` });
  expect(errors).toHaveLength(0);
});

test('сбор отряда: выбор бойцов, вместимость отсека и рюкзак перед вылетом', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(1200);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(800);

  await page.getByTestId('geo-start-mission').click();
  await expect(page.getByTestId('panel-squad-picker')).toBeVisible();
  // Ждём окончания анимации появления: иначе на скриншоте панель ещё прозрачная.
  await page.waitForTimeout(700);
  // По умолчанию штаб предлагает первых четырёх готовых.
  await expect(page.getByTestId('squad-counter')).toContainText('4 / 4');

  await page.getByTestId('squad-clear').click();
  await expect(page.getByTestId('squad-counter')).toContainText('0 / 4');
  await expect(page.getByTestId('squad-launch')).toBeDisabled();

  const ids = await page.evaluate(() =>
    (window as unknown as { __GAME__: any }).__GAME__.getState().geo.soldiers.map((s: any) => s.id)
  );
  for (const id of ids.slice(0, 4)) await page.getByTestId(`squad-pick-${id}`).click();
  await expect(page.getByTestId('squad-counter')).toContainText('4 / 4');

  // Пятый боец не влезает: отказ с объяснением, выбор не меняется.
  await page.getByTestId(`squad-pick-${ids[4]}`).click();
  await expect(page.getByTestId('squad-counter')).toContainText('4 / 4');
  await expect(page.locator('body')).toContainText('4 места');

  // Рюкзак открывается прямо из сборов и возвращает обратно.
  await page.getByTestId(`squad-loadout-${ids[0]}`).click();
  await expect(page.getByTestId('panel-loadout')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/40-squad-loadout.png` });
  await page.getByTestId('panel-loadout-close').click();

  // Снимаем первого и ставим последнего: в бой идёт именно выбранный состав.
  await page.getByTestId('geo-start-mission').click();
  await page.getByTestId(`squad-pick-${ids[0]}`).click();
  await page.getByTestId(`squad-pick-${ids[4]}`).click();
  await expect(page.getByTestId('squad-preview')).toContainText(ids.length ? 'На задание' : 'На задание');
  await page.screenshot({ path: `${SHOTS}/41-squad-picker.png` });
  await page.getByTestId('squad-launch').click();
  await page.waitForSelector('[data-testid="battle-stage"]', { timeout: 20_000 });

  const squadIds = await page.evaluate(() => {
    const state = (window as unknown as { __GAME__: any }).__GAME__.getState();
    return {
      chosen: state.geo.squadIds,
      inBattle: state.battle.units.filter((u: any) => u.faction === 'xcom').map((u: any) => u.id)
    };
  });
  expect(squadIds.chosen).toHaveLength(4);
  expect(squadIds.chosen).not.toContain(ids[0]);
  expect(squadIds.inBattle.sort()).toEqual([...squadIds.chosen].sort());
  expect(errors).toHaveLength(0);
});

test('лаборатория: допрос пленного открывает тему и ускоряет исследование', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(1200);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(800);

  await page.evaluate(() => {
    const game = (window as unknown as { __GAME__: any }).__GAME__;
    const state = game.getState();
    game.setState({ geo: { ...state.geo, money: 1200, captives: { grey: 2 } } });
  });

  await page.getByTestId('geo-lab').click();
  await expect(page.getByTestId('panel-lab')).toBeVisible();
  await expect(page.getByTestId('lab-captive-grey')).toContainText('×2');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/42-lab-captives.png` });

  await page.getByTestId('interrogate-grey').click();
  await expect(page.locator('body')).toContainText('Пси-лаборатория');
  const after = await page.evaluate(() => {
    const state = (window as unknown as { __GAME__: any }).__GAME__.getState();
    return { research: state.geo.completedResearch, captives: state.geo.captives, money: state.geo.money };
  });
  expect(after.research).toContain('psi_lab');
  expect(after.captives.grey).toBe(1);
  expect(after.money).toBe(1100);
  expect(errors).toHaveLength(0);
});

test('стан-луч: пришельца берут живым, он пропускает ходы и уезжает в «Содержание»', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto('/');
  await page.waitForTimeout(1500);
  await page.getByTestId('menu-new-game').click();
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    const game = (window as unknown as { __GAME__: any }).__GAME__;
    game.setState({ seed: 4242, alienDelayMs: 0 });
    game.getState().startMission();
  });
  await expect(page.getByTestId('battle-stage')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(1800);

  // Двое пришельцев: одного ставим вплотную к бойцу, второго оставляем вдали.
  const setup = await page.evaluate(() => {
    const game = (window as unknown as { __GAME__: any }).__GAME__;
    const battle = game.getState().battle;
    const soldier = battle.units.find((u: any) => u.faction === 'xcom');
    const aliens = battle.units.filter((u: any) => u.faction === 'alien');
    const target = aliens[0];
    const keeper = aliens[1] ?? aliens[0];
    const units = battle.units.map((u: any) => {
      if (u.id === target.id) return { ...u, x: soldier.x + 1, y: soldier.y };
      if (u.faction === 'alien' && u.id !== keeper.id) return { ...u, alive: false, hp: 0 };
      if (u.id === soldier.id) return { ...u, tu: u.maxTu, aim: 95 };
      return u;
    });
    game.setState({
      battle: {
        ...battle,
        units,
        selectedId: soldier.id,
        visible: battle.visible.map(() => true),
        explored: battle.explored.map(() => true),
        events: []
      }
    });
    return { soldier: soldier.id, alien: target.id, keeper: keeper.id, species: target.alienId ?? 'grey', hp: target.hp };
  });

  await expect(page.getByTestId('hud-stun')).toBeEnabled();
  await page.getByTestId('hud-stun').click();
  await page.waitForTimeout(500);

  // Стан-луч не гарантирован: повторяем попытки, каждый раз возвращая TU бойцу.
  let stunned = false;
  for (let attempt = 0; attempt < 6 && !stunned; attempt++) {
    const point = await page.evaluate((id) => {
      const view = (window as unknown as { __BATTLE_VIEW__: any }).__BATTLE_VIEW__;
      view.focusUnit(id);
      return view.unitScreenPoint(id) as { x: number; y: number } | null;
    }, setup.alien);
    expect(point, 'пришелец должен быть виден на экране').not.toBeNull();
    await page.mouse.click(point!.x, point!.y);
    await page.waitForTimeout(400);
    stunned = await page.evaluate(
      (id) => Boolean((window as unknown as { __GAME__: any }).__GAME__.getState().battle.units.find((u: any) => u.id === id)?.stunTurns),
      setup.alien
    );
    if (!stunned) {
      await page.evaluate((args) => {
        const game = (window as unknown as { __GAME__: any }).__GAME__;
        const battle = game.getState().battle;
        game.setState({
          battle: {
            ...battle,
            // Бросок стана детерминирован seed'ом: без смены seed повтор был бы тем же промахом.
            seed: battle.seed + 97 * (args.attempt + 1),
            units: battle.units.map((u: any) => (u.id === args.soldier ? { ...u, tu: u.maxTu } : u)),
            selectedId: args.soldier
          }
        });
        game.getState().stunAt(args.alien);
      }, { soldier: setup.soldier, alien: setup.alien, attempt });
      await page.waitForTimeout(400);
      stunned = await page.evaluate(
        (id) => Boolean((window as unknown as { __GAME__: any }).__GAME__.getState().battle.units.find((u: any) => u.id === id)?.stunTurns),
        setup.alien
      );
    }
  }
  expect(stunned, 'стан-луч так и не сработал').toBe(true);

  // Пришелец жив, HP не тронуто, в журнале есть запись про оглушение.
  const after = await page.evaluate((id) => {
    const battle = (window as unknown as { __GAME__: any }).__GAME__.getState().battle;
    const alien = battle.units.find((u: any) => u.id === id);
    return {
      alive: alien.alive,
      hp: alien.hp,
      stunTurns: alien.stunTurns,
      x: alien.x,
      y: alien.y,
      log: battle.log.slice(0, 4)
    };
  }, setup.alien);
  expect(after.alive).toBe(true);
  expect(after.hp).toBe(setup.hp);
  expect(after.stunTurns).toBeGreaterThan(0);
  expect(after.log.some((line: string) => line.includes('стан-луч') || line.includes('оглушён'))).toBe(true);

  // Ход пришельцев: оглушённый остаётся на месте, счётчик оглушения тикает.
  await page.evaluate(async () => {
    await (window as unknown as { __GAME__: any }).__GAME__.getState().endTurn();
  });
  await page.waitForTimeout(600);
  const skipped = await page.evaluate((id) => {
    const battle = (window as unknown as { __GAME__: any }).__GAME__.getState().battle;
    const alien = battle.units.find((u: any) => u.id === id);
    return { x: alien.x, y: alien.y, stunTurns: alien.stunTurns, outcome: battle.outcome };
  }, setup.alien);
  expect({ x: skipped.x, y: skipped.y }).toEqual({ x: after.x, y: after.y });
  expect(skipped.stunTurns).toBe(after.stunTurns - 1);
  expect(skipped.outcome).toBe('ongoing');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/44-stun-capture.png` });

  // Добиваем второго пришельца — оглушённый уезжает в «Содержание» живым.
  await page.evaluate(async (keeper) => {
    const game = (window as unknown as { __GAME__: any }).__GAME__;
    const battle = game.getState().battle;
    game.setState({
      battle: {
        ...battle,
        units: battle.units.map((u: any) => (u.id === keeper ? { ...u, alive: false, hp: 0 } : u))
      }
    });
    await game.getState().endTurn();
  }, setup.keeper);

  await expect(page.getByTestId('result-screen')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('result-screen')).toContainText('ПОБЕДА');
  await expect(page.getByTestId('result-screen')).toContainText('Содержание');
  const report = await page.evaluate(() => (window as unknown as { __GAME__: any }).__GAME__.getState().report);
  expect(report.capturedAliens).toContain(setup.species);

  await page.getByTestId('result-to-geo').click();
  await expect(page.getByTestId('geo-start-mission')).toBeVisible();
  const geo = await page.evaluate(() => {
    const state = (window as unknown as { __GAME__: any }).__GAME__.getState();
    return { captives: state.geo.captives, log: state.geo.log.slice(0, 3) };
  });
  expect(geo.captives[setup.species] ?? 0).toBeGreaterThanOrEqual(1);
  expect(geo.log.some((line: string) => line.includes('Содержание'))).toBe(true);
  expect(errors).toHaveLength(0);
});
