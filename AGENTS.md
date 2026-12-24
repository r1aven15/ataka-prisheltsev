# AGENTS.md — память проекта «АТАКА ПРИШЕЛЬЦЕВ»

## Что это
Тактическая стратегия (вдохновлена X-COM) на русском: глобус + база + пошаговый изометрический бой.
Стек: TypeScript, React 19, Zustand, Three.js (WebGL2), Vite 6, Tailwind 4, Vitest, Playwright, Capacitor 7.

## Команды
- `npm run dev` — dev-сервер на `http://localhost:12000` (0.0.0.0).
- `npm run build` — `tsc --noEmit` + vite build в `dist/` (PWA, service worker).
- `npm test` — типы + 243 юнит-теста (`tests/unit`).
- `npm run test:e2e` — Playwright, конфиг `playwright.config.ts`, preview на 4173, скриншоты в `docs/screenshots`.
- `npm run android:apk` — сборка debug + release APK в `dist/android/` (`app-debug.apk`, `app-release.apk`).

## Сборка Android локально
Нужны JDK 21 (Capacitor 7 требует 21) и Android SDK (platform 35, build-tools 34).
В песочнице они лежат в `/workspace/tools/jdk21` и `/workspace/tools/android-sdk`, но в `PATH` их нет:

```bash
export JAVA_HOME=/workspace/tools/jdk21 ANDROID_HOME=/workspace/tools/android-sdk
export PATH=$JAVA_HOME/bin:$PATH
npm run build && npx cap sync android
cd android && ./gradlew assembleDebug assembleRelease
cp app/build/outputs/apk/release/app-release.apk ../dist/android/
```

JDK 17 не подходит: `error: invalid source release: 21`. `apksigner` без `JAVA_HOME` в `PATH`
падает с `exec: java: not found`.

## Архитектура
- `src/logic/*` — чистая логика без DOM. Любая игровая механика живёт здесь и покрывается юнит-тестами.
- `src/logic/biomes.ts` — 6 биомов: палитра, погода, плотность объектов, `biomeForMission(seed, missionIndex)`.
- `src/logic/classes.ts` — 6 классов бойцов: бонусы и пассивки (`healMultiplier`, `explosiveMultiplier`).
- `src/logic/mapgen.ts` — генерация карты по биому + `reachableFrom` для проверки связности.
- `src/logic/missions.ts` — 8 целей операций, ротация, командиры, финал кампании (`campaignComplete`).
- ИИ пришельцев: `bestApproachPath` (укрытия), `bestRetreatPath` (отход раненых), `bestTargetFor` (цель с учётом укрытия).
- `damageCoverNear` в `battle.ts` — разрушение укрытий; `src/logic/visibility.ts` — контраст подсветки хода по биому.
- `src/logic/weather.ts` — стили частиц (дождь/снег/пыль/туман); `commanderAbility` — способности надзирателя и королевы.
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

## Уроки версии 2.2
- **`alive` значит «действует», а не «жив».** Раненый боец: `alive = false`, `downed = true`,
  `bleedOut` (5 → 0). Всё, что фильтрует отряд, должно смотреть на `downed` отдельно: `aliveSquad()`
  возвращает только боеспособных, `downedSquad()` — лежащих. Проверка «погиб» — `!alive && !downed`.
- Реанимация: `reviveUnit(state, medicId, targetId)` — соседняя клетка, аптечка, 25 TU у медика;
  поднятый боец получает 35 % HP и 0 TU, поэтому фактически пропускает ход.
- Победа (`checkOutcome`) сама поднимает раненых с 25 % HP и ставит `medevaced = true`; стор по этому
  флагу отправляет их в госпиталь (`Soldier.injury`, минуты). Отступление раненых не спасает.
- Наблюдение стоит 30 % maxTU (`overwatchCost`) и включается только вручную; ИИ пришельцев
  придерживает TU на наблюдение, иначе он тратит весь ход на шаг и никогда не прикрывается.
- Раненый виден только если `refreshVisibility` не сбрасывает `group.visible` по `alive`:
  проверка должна быть `alive || downed`. В 2.2.0 модель пропадала именно из-за этого, и поднять
  бойца было нельзя — тело не находилось лучом мыши.
- Поза падения держится только на кадре анимации `death < 1`; для раненого `death` должен дойти
  до 1 и остаться там, иначе фигура стоит столбом. Реанимация возвращает стойку через `standUp()`.
