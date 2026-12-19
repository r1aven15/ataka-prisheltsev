# AGENTS.md — память проекта «АТАКА ПРИШЕЛЬЦЕВ»

## Что это
Тактическая стратегия (вдохновлена X-COM) на русском: глобус + база + пошаговый изометрический бой.
Стек: TypeScript, React 19, Zustand, Three.js (WebGL2), Vite 6, Tailwind 4, Vitest, Playwright, Capacitor 7.

## Команды
- `npm run dev` — dev-сервер на `http://localhost:12000` (0.0.0.0).
- `npm run build` — `tsc --noEmit` + vite build в `dist/` (PWA, service worker).
- `npm test` — типы + 92 юнит-теста (`tests/unit`).
- `npm run test:e2e` — Playwright, конфиг `playwright.config.ts`, preview на 4173, скриншоты в `docs/screenshots`.
- `npm run android:apk` — сборка debug + release APK в `dist/android/` (`app-debug.apk`, `app-release.apk`).

## Сборка Android локально
Нужны JDK 21 (Capacitor 7 требует 21) и Android SDK (platform 35, build-tools 34).
`printf 'sdk.dir=%s\n' "$ANDROID_HOME" > android/local.properties`, затем `cd android && ./gradlew assembleDebug`.
JDK 17 не подходит: `error: invalid source release: 21`.

## Архитектура
- `src/logic/*` — чистая логика без DOM. Любая игровая механика живёт здесь и покрывается юнит-тестами.
- `src/game/*` — Three.js: `engine.ts` (рендерер, постобработка), `battleView.ts` (карта, юниты, подсветка),
  `globeView.ts` (глобус), `textures.ts` (процедурные текстуры), `models.ts` (low-poly), `fx.ts` (эффекты).
- `src/store/gameStore.ts` — Zustand, единственная точка входа для UI; в `window.__GAME__` для e2e.
- `src/data/*.json` — контент (оружие, пришельцы, исследования, корабли); `registry.ts` валидирует ссылки.

## Правила, выученные на практике
- **Оверлеи HUD не должны перехватывать указатель.** Обёртка интерфейса поверх canvas — `pointer-events-none`,
  `pointer-events-auto` только на header/footer/панелях. Иначе тапы не доходят до сцены: движение, выбор
  бойца, стрельба и панорама «не работают» (баг 1.0, ловится тестом «камера тянется, бойцы переключаются»).
- Ход пришельцев в сторе асинхронный (`store.endTurn()` — Promise, шаги `beginAlienTurn`/`alienTurnStep`/
  `finishAlienTurn`, пауза `alienDelayMs`). В тестах его нужно `await`, а `alienDelayMs` ставить 0.
- Логический `endTurn(state)` из `src/logic/battle.ts` остаётся синхронным — на нём юнит-тесты.
- e2e-бой должен быть детерминированным: фиксируем `seed` и стартуем миссию в одном `page.evaluate`,
  иначе таймер геоскейпа сдвигает время и зерно боя.
- APK: ключ подписи лежит в `android/keystore.properties` + `*.jks` (оба в .gitignore), в CI ключ
  генерируется одноразово. Release и debug подписаны разными ключами — на телефоне нужно удалить старую сборку.
- Внутри Capacitor service worker не регистрируем (`Capacitor.isNativePlatform()`): ресурсы и так в assets.
- Логика боя должна быть завершаемой: ИИ обязан идти по частичному пути (`reachable` + ближайшая к цели клетка),
  иначе бой зависает, если цель дальше запаса TU.
- Патруль ИИ — только соседние клетки, иначе пришельцы «телепортируются» сквозь стены.
- Кольцо корпуса НЛО делаем с пробоиной: замкнутые стены скрывают внутренности и блокируют линию обзора.
- Визуал проверяем скриншотами Playwright с `--use-angle=swiftshader`: WebGL в контейнере работает только так.
- Скриншоты e2e-тестов перезаписывают `docs/screenshots` — их стоит коммитить как доказательство прогона.
- `dist/` в .gitignore, но `dist/android/app-debug.apk` добавлен принудительно (`git add -f`), vite build
  очищает `dist` — APK копировать после сборки.

## Уроки версии 1.2
- Карта боя по умолчанию 100×100 (`DEFAULT_MAP_W/H`): генерация ~200 мс, поэтому `startMission` асинхронный
  и показывает `LoadingScreen`. Тесты ждут `battle-stage`, а не фиксированную задержку.
- `registry.item(id)` возвращает первый предмет для неизвестного id — для заказов мастерской использовать
  `productionCatalog(geo).find(...)`, иначе любое оружие превращается в гранату.
- Исследования платные: `researchBlocker()` проверяет деньги, склад и предыдущие темы. В тестах темы с
  `requires` нужно предварительно положить в `completedResearch`.
- Артефакты подбираются в `moveUnit` через `collectPickups(state, unit, walked)`; отдельный вызов не нужен.
- Мини-карта позиционируется ниже шапки (`top-9`): иначе перехватывает клики по кнопке «отход».
- e2e-тап по клетке проверяем через `view.pick(screen.x, screen.y)` — проекция центра клетки может попасть
  в дерево перед ней, и тогда проверка «боец сдвинулся» падает случайно.
- Трофеи с задания считает `battleSalvage()` в `src/logic/battle.ts` и `applyBattleReport()` в геоскейпе.

