import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import './styles/index.css';

import { useGame } from './store/gameStore';

registerSW({ immediate: true });

// Хук для автотестов и отладки в браузере.
(window as unknown as { __GAME__: typeof useGame }).__GAME__ = useGame;

createRoot(document.getElementById('root')!).render(<App />);