- `playwright.config.ts` поднимает `npm run preview` без сборки: **перед e2e обязателен `npm run build`**,
  иначе тестируется старый `dist` и новые `data-testid` «не находятся».
- Бой на 100×100 с новым ИИ доходит до победы за ~30 ходов; в e2e бюджет 60 ходов и таймаут 300 с.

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

## 2.1 — мобильный геоскейп, JSON-моды, звук

- **Геоскейп на телефоне — две полосы, а не колонки.** `GeoHud` держит один список кнопок `ACTIONS`
  и рендерит его дважды: колонкой `hidden sm:flex` и горизонтальной лентой `sm:hidden` с суффиксом
  `-m` в `data-testid`. Не дублируйте `data-testid`: `getByTestId` в Playwright падает на двух
  совпадениях. Колонка базы на телефоне скрыта (`hidden sm:flex`), вместо неё `geo-status-mobile`
  с чипами «база/бойцы/радар/эфир тих» и кнопкой перехвата. Индикатор автосохранения на мобильном
  живёт в строке статуса: в футере он обрезался по правому краю.
- **Моды грузятся после первого рендера.** `main.tsx` вызывает `useGame.getState().loadMods()`;
  `fetchMods` читает `mods/index.json` из `public/mods` (в APK — assets). Сеть не должна задерживать
  старт: ошибка загрузки — это просто пустой список модов и запись в `mods.issues`.
- **Файл мода принимается целиком или отклоняется.** `parseMod` проверяет типы и `id`, `loadModFiles`
  проверяет ссылки (`alien.weaponId`, `research.requires`) уже после применения. Частичные патчи
  существующих `id` разрешены — иначе нельзя менять только `damage` у `rifle`. Для этого в
  `parseMod` передаётся `knownIds` из текущего реестра.
- **Звук — WebAudio-синтез, не файлы.** `src/game/sfx.ts` живёт отдельно от `music.ts`, потому что
  музыку игрок выключает чаще, чем выстрелы. `sfx.init()` вызывается на первом `pointerdown`
  (в `main.tsx`), иначе браузер блокирует контекст. В jsdom/headless `AudioContext` может отсутствовать —
  движок молча выходит.
- **Мораль снижает меткость** (`shotChance`, штраф до −27.5 при morale 0). Тесты, которые сравнивают
  шансы, должны явно ставить `morale = 100`, иначе пси-удар в предыдущем шаге сдвинет число.
- **Пришельцы перезаряжаются в начале своего хода** (`alienAct`), иначе к концу боя они стреляют
  «вхолостую» и бой выглядит сломанным.
- **Число врагов** считает `missionEnemies(geo)` в `geoscape.ts`: 3 на старте, +Серый после 3 миссий,
  +Броненосец после 5, +1 на «сложно», потолок 6. e2e нового боя по-прежнему ждёт ровно трёх.
- В песочнице JDK 21 и Android SDK лежат в `/workspace/tools/jdk21` и `/workspace/tools/android-sdk`
  (ставились через Adoptium API и `sdkmanager`; `unzip` в образе нет — распаковывайте `python3 -m zipfile`).

## CI
`.github/workflows/deploy.yml`: job `test` (типы, vitest, playwright), `pages` (GitHub Pages), `android`
(APK + релиз `latest`). `android-actions/setup-android@v3` в этом раннере падает на лицензиях — SDK уже
предустановлен, лицензии принимаем вручную через `sdkmanager --licenses`.

- Прогон по тегу `v*` публикует релиз версии, но **не может** деплоить Pages: среда `github-pages`
  принимает только main. Поэтому у job `pages` стоит `if: github.ref == 'refs/heads/main'` — без него
  релизный прогон краснел после успешных тестов и сборки APK.
- `concurrency: pages-${{ github.ref }}` с `cancel-in-progress: true`: любой пуш в main отменяет
  предыдущий прогон. Не пушить второй коммит, пока идёт сборка APK, иначе получите «The operation
  was canceled» на зелёном Gradle.
- Release-сборка не байт-в-байт детерминирована (debug — детерминирована), поэтому хеш в
  `SHA256SUMS.txt` зеркала и релиза может отличаться. Сверяйте версию и отпечаток ключа, а не хеш.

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

## 2.0 — графика: модели, свет, адаптивное качество

