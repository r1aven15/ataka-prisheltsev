/** Главное меню: 3D-глобус на фоне, название, запуск игры. */
import { useEffect, useRef, useState } from 'react';
import { GlobeView } from '../game/globeView';
import { hasSave } from '../logic/save';
import { useGame } from '../store/gameStore';
import { APP_VERSION } from '../logic/updater';
import { Btn, MusicToggle } from './common';
import { HelpPanel } from './panels';

export function MainMenu() {
  const containerRef = useRef<HTMLDivElement>(null);
  const newGame = useGame((s) => s.newGame);
  const continueGame = useGame((s) => s.continueGame);
  const pushToast = useGame((s) => s.pushToast);
  const [help, setHelp] = useState(false);
  const [quality, setQuality] = useState<'high' | 'medium' | 'low'>('high');
  const [saved] = useState(() => hasSave());

  useEffect(() => {
    if (!containerRef.current) return;
    const view = new GlobeView(containerRef.current, {}, quality, false);
    return () => view.dispose();
  }, [quality]);

  const onContinue = () => {
    if (!continueGame()) pushToast('Сохранение не найдено.', 'warn');
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-ufo-deep">
      <div ref={containerRef} className="absolute inset-y-0 right-0 w-[72%]" data-testid="menu-globe" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ufo-deep via-ufo-deep/70 to-transparent" />

      <div className="relative flex h-full flex-col justify-between p-3 sm:p-5">
        <div className="pointer-events-none">
          <div className="ufo-label flex items-center gap-2">
            <span className="h-1.5 w-1.5 bg-ufo-accent ufo-pulse" />
            база «Север» · сеть слежения активна
          </div>
          <h1 className="mt-1.5 text-[30px] font-black leading-[0.95] tracking-[0.12em] text-ufo-text ufo-glow min-[900px]:text-[38px]">
            АТАКА
            <br />
            <span className="text-ufo-accent">ПРИШЕЛЬЦЕВ</span>
          </h1>
          <p className="mt-1.5 max-w-[400px] text-[10.5px] leading-snug tracking-wide text-ufo-dim">
            Тактическая стратегия вторжения. Планета под ударом: перехватывайте НЛО, исследуйте технологии
            пришельцев и ведите отряд в пошаговые бои на изометрии.
          </p>
        </div>

        <div className="flex flex-col gap-1.5 max-w-[280px]">
          <Btn variant="accent" onClick={() => newGame('норма')} testId="menu-new-game" className="!h-11 !justify-start !px-4 !text-[12px]">
            ▸ Новая игра
          </Btn>
          <Btn onClick={onContinue} disabled={!saved} testId="menu-continue" className="!h-9 !justify-start !px-4 !text-[10px]">
            ⟳ Продолжить
          </Btn>
          <Btn onClick={() => setHelp(true)} testId="menu-help" className="!h-9 !justify-start !px-4 !text-[10px]">
            ? Управление
          </Btn>
          <div className="mt-1 flex items-center gap-2">
            <MusicToggle />
            <span className="ufo-label">графика</span>
            {(['high', 'medium', 'low'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setQuality(level)}
                className={`border px-2 py-1 font-mono text-[10px] uppercase ${
                  quality === level ? 'border-ufo-accent text-ufo-accent' : 'border-ufo-line text-ufo-dim'
                }`}
              >
                {level === 'high' ? 'высокая' : level === 'medium' ? 'средняя' : 'низкая'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-end justify-between">
          <span className="ufo-label">v{APP_VERSION} · three.js + react · офлайн-режим</span>
          <span className="ufo-label hidden md:block">© земной совет обороны, 1999</span>
        </div>
      </div>

      {help && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-full w-full max-w-[520px]">
            <HelpPanel onClose={() => setHelp(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
