/** Тактический бой: 3D-сцена, HUD, действия, панели. */
import { useEffect, useRef, useState } from 'react';
import { BattleView } from '../game/battleView';
import { initialQuality } from '../game/quality';
import { pathFor, reachableFor, shotChance, stunChance } from '../logic/battle';
import { registry } from '../logic/registry';
import type { BattleEvent, BattleUnit } from '../logic/types';
import { useGame } from '../store/gameStore';
import { Bar, Btn, MusicToggle, Panel, SfxToggle, Tag, Toasts } from './common';
import { DossierPanel, HelpPanel } from './panels';
import { LoadoutPanel } from './LoadoutPanel';
import { BattleHudFooter } from './BattleHudFooter';
import { Minimap, playEventSounds, type BattleMode } from './BattleHudParts';

type Mode = BattleMode;
type PanelKind = 'dossier' | 'journal' | 'help' | 'squad' | null;

export function BattleHud() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<BattleView | null>(null);
  const modeRef = useRef<Mode>('move');
  const battle = useGame((s) => s.battle);
  const requestSelect = useGame((s) => s.requestSelect);
  const requestNext = useGame((s) => s.requestNext);
  const confirmSwitch = useGame((s) => s.confirmSwitch);
  const cancelSwitch = useGame((s) => s.cancelSwitch);
  const pendingSwitch = useGame((s) => s.pendingSwitch);
  // Полоски подтверждения висят над нижним HUD: высоту меряем, иначе в портрете они накрывают статы.
  const footerRef = useRef<HTMLElement | null>(null);
  const [footerHeight, setFooterHeight] = useState(120);
  const endTurn = useGame((s) => s.endTurn);
  const reloadWeapon = useGame((s) => s.reloadWeapon);
  const useMedkit = useGame((s) => s.useMedkit);
  const toggleStance = useGame((s) => s.toggleStance);
  const toggleOverwatch = useGame((s) => s.toggleOverwatch);
  const reviveNearest = useGame((s) => s.reviveNearest);
  const retreat = useGame((s) => s.retreat);
  const loadoutSoldierId = useGame((s) => s.loadoutSoldierId);
  const openLoadout = useGame((s) => s.openLoadout);

  const [mode, setMode] = useState<Mode>('move');
  const [panel, setPanel] = useState<PanelKind>(null);
  const [compact, setCompact] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [hoverCost, setHoverCost] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ text: string; hint: string; tone: 'player' | 'alien' } | null>(null);
  /** Подтверждение необратимых действий: случайный тап по «конец хода» больше не сжигает ход. */
  const [confirm, setConfirm] = useState<null | 'end' | 'retreat'>(null);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    if (!confirm) return;
    const timer = window.setTimeout(() => setConfirm(null), 5000);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirm(null);
      if (event.key === 'Enter') {
        event.preventDefault();
        setConfirm(null);
        if (confirm === 'end') void useGame.getState().endTurn();
        else useGame.getState().retreat();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [confirm]);

  const downedSeen = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!battle) return;
    for (const unit of battle.units) {
      if (unit.downed && !downedSeen.current.has(unit.id)) {
        downedSeen.current.add(unit.id);
        useGame.getState().pushToast(`${unit.name} ранен! ${unit.bleedOut ?? 0} ходов на реанимацию аптечкой.`, 'warn');
      } else if (!unit.downed) {
        downedSeen.current.delete(unit.id);
      }
    }
  }, [battle]);

  useEffect(() => {
    const footer = footerRef.current;
    if (!footer) return;
    const observer = new ResizeObserver(() => setFooterHeight(footer.offsetHeight));
    observer.observe(footer);
    setFooterHeight(footer.offsetHeight);
    return () => observer.disconnect();
  }, [battle]);

  useEffect(() => {
    if (!pendingSwitch) return;
    const timer = setTimeout(() => cancelSwitch(), 6000);
    return () => clearTimeout(timer);
  }, [pendingSwitch, cancelSwitch]);

  const turnKey = battle ? `${battle.turn}:${battle.phase}` : 'none';
  const bannerTurn = useRef('none');

  useEffect(() => {
    // Баннер — только на смену хода: выбор бойца не должен мигать заголовком.
    if (!battle || bannerTurn.current === turnKey) return;
    bannerTurn.current = turnKey;
    const alien = battle.phase === 'alien';
    setBanner({
      text: alien ? 'ХОД ПРИШЕЛЬЦЕВ' : `ХОД ${battle.turn}`,
      hint: alien ? 'противник действует — подождите' : 'ваш ход: выберите бойца и действуйте',
      tone: alien ? 'alien' : 'player'
    });
    const timer = setTimeout(() => setBanner(null), alien ? 1800 : 1600);
    return () => clearTimeout(timer);
  }, [turnKey, battle]);

  // Горячие клавиши: Tab — следующий боец, Enter — конец хода.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const state = useGame.getState();
      if (!state.battle || state.screen !== 'battle') return;
      if (event.key === 'Tab') {
        event.preventDefault();
        state.requestNext();
      } else if (event.key === 'Escape') {
        state.cancelSwitch();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        void state.endTurn();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    const view = new BattleView(
      containerRef.current,
      {
        onTileClick: (x, y) => {
          const state = useGame.getState();
          const current = state.battle;
          if (!current || current.phase !== 'player') return;
          const occupant = current.units.find((u) => u.alive && u.faction === 'alien' && u.x === x && u.y === y);
          const visible = current.visible[y * current.map.w + x];
          const currentMode = modeRef.current;
          if (currentMode === 'grenade' || currentMode === 'grenade-inc') {
            state.throwGrenadeAt(x, y, currentMode === 'grenade-inc' ? 'incendiary' : 'frag');
            setMode('move');
            return;
          }
          if (currentMode === 'rocket') {
            state.fireRocketAt(x, y);
            setMode('move');
            return;
          }
          if (currentMode === 'stun' && occupant && visible) {
            state.stunAt(occupant.id);
            setMode('move');
            return;
          }
          if (currentMode.startsWith('shoot') && occupant && visible) {
            state.shootAt(occupant.id, currentMode === 'shoot-aimed' ? 'aimed' : 'snap');
            setMode('move');
            return;
          }
          state.moveTo(x, y);
        },
        onUnitClick: (id) => {
          const state = useGame.getState();
          const current = state.battle;
          if (!current || current.phase !== 'player') return;
          const unit = current.units.find((u) => u.id === id);
          if (!unit) return;
          if (unit.faction === 'alien') {
            // Стрельба — только в режиме огня: раньше клик по пришельцу в режиме движения стрелял сам.
            if (modeRef.current === 'stun') {
              state.stunAt(id);
              setMode('move');
              return;
            }
            if (modeRef.current.startsWith('shoot')) {
              state.shootAt(id, modeRef.current === 'shoot-snap' ? 'snap' : 'aimed');
              setMode('move');
            } else {
              state.pushToast('Пришелец: выберите «Огонь» или «Прицел», чтобы стрелять.', 'info');
            }
            return;
          }
          if (unit.downed) {
            state.reviveAt(id);
            return;
          }
          state.requestSelect(id);
          setMode('move');
        },
        onHover: (tile) => setHover(tile)
      },
      // Качество выбирается по устройству: телефон не тянет 2048-е тени и SMAA.
      initialQuality({
        dpr: window.devicePixelRatio || 1,
        cores: navigator.hardwareConcurrency || 4,
        mobile: /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
      })
    );
    viewRef.current = view;
    (window as unknown as { __BATTLE_VIEW__: BattleView }).__BATTLE_VIEW__ = view;
    return () => {
      view.dispose();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !battle) return;
    view.setBattle(battle);
    if (battle.events.length) {
      view.playEvents(battle.events as BattleEvent[]);
      playEventSounds(battle.events as BattleEvent[]);
    }
    const unit = battle.units.find((u) => u.id === battle.selectedId);
    if (unit && unit.alive) {
      const reach = reachableFor(battle, unit.id);
      const tiles = [...reach.entries()].map(([index, node]) => ({
        x: index % battle.map.w,
        y: Math.floor(index / battle.map.w),
        cost: node.cost
      }));
      view.setReachable(tiles.filter((tile) => !(tile.x === unit.x && tile.y === unit.y)));
    } else {
      view.setReachable(null);
    }
  }, [battle]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (!battle || !hover) {
      view.setPath(null);
      view.setHover(null);
      setHoverCost(null);
      return;
    }
    view.setHover(hover);
    if (mode === 'move' && battle.selectedId) {
      const path = pathFor(battle, battle.selectedId, hover);
      view.setPath(path.length > 1 ? path : null);
      setHoverCost(path.length > 1 ? path[path.length - 1].cost : null);
    } else {
      view.setPath(null);
      setHoverCost(null);
    }
  }, [hover, mode, battle]);

  if (!battle) return null;

  const selected: BattleUnit | undefined = battle.units.find((u) => u.id === battle.selectedId && u.alive);
  const squad = battle.units.filter((u) => u.faction === 'xcom');
  const aliensLeft = battle.units.filter((u) => u.faction === 'alien' && u.alive).length;
  const weapon = selected ? registry.weapon(selected.weaponId) : null;
  const targetUnit = hover ? battle.units.find((u) => u.alive && u.faction === 'alien' && u.x === hover.x && u.y === hover.y) : undefined;
  const downed = battle.units.filter((u) => u.faction === 'xcom' && u.downed);
  const reviveTarget = selected
    ? downed.find((u) => Math.max(Math.abs(u.x - selected.x), Math.abs(u.y - selected.y)) <= 1)
    : undefined;
  const rockets = selected?.rockets ?? 0;
  const currentUnit = battle.units.find((u) => u.id === battle.selectedId);
  const switchTarget = pendingSwitch ? battle.units.find((u) => u.id === pendingSwitch) : undefined;

  const activate = (next: Mode) => setMode((current) => (current === next ? 'move' : next));

  return (
    <div className="relative h-full w-full overflow-hidden bg-ufo-deep">
      <div ref={containerRef} className="absolute inset-0" data-testid="battle-stage" />

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-ufo-deep/70 via-transparent to-ufo-deep/80" />

      <Minimap battle={battle} onJump={(x, y) => viewRef.current?.centerOn(x, y)} />
      <Toasts />

      {/* Обёртка не перехватывает тапы: карта под ней должна получать pointer-события. */}
      <div className="pointer-events-none relative flex h-full flex-col">
        <header className="pointer-events-auto flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-ufo-line/70 bg-ufo-deep/80 px-2 py-1 backdrop-blur-sm sm:px-3">
          <span
            className="max-w-[52vw] truncate text-[11px] font-semibold tracking-wide text-ufo-text sm:max-w-none"
            data-testid="battle-mission"
            title={battle.missionName}
          >
            {battle.missionName}
          </span>
          <Tag className="whitespace-nowrap">ход {battle.turn}</Tag>
          <Tag tone="danger" className="whitespace-nowrap">пришельцев: {aliensLeft}</Tag>
          <span
            className={`relative overflow-hidden border px-2 py-[3px] text-[10px] font-semibold uppercase tracking-[0.14em] ${
              battle.phase === 'player'
                ? 'border-ufo-accent/60 bg-ufo-accent/10 text-ufo-accent'
                : 'ufo-pulse border-ufo-danger/70 bg-ufo-danger/15 text-ufo-danger'
            }`}
            data-testid="battle-phase"
          >
            {battle.phase === 'player' ? 'ваш ход' : 'ход пришельцев'}
          </span>
          <span
            className={`border px-2 py-[3px] text-[10px] font-semibold uppercase tracking-[0.14em] ${
              battle.contact
                ? 'border-ufo-danger/60 bg-ufo-danger/10 text-ufo-danger'
                : 'border-ufo-line/70 bg-black/30 text-ufo-dim'
            }`}
            data-testid="battle-contact"
            title={battle.contact ? 'Пришельцы замечены — обычные пошаговые ходы' : 'Пришельцы не замечены — свободный поиск, ход пришельцев не идёт'}
          >
            {battle.contact ? 'бой' : 'поиск'}
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <span className="hidden sm:flex sm:gap-1">
              <MusicToggle />
              <SfxToggle />
            </span>
            <Btn className="!min-h-[28px] !px-2 !text-[10px]" onClick={() => setPanel('dossier')} testId="battle-dossier">
              досье
            </Btn>
            <div className="hidden sm:block">
              <Btn className="!min-h-[28px] !px-2 !text-[10px]" onClick={() => setPanel('journal')} testId="battle-journal">
                журнал
              </Btn>
            </div>
            <Btn className="!min-h-[28px] !px-2 !text-[10px]" variant="danger" onClick={() => setConfirm('retreat')} testId="battle-retreat">
              отход
            </Btn>
          </div>
        </header>

        <div className="relative min-h-0 flex-1">
          {hover && (
            <div className="pointer-events-none absolute left-2 top-2 z-10 border border-ufo-line/70 bg-ufo-deep/85 px-2 py-1 font-mono text-[10px] text-ufo-text/90">
              клетка {hover.x}:{hover.y}
              {hoverCost !== null && <span className="text-ufo-accent"> · путь {Math.round(hoverCost)} TU</span>}
              {targetUnit && selected && mode === 'stun' && (
                <span className="text-ufo-accent">
                  {' '}
                  · стан: {stunChance(battle, selected.id, targetUnit.id)}% ·{' '}
                  {targetUnit.stunTurns ? `оглушён ${targetUnit.stunTurns}` : 'живой'}
                </span>
              )}
              {targetUnit && selected && mode !== 'stun' && (
                <span className="text-ufo-danger">
                  {' '}
                  · {targetUnit.name}: шанс {shotChance(battle, selected.id, targetUnit.id, mode === 'shoot-snap' ? 'snap' : 'aimed')}%
                  {targetUnit.stunTurns ? ` · оглушён ${targetUnit.stunTurns}` : ''}
                </span>
              )}
            </div>
          )}
          {banner && (
            <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20 flex justify-center">
              <div
                key={`${banner.text}-${battle.turn}`}
                className={`ufo-turn-banner flex flex-col items-center gap-1 border-y px-8 py-2 backdrop-blur-sm ${
                  banner.tone === 'alien'
                    ? 'border-ufo-danger/60 bg-ufo-danger/10'
                    : 'border-ufo-accent/50 bg-ufo-accent/10'
                }`}
                data-testid="turn-banner"
              >
                <span
                  className={`text-[26px] font-bold uppercase leading-none tracking-[0.18em] ${
                    banner.tone === 'alien' ? 'text-ufo-danger' : 'text-ufo-accent'
                  }`}
                >
                  {banner.text}
                </span>
                <span className="text-[10px] uppercase tracking-[0.2em] text-ufo-dim">{banner.hint}</span>
              </div>
            </div>
          )}
        </div>

        {/* HUD: две плотные строки — карта должна занимать максимум экрана */}
        <BattleHudFooter
          battle={battle}
          selected={selected}
          squad={squad}
          weapon={weapon}
          rockets={rockets}
          reviveTarget={reviveTarget}
          compact={compact}
          setCompact={setCompact}
          setConfirm={setConfirm}
          footerRef={footerRef}
          requestNext={requestNext}
          requestSelect={requestSelect}
          openLoadout={openLoadout}
          reloadWeapon={reloadWeapon}
          toggleStance={toggleStance}
          toggleOverwatch={toggleOverwatch}
          useMedkit={useMedkit}
          reviveNearest={reviveNearest}
          centerOn={(x, y) => viewRef.current?.centerOn(x, y)}
          mode={mode}
          activate={activate}
        />
      </div>

      {pendingSwitch && switchTarget && currentUnit && (
        <div
          className="pointer-events-none absolute inset-x-0 z-40 flex justify-center px-2"
          style={{ bottom: `calc(env(safe-area-inset-bottom) + ${footerHeight + 8}px)` }}
          data-testid="hud-switch-confirm"
        >
          <div className="pointer-events-auto flex max-w-[420px] flex-wrap items-center justify-center gap-2 border border-ufo-accent/70 bg-ufo-deep/95 px-3 py-2 shadow-lg backdrop-blur-sm">
            <span className="text-[11px] leading-snug text-ufo-text">
              У {currentUnit.name.split(' ')[0]} осталось {currentUnit.tu} TU. Передать ход {switchTarget.name.split(' ')[0]}?
            </span>
            <span className="flex gap-1">
              <Btn className="!min-h-[30px] !px-2 !text-[10px]" variant="accent" onClick={confirmSwitch} testId="hud-switch-yes">
                да
              </Btn>
              <Btn className="!min-h-[30px] !px-2 !text-[10px]" onClick={cancelSwitch} testId="hud-confirm-cancel">
                остаться
              </Btn>
            </span>
          </div>
        </div>
      )}

      {confirm && (
        <div
          className="pointer-events-none absolute inset-x-0 z-40 flex justify-center px-2"
          style={{ bottom: `calc(env(safe-area-inset-bottom) + ${footerHeight + 8}px)` }}
          data-testid="hud-confirm"
        >
          <div className="pointer-events-auto flex max-w-[420px] flex-wrap items-center justify-center gap-2 border border-ufo-warm/70 bg-ufo-deep/95 px-3 py-2 shadow-lg backdrop-blur-sm">
            <span className="text-[11px] leading-snug text-ufo-text">
              {confirm === 'end'
                ? 'Завершить ход? Непотраченные TU сгорят, пришельцы ответят.'
                : 'Отойти с поля боя? Раненые останутся на месте.'}
            </span>
            <span className="flex gap-1">
              <Btn
                className="!min-h-[30px] !px-2 !text-[10px]"
                variant={confirm === 'end' ? 'warm' : 'danger'}
                onClick={() => {
                  const action = confirm;
                  setConfirm(null);
                  if (action === 'end') void endTurn();
                  else retreat();
                }}
                testId={confirm === 'end' ? 'hud-end-turn-confirm' : 'hud-retreat-confirm'}
              >
                {confirm === 'end' ? 'да, завершить' : 'да, отойти'}
              </Btn>
              <Btn className="!min-h-[30px] !px-2 !text-[10px]" onClick={() => setConfirm(null)} testId="hud-confirm-cancel">
                отмена
              </Btn>
            </span>
          </div>
        </div>
      )}

      {panel && (
        <div className="absolute inset-0 z-30 flex items-start justify-center bg-black/55 p-2 pt-8 md:p-6 md:pt-10">
          <div className="h-[calc(100%-16px)] w-full max-w-[640px]">
            {panel === 'dossier' && <DossierPanel onClose={() => setPanel(null)} />}
            {panel === 'journal' && (
              <Panel title="Журнал боя" subtitle={battle.missionName} onClose={() => setPanel(null)} testId="panel-battle-log" className="h-full">
                <div className="space-y-1">
                  {battle.log.slice(0, 40).map((entry, i) => (
                    <p key={`${i}-${entry.slice(0, 10)}`} className="border-b border-ufo-line/30 pb-1 text-[11px] leading-snug text-ufo-text/85">
                      {entry}
                    </p>
                  ))}
                </div>
              </Panel>
            )}
            {panel === 'help' && <HelpPanel onClose={() => setPanel(null)} />}
            {panel === 'squad' && (
              <Panel title="Отряд" subtitle="выбор бойца" onClose={() => setPanel(null)} testId="panel-squad" className="h-full">
                <div className="space-y-1">
                  {squad.map((unit) => (
                    <button
                      key={unit.id}
                      type="button"
                      onClick={() => {
                        requestSelect(unit.id);
                        setPanel(null);
                      }}
                      className="flex w-full items-center gap-2 border border-ufo-line/60 bg-black/25 px-2 py-1.5 text-left"
                    >
                      <span className="w-24 truncate text-[11px] text-ufo-text">{unit.name}</span>
                      <div className="flex-1">
                        <Bar label="HP" value={unit.hp} max={unit.maxHp} compact />
                      </div>
                      <span className="font-mono text-[10px] text-ufo-dim">{unit.tu} TU</span>
                    </button>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}

      {loadoutSoldierId && (
        <div className="absolute inset-0 z-40 flex items-start justify-center bg-black/70 p-2 pt-8 md:p-6">
          <div className="h-[calc(100%-16px)] w-full max-w-[720px]">
            <LoadoutPanel soldierId={loadoutSoldierId} onClose={() => openLoadout(null)} />
          </div>
        </div>
      )}
    </div>
  );
}