- **Модели — слитые меши, а не десятки примитивов.** `models.ts`: `Part` собирает куски через
  `mergeGeometries` и красит их в цвета вершин (`paint`), материал — `vertexColors: true`.
  На фигуру выходит 12–16 мешей: 2 ноги, бёдра, торс, 2 наплечника, голова, 2 руки, оружие,
  плюс 2–3 меша со свечением. Светящиеся части идут в отдельный `MeshBasicMaterial` без света.
- **Тени-контакты и трава — инстансы.** `buildGrass` кладёт кустики одной `InstancedMesh`
  (альфа-тест по текстуре, без отбрасывания тени), кроны деревьев — три инстанса разного оттенка
  через `setColorAt`. Детали пропсов (ящик, бочка, стена) запекаются в цвета вершин, поэтому
  детализация не добавляет draw calls.
- **Акценты отряда по имени**: `accentIndex(name)` — стабильный хеш в `SOLDIER_ACCENTS`, чтобы бойцы
  не выглядели клонами. Тир брони — `armorTier(percent)`: 0 / 20 / 40+.
- **Качество выбирается по устройству** (`quality.ts`): `initialQuality({dpr, cores, mobile})`,
  `nextPixelRatio(current, fps, seconds, cap)` — вниз через 2 с просадки, вверх через 5 с стабильных
  60 FPS. `BattleHud` передаёт уровень в `BattleView`, поэтому на телефоне тени 1024 и нет SMAA.
- **Камера ближе к отряду**: `centerCamera()` ставит 14 (десктоп) / 18 (портрет), зум 6–26.
  Раньше камера отъезжала на всю карту и юниты были неразличимы.
- **Бюджет кадра проверяется тестом** `графика: бюджет draw calls…`: `window.__BATTLE__.stats()`
  (≤ 120 вызовов, < 600k треугольников) и `unitMeshCount()` (≤ 16 мешей на фигуру).
  `__BATTLE__.stats()` живёт в `engine.ts`; после смены качества пересоздаётся композер.
- **Не включайте `vertexColors` вслепую**: материал с `vertexColors: true` и геометрией без атрибута
  `color` рисует чёрное. В `battleView` флаг считается как `Boolean(geometry.getAttribute('color'))`.
- **Bloom жжёт светлые пикапы.** Порог 0.8 и `emissiveIntensity ≤ 0.3`: иначе артефакты («сплав»)
  превращались в белые пятна на земле.
- Смотреть модели удобно отдельной страницей Vite (`/modelview.html` + `src/dev/modelview.ts`),
  но в репозиторий её не коммитьте: это отладочный инструмент, а не часть игры.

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

## 2.5.0 — сбор отряда, подготовка бойцов, лаборатория

- **Отряд выбирает игрок, а не порядок в казарме.** `GeoState.squadIds` — выбор на следующий вылет;
  `squadForMission(geo)` берёт выбранных (только живых и не в госпитале), при пустом списке — первых
  готовых. `normalizeSquad(geo, ids)` чистит выбор от выбывших и обрезает по `squadCapacity(geo)`
  (4 + «Расширенный десантный отсек» = 5).
- **`startMission` не должен упираться в форму.** Программный вызов (`store.getState().startMission()`)
  идёт с автоподбором, поэтому e2e-тесты боя не сломались. Ограничение выбора живёт в UI: кнопка
  «Вылет» в окне сборов `disabled` при нулевом составе.
- **`openSquadPicker` дозаполняет пустой выбор** первыми готовыми бойцами: окно всегда открывается
  с рабочим составом, и «Снять всех» — осознанное действие игрока.
- **Все кнопки вылета идут через сборы**: `geo-start-mission`, `geo-crash-mission`,
  `geo-m-crash-mission`, `country-mission-*` (`CommandPanel` → `openSquadPicker(countryId)`).
  Если добавляете новую точку запуска — открывайте окно, а не зовите `startMission` напрямую.
- **Бонусы подготовки** — `rosterBonus(completed)` + `ROSTER_UPGRADES` в `geoscape.ts`
  (`combat_training` +10 TU/+1 реакция, `composite_plating` +12 HP, `neural_link` +6 меткости).
  Применяются в `createBattle({ rosterBonus })` и показываются через `combatStats(soldier, completed)`.
  Добавили тему — впишите её и в `ROSTER_UPGRADES`, и в `unlockName` в `panels.tsx`.