## CI
`.github/workflows/deploy.yml`: job `test` (типы, vitest, playwright), `pages` (GitHub Pages), `android`
(APK + релиз `latest`). `android-actions/setup-android@v3` в этом раннере падает на лицензиях — SDK уже
предустановлен, лицензии принимаем вручную через `sdkmanager --licenses`.

## Версия 1.3 (рынок, штаб, наблюдение)
- `src/logic/market.ts` — каталог рынка (`marketCatalog`, `marketBuy`, `marketSell`, `storageValue`);
  UI в `src/ui/tradePanels.tsx` (`MarketPanel`, `CommandPanel`), кнопки `geo-market` / `geo-command`.
- Страны: `Country[]` в `GeoState` (`createCountries`, `dailyFunding`, `countryMission`), награды и паника
  применяются в `applyBattleReport` по `report.countryId`; `startMission(countryId)`.
- Наблюдение: `BattleUnit.overwatch`, `setOverwatch`, `reactionFireAtMover` (экспортирован для тестов),
  `hasContact`, `freeSearchTurn` (патруль пришельцев + полный откат TU). `BattleState.contact` — бейдж
  «ПОИСК»/«БОЙ» в `BattleHud`.
- ИИ: `patrolStep` + `stepToward` (BFS от цели до соседей) — пришельцы выходят из НЛО и идут на отряд.
  Радиус погони 62 клетки, иначе на карте 100×100 контакт не наступает.
- Музыка: `src/game/music.ts` (WebAudio-синтез, режимы calm/tense), кнопка `MusicToggle` в `common.tsx`.
- Модели: `buildSoldier` / `buildAlien` в `src/game/models.ts` переписаны (шлем, визор, ранец, череп,
  броня); помощники `box`, `capsule`, `cylinder`.
- Тесты: `tests/unit/market.test.ts`, `tests/unit/countries.test.ts`; e2e — рынок, штаб, наблюдение.
  Полный бой в e2e идёт до 40 ходов: `test.setTimeout(240_000)`.

## 1.4 — компактный HUD, броня в процентах, вращение глобуса

- **HUD боя — две строки, а не три панели.** `BattleHud.tsx`: первая строка — имя, `MiniBar` (HP/TU/ЭН/МР)
  и отряд одной лентой `overflow-x-auto`; вторая — оружие (клик открывает рюкзак) и
  `grid grid-cols-3 sm:grid-cols-9` кнопок. Кнопка `hud-collapse` сворачивает до строки `hud-compact`.
  На 360×800 HUD занимает ~27 % высоты, на 915×412 — ~23 %; e2e проверяет `< 30 %` и отсутствие
  горизонтальной прокрутки.
- **Броня — процент, а не единицы.** `battle.ts` считает `raw * (1 - armor/100)`; в `armor.json` 0/20/40,
  у пришельцев 10/30. Плоское вычитание делало кевлар бесполезным против плазмы.
- **У пришельцев своё оружие** (`alien_pistol` 20, `alien_rifle` 32, флаг `alien: true` в `Weapon`).
  `availableWeapons()` отфильтровывает его из арсенала: иначе пришельцы «дарили» бойцам «Тяжёлое» 56.
- **Аптечка и смена снаряжения не тратят TU.** `useMedkit` больше не списывает 12 TU.
  `changeWeapon/changeArmor/addItemToSoldier/removeItemFromSoldier` в сторе вызывают
  `syncBattleEquipment()` — правки рюкзака сразу применяются к юниту на карте (новое оружие заряжено).
- **Глобус**: `GlobeView.setSpinSpeed(scale)`, `GeoHud` передаёт `speed / 2` (1× → 1, 30× → 30, пауза → 0),
  автопрокрутка `min(1, 0.05 * scale)` рад/с. Часы в шапке глобуса больше не `hidden sm:block`.
  Для тестов `window.__GLOBE__` с геттером `spinAngle` и полем `idle`.
  В headless `dt` урезан до 0.05 с и кадров мало, поэтому `idle` растёт медленнее реального времени —
  в e2e ждите `waitForFunction(idle > 2.6)`, а не `waitForTimeout(3000)`.
- Не вкладывайте `Btn` в `button`: кнопка «заряд» обёрнута в `<span onClick={stopPropagation}>`,
  иначе клик по оружию открывал рюкзак при перезарядке.
- Тест обновления не должен содержать номер версии: `toContainText(/версия \d+\.\d+/)`.

## 1.3.1 — мобильная вёрстка и проверка обновлений

- **HUD боя адаптивный**: контейнер `flex flex-wrap sm:flex-nowrap`, карточка бойца `order-1 w-full sm:order-3`,
  оружие `order-2`, действия `order-3 flex-1`, отряд `order-4` (на телефоне — горизонтальная лента
  `flex-row flex-wrap`). Теги `Tag` принимают `className`.
- **Не прячьте кнопки классом `hidden`**: `Btn` подставляет `ufo-btn` с `display: inline-flex`, и `hidden`
  проигрывает по каскаду. Оборачивайте в `<div className="hidden sm:block">`.
- **Тосты** держите вне контейнеров с `backdrop-blur`/`backdrop-filter`: они создают containing block,
  и `position: fixed` начинает считаться от панели (тосты прилипали к нижнему краю).
- **Проверка обновлений**: тег релиза — `latest`, версия в названии («АТАКА ПРИШЕЛЬЦЕВ 1.3.0»),
  `checkForUpdate` берёт номер из названия, если тег не числовой (`tests/unit/updater.test.ts`).
- Скриншоты для приёмки: `21-geo-mobile.png`, `24-battle-mobile.png` (360×800), `23-geo-mobile-412.png`.
