import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { sfx } from './game/sfx';
import './styles/index.css';

import { useGame } from './store/gameStore';

const capacitor = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
const isNative = Boolean(capacitor?.isNativePlatform?.());

// В APK ресурсы уже лежат в assets, service worker только мешает обновлениям.
if (!isNative) registerSW({ immediate: true });

// Диагностика на телефоне: любая ошибка видна на экране, а не только в консоли.
const showFatal = (message: string) => {
  if (document.getElementById('ufo-fatal')) return;
  const box = document.createElement('div');
  box.id = 'ufo-fatal';
  box.style.cssText =
    'position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;padding:24px;background:#05070a;color:#ff6b6b;font:13px/1.4 monospace;text-align:center';
  box.innerHTML =
    '<div style="font-size:16px;letter-spacing:.2em">ОШИБКА ЗАПУСКА</div>' +
    `<div style="max-width:90%;color:#cfd8dc;word-break:break-word">${message}</div>` +
    '<button style="padding:10px 18px;border:1px solid #3ee6c4;background:#0c2027;color:#3ee6c4;font:12px monospace">ПЕРЕЗАПУСТИТЬ</button>';
  box.querySelector('button')?.addEventListener('click', () => window.location.reload());
  document.body.appendChild(box);
};

window.addEventListener('error', (event) => showFatal(event.message || 'неизвестная ошибка'));
window.addEventListener('unhandledrejection', (event) => showFatal(String((event.reason as Error)?.message ?? event.reason)));

// Хук для автотестов и отладки в браузере.
(window as unknown as { __GAME__: typeof useGame }).__GAME__ = useGame;

createRoot(document.getElementById('root')!).render(<App />);

// Моды подключаются после первого рендера: сеть не должна задерживать старт игры.
void useGame.getState().loadMods();

// Звук доступен только после жеста пользователя: готовим контекст заранее.
window.addEventListener('pointerdown', () => sfx.init(), { once: true });