- **Пленные**: `missionCaptives(geo, report)` даёт одного пришельца за победу (до `CONTAINMENT_CAPACITY`
  = 6), `applyBattleReport` кладёт его в `geo.captives`. Допрос — `interrogate(geo, species)`:
  первый пленный вида открывает `INTERROGATION_TOPICS[species]` без очереди, дальше +40 очков в текущую
  тему; без активного исследования допрос отказывает, чтобы пленный не пропадал зря.
- **Старые сохранения**: `continueGame` досоздаёт `squadIds` и `captives`; новые поля в `GeoState`
  держите опциональными (`?`), иначе загрузка старого сейва даст `undefined` в UI.
- **Кнопка вылета в окне сборов — `sticky bottom-0`**: список бойцов прокручивается, а решение всегда
  под рукой (проверено на 915×412 и 390×844).
- Тесты: `tests/unit/roster.test.ts` (14), e2e «сбор отряда…» и «лаборатория: допрос пленного…».

## 2.4.1 — снаряжение из исследований и склада

- **Доступ к оружию и броне считается по `unlocks` темы, а не по id предмета.** В `completedResearch`
  лежат id исследований (`laser_theory`), поэтому прежняя проверка `completed.includes('laser')` никогда
  не срабатывала: лазер и плазма не появлялись в рюкзаке. Используйте `researchUnlocked(completed, id)`
  из `logic/loadout.ts` (ищет темы, у которых `unlocks` содержит id).
- **Склад — единственный источник техники tier ≥ 2.** `availableWeapons(completed, storage)` и
  `availableArmor(completed, storage)` показывают позицию, если тема изучена **или** на складе есть
  хотя бы одна единица (куплено на рынке / собрано в мастерской).
- **Выдача и возврат — через `equipWeapon` / `equipArmor`**: списывают единицу со склада и возвращают
  прежнюю технику. `gameStore.changeWeapon/changeArmor/autoEquipSoldier` не должны менять `weaponId`
  напрямую, иначе один лазер окажется у всего отряда. Базовое оружие (tier ≤ 1) по-прежнему «по штату».
- **`autoEquip` берёт только то, что есть на складе** (`owned()`), иначе боец «получал» несуществующий
  лазер после одного исследования.
- **Тема «Тяжёлая плазма»** открывает оружие `heavy_plasma` в `weapons.json` (раньше `unlocks`
  ссылался на несуществующий id). Ракетница к нему выдаётся так же, как к «Тяжёлому».
- **Бонусы исследований в бою**: `createBattle({ medkitHeal, psiShield })` —
  «Ксенобиология» даёт 40 HP за аптечку (`MEDKIT_HEAL_IMPROVED`), «Пси-лаборатория» режет потерю морали
  от пси-удара вдвое (`PSI_MORALE_LOSS = 18` → 9). `startMission` передаёт флаги по `completedResearch`.
- **Рынок**: предметы с исследованием (`satellite`) продаются только после темы, трофеи с ценой 0 не
  покупаются (`canBuy`).
- **Порядок блоков рюкзака**: оружие `order-1`, манекен `order-2`, снаряжение `order-3` (на `lg` — три
  колонки). Манекен первым ломал альбомный телефон: список оружия уезжал под фолд, e2e проверяет
  `loadout-weapon-rifle.top < loadout-weight.top`.
- Тесты: `tests/unit/loadout.test.ts`, e2e «лазер: исследование открывает винтовку, склад выдаёт её
  одному бойцу».

## 2.4.0 — угроза, награда специалистами, дальние гранаты, подтверждение смены бойца

- **Уровень угрозы** — `threatLevel(geo)` в `geoscape.ts` (0…5: исследования / 2 + победы / 2 + лучшее
  звание / 2). `startMission` передаёт его в `createBattle({ threat })`, бой хранит `state.threat`.
  Поправки к пришельцам живут в `createBattle`: меткость ±5 за уровень, реакция ±3, здоровье ×(1 + 0.09·уровень).
  `BASE_THREAT = 2` — «нейтральные» характеристики; тесты без `threat` получают их.
- **Пришельцы «медлят»** в `alienAct` при `threat ≤ 1` (35 % / 18 % ходов): пишут в лог «медлит» и уходят
  в наблюдение. Сид от `seed + turn + позиции`, поэтому повторяемо.
