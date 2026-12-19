# AGENTS.md — память проекта «АТАКА ПРИШЕЛЬЦЕВ»

## Что это
Тактическая стратегия (вдохновлена X-COM) на русском: глобус + база + пошаговый изометрический бой.
Стек: TypeScript, React 19, Zustand, Three.js (WebGL2), Vite 6, Tailwind 4, Vitest, Playwright, Capacitor 7.

## Команды
- `npm run dev` — dev-сервер на `http://localhost:12000` (0.0.0.0).
- `npm run build` — `tsc --noEmit` + vite build в `dist/` (PWA, service worker).
- `npm test` — типы + 50 юнит-тестов (`tests/unit`).
- `npm run test:e2e` — Playwright, конфиг `playwright.config.ts`, preview на 4173, скриншоты в `docs/screenshots`.
- `npm run android:apk` — сборка APK; результат копируется в `dist/android/app-debug.apk`.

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
- Логика боя должна быть завершаемой: ИИ обязан идти по частичному пути (`reachable` + ближайшая к цели клетка),
  иначе бой зависает, если цель дальше запаса TU.
- Патруль ИИ — только соседние клетки, иначе пришельцы «телепортируются» сквозь стены.
- Кольцо корпуса НЛО делаем с пробоиной: замкнутые стены скрывают внутренности и блокируют линию обзора.
- Визуал проверяем скриншотами Playwright с `--use-angle=swiftshader`: WebGL в контейнере работает только так.
- Скриншоты e2e-тестов перезаписывают `docs/screenshots` — их стоит коммитить как доказательство прогона.
- `dist/` в .gitignore, но `dist/android/app-debug.apk` добавлен принудительно (`git add -f`), vite build
  очищает `dist` — APK копировать после сборки.

## CI
`.github/workflows/deploy.yml`: job `test` (типы, vitest, playwright), `pages` (GitHub Pages), `android`
(APK + релиз `latest`). `android-actions/setup-android@v3` в этом раннере падает на лицензиях — SDK уже
предустановлен, лицензии принимаем вручную через `sdkmanager --licenses`.