- **Дальность гранаты** — `GRENADE_RANGE = 12` (было 8), `GrenadeResult.reason` объясняет промах по
  дальности; `gameStore.throwGrenadeAt` показывает `reason` в тосте. Не возвращайте литерал 8.
- **Подтверждение смены бойца** — в сторе: `requestSelect`, `requestNext`, `confirmSwitch`,
  `cancelSwitch`, поле `pendingSwitch`; порог `SWITCH_CONFIRM_TU = 20`. HUD (`BattleHud`) не вызывает
  `selectUnit` напрямую: только `requestSelect`/`requestNext`, полоска `hud-switch-confirm`
  (`hud-switch-yes` / `hud-confirm-cancel`, автоотмена 6 с, `Esc`). `Tab` тоже спрашивает.
  e2e после `hud-next` обязан подтвердить переключение. Полоски `hud-switch-confirm`/`hud-confirm`
  позиционируются по `footerHeight` (ResizeObserver на `<footer>`): фиксированные 120 px в портрете
  накрывали статы бойца.
- **Темп**: `RESEARCH_MINUTES_PER_POINT = PRODUCTION_MINUTES_PER_POINT = 12` (было 60),
  `PRODUCTION_TARGET = 60`. Прогнозы — `researchEta` / `productionEta`, в окнах
  `research-eta` и `workshop-eta`.
- **Награда специалистами** — `missionPersonnel(geo, report)` (2 + контракт страны + без потерь),
  делится 50/50 детерминированно. `finishBattle` кладёт результат в `report.personnel`,
  `applyBattleReport` прибавляет людей в `geo.scientists/engineers` и пишет строку в журнал.
- **Масштаб миссий** начинается с двух пришельцев (`missionEnemies`), растёт +1 за две операции,
  Мутон — после семи. Юнит-тесты `mods.test.ts` проверяют рост, а не точные числа.

## 2.3.0 — рюкзак-«манекен», зажигательная граната, подтверждение хода

- **Рюкзак живёт в `src/ui/LoadoutPanel.tsx`**, иконки — в `src/ui/weaponIcons.tsx`
  (`WeaponIcon`, `ItemIcon`, `SoldierSilhouette`). `panels.tsx` больше не экспортирует `LoadoutPanel`.
  Оружие выбирается карточкой-кнопкой `loadout-weapon-<id>` (клик по картинке), не `select`.
  Старый e2e `loadout-weapon-select` заменён на клик по карточке.
- **Зажигательная граната** — предмет `grenade_inc` в `items.json`, счётчик `incendiaries` у `BattleUnit`.
  `throwGrenade(battle, unitId, x, y, kind)` принимает `'frag' | 'incendiary'`; зажигательная ставит
  огонь радиуса 2 на 4 хода и жжёт стоящих на нём. `GrenadeResult.kind` возвращает тип.
  Счётчик синхронизируется в `syncBattleEquipment()` — без этого HUD показывал 0.
- **Подтверждение необратимых действий** — локальный `confirm` в `BattleHud` (`'end' | 'retreat'`),
  полоска `hud-confirm` с кнопками `hud-end-turn-confirm` / `hud-retreat-confirm` / `hud-confirm-cancel`.
  Автоотмена через 5 с, `Esc` — отмена, `Enter` — подтверждение. e2e обязан сначала нажать
  `hud-end-turn`, затем `hud-end-turn-confirm`: одного клика больше не хватает.
- **HUD на 12 кнопок**: класс `.hud-actions` в `src/styles/index.css` — 4 колонки в портрете,
  6 на узком альбомном экране (640–899 px), 12 в один ряд от 900 px. Это обычный CSS, а не
  Tailwind-утилиты: `sm:` и `min-[860px]:` конфликтовали по порядку в бандле, и сетка не переключалась.
  Кнопку «рюкзак» убрали — блок оружия сам открывает рюкзак (значок 🎒), иначе 13 кнопок не влезали.
- `availableItems()` возвращает и трофеи (`corpse_*`, сплавы) — рюкзак фильтрует их регуляркой
  `salvage`, иначе в «Снаряжении» появлялся «Труп «Мутона»».

### 2.5.1 — пленный на экране результатов
- `BattleReport.captured` заполняется в `applyBattleReport`; `ResultScreen` печатает имена пленных через
  `registry.alien()` и подсказывает про допрос в «Лаборатории».
- Подпись «Подкрепление штаба» заменена на «Штаб прислал»: на 915×412 она обрезалась.
- versionCode 15 / versionName 2.5.1.
- e2e-скриншоты снимаем после 700 мс: панели появляются с `ufo-rise` (0.25 с), иначе кадр ловит `opacity: 0`.

### 2.6.0 — стан-луч и живые пленные
- **Стан-луч живёт в `src/logic/battle.ts`**: `STUN_RANGE = 5`, `STUN_TU = 30`, `STUN_TURNS = 5`,
  `stunChance()`, `canStun()`, `stunTarget()`. Поле `BattleUnit.stunTurns` — сколько ходов пришелец
  пропускает. Тик оглушения — в `finishAlienTurn()` (после хода пришельцев), поэтому ровно 5 ходов.
- **Победа** в `checkOutcome()` теперь считается по `activeAliens()` (живые и не оглушённые):
  оглушённый пришелец не угроза, но и не труп — он остаётся в `aliveAliens()` для трофеев/пленных.
  `alienTurnStep()` и `beginAlienTurn()` тоже работают только по `activeAliens()`.
- **Пленные**: `finishBattle()` пишет `BattleReport.capturedAliens` (виды живых оглушённых при победе),
  `missionCaptives()` при непустом списке отдаёт всех сразу с учётом `CONTAINMENT_CAPACITY`, иначе —
  прежний случайный пленный. Тесты: `tests/unit/stun.test.ts`.
- **UI**: режим `'stun'` в `BattleHud` (кнопка `hud-stun`, клик по пришельцу), подсказка шанса,
  мигающая молния над оглушённым (`createStunMarkerTexture`), бирюзовая мигающая метка на мини-карте,
  звук `'stun'` в `sfx.ts`, дуга `Fx.stun()` в `fx.ts`, событие `{ type: 'stun' }`.
- versionCode 16 / versionName 2.6.0.
- e2e `стан-луч: пришельца берут живым…`: стан-луч не гарантирован, поэтому тест делает до 6 попыток
  (TU бойцу возвращается через `setState`), затем проверяет неизменную позицию оглушённого за ход
  пришельцев и захват после победы. Скриншот — `docs/screenshots/44-stun-capture.png`.
- **Зеркало APK на Pages** берёт файлы из `dist/android` (те же байты, что в релизе): подпись
  недетерминирована (v2-подпись добавляет случайный nonce), поэтому пересобранный APK даёт другой
  SHA-256. `vite build` чистит `dist/`, так что копию для `dist/download` делаем до сборки.

### 2.7.0 — отсек на шестерых и резонатор стан-луча
- **Вместимость отсека** — `squadCapacity()` в `src/logic/geoscape.ts` складывает места от
  `squad_bay` (+1) и `squad_bay_2` (+1): 4 → 5 → 6. Обе темы живут в `src/data/research.json`,
  поэтому попадают в дерево, в моды и в старые сохранения без миграций.
- **Высадка шестого бойца** — `overflowSpawn()` в `createBattle()`: если штатных точек в `map.spawn`
  меньше, чем бойцов, свободная клетка ищется кольцами вокруг последней. Без этого два юнита
  вставали на одну клетку и ломали выбор/поиск пути.
- **Апгрейд стана** — `stunUpgrade()` (`geoscape.ts`) отдаёт `{ range: 7, chance: 10, turns: 6 }`
  для `stun_amplifier`. Значения уходят в `BattleOptions.stun` и живут в `BattleState.stunRange /
  stunChanceBonus / stunTurns`; `stunChance()`, `canStun()`, `stunTarget()` читают их, а HUD берёт
  дальность и ходы из состояния, а не из константы.
- `unlockName()` в `src/ui/panels.tsx` знает новые id — в дереве печатается «шестое место в отряде»
  и «стан-луч: 7 клеток, +10 %, 6 ходов».
- Тесты: `roster.test.ts` (6 мест, 6 разных клеток высадки), `stun.test.ts` (дальность, +10 % шанса,
  6 ходов), e2e «исследования расширяют отсек…».
- versionCode 17 / versionName 2.7.0.
- **Проверка живой сборки**: headless-скриншоты тактической карты чёрные без
  `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` — те же флаги, что в
  `playwright.config.ts`. Мини-карта и HUD рисуются и без WebGL, поэтому «пустая» карта сразу
  означает отсутствие swiftshader, а не баг рендера.
