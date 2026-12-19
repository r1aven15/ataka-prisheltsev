/** Тактический бой: 3D-сцена, HUD, действия, панели. */
import { useEffect, useRef, useState } from 'react';
import { BattleView } from '../game/battleView';
import { pathFor, reachableFor, shotChance } from '../logic/battle';
import { registry } from '../logic/registry';
import type { BattleEvent, BattleUnit } from '../logic/types';
import { useGame } from '../store/gameStore';
import { Bar, Btn, Panel, Stat, Tag, Toasts } from './common';
import { DossierPanel, HelpPanel, LoadoutPanel } from './panels';

type Mode = 'move' | 'shoot-aimed' | 'shoot-snap' | 'grenade';
type PanelKind = 'dossier' | 'journal' | 'help' | 'squad' | null;

const WEAPON_GLYPH: Record<string, string> = {
  pistol: '🔫',
  rifle: '🔫',
  heavy: '🛠',
  laser: '⚡',
  plasma: '☄'
};

export function BattleHud() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<BattleView | null>(null);
  const modeRef = useRef<Mode>('move');
  const battle = useGame((s) => s.battle);
  const selectUnit = useGame((s) => s.selectUnit);
  const endTurn = useGame((s) => s.endTurn);
  const reloadWeapon = useGame((s) => s.reloadWeapon);
  const useMedkit = useGame((s) => s.useMedkit);
  const toggleStance = useGame((s) => s.toggleStance);
  const retreat = useGame((s) => s.retreat);
  const loadoutSoldierId = useGame((s) => s.loadoutSoldierId);
  const openLoadout = useGame((s) => s.openLoadout);

  const [mode, setMode] = useState<Mode>('move');
  const [panel, setPanel] = useState<PanelKind>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [hoverCost, setHoverCost] = useState<number | null>(null);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    if (!containerRef.current) return;
    const view = new BattleView(
      containerRef.current,
      {
        onTileClick: (x, y) => {
          const state = useGame.getState();
          const current = state.battle;
          if (!current) return;
          const occupant = current.units.find((u) => u.alive && u.faction === 'alien' && u.x === x && u.y === y);
          const visible = current.visible[y * current.map.w + x];
          const currentMode = modeRef.current;
          if (currentMode === 'grenade') {
            state.throwGrenadeAt(x, y);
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
          if (!current) return;
          const unit = current.units.find((u) => u.id === id);
          if (!unit) return;
          if (unit.faction === 'alien') {
            state.shootAt(id, modeRef.current === 'shoot-snap' ? 'snap' : 'aimed');
            setMode('move');
            return;
          }
          state.selectUnit(id);
          setMode('move');
        },
        onHover: (tile) => setHover(tile)
      },
      'high'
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
    if (battle.events.length) view.playEvents(battle.events as BattleEvent[]);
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

  const activate = (next: Mode) => setMode((current) => (current === next ? 'move' : next));

  return (
    <div className="relative h-full w-full overflow-hidden bg-ufo-deep">
      <div ref={containerRef} className="absolute inset-0" data-testid="battle-stage" />

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-ufo-deep/70 via-transparent to-ufo-deep/80" />

      <div className="relative flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-ufo-line/70 bg-ufo-deep/80 px-3 py-1 backdrop-blur-sm">
          <span className="text-[11px] font-semibold tracking-wide text-ufo-text" data-testid="battle-mission">
            {battle.missionName}
          </span>
          <Tag>ход {battle.turn}</Tag>
          <Tag tone="danger">пришельцев: {aliensLeft}</Tag>
          <Tag tone={battle.phase === 'player' ? 'accent' : 'warn'}>{battle.phase === 'player' ? 'ваш ход' : 'ход пришельцев'}</Tag>
          <div className="ml-auto flex gap-1">
            <Btn className="!min-h-[28px] !px-2 !text-[10px]" onClick={() => setPanel('dossier')} testId="battle-dossier">
              досье
            </Btn>
            <Btn className="!min-h-[28px] !px-2 !text-[10px]" onClick={() => setPanel('journal')} testId="battle-journal">
              журнал
            </Btn>
            <Btn className="!min-h-[28px] !px-2 !text-[10px]" variant="danger" onClick={retreat} testId="battle-retreat">
              отход
            </Btn>
          </div>
        </header>

        <div className="relative min-h-0 flex-1">
          {hover && (
            <div className="pointer-events-none absolute left-2 top-2 z-10 border border-ufo-line/70 bg-ufo-deep/85 px-2 py-1 font-mono text-[10px] text-ufo-text/90">
              клетка {hover.x}:{hover.y}
              {hoverCost !== null && <span className="text-ufo-accent"> · путь {Math.round(hoverCost)} TU</span>}
              {targetUnit && selected && (
                <span className="text-ufo-danger">
                  {' '}
                  · {targetUnit.name}: шанс {shotChance(battle, selected.id, targetUnit.id, mode === 'shoot-snap' ? 'snap' : 'aimed')}%
                </span>
              )}
            </div>
          )}
          <Toasts />
        </div>

        {/* HUD */}
        <footer className="border-t border-ufo-line/80 bg-ufo-deep/90 backdrop-blur">
          <div className="flex items-stretch gap-1.5 px-1.5 py-1.5">
            {/* Оружие */}
            <div className="ufo-panel-flat flex w-[104px] shrink-0 flex-col justify-between px-2 py-1.5" data-testid="hud-weapon">
              <div>
                <div className="ufo-label">оружие</div>
                <div className="truncate text-[11px] text-ufo-text">{weapon?.short ?? '—'}</div>
              </div>
              <div className="my-0.5 text-center text-[22px] leading-none">{weapon ? WEAPON_GLYPH[weapon.id] ?? '🔫' : '—'}</div>
              <div className="text-center font-mono text-[16px] leading-none text-ufo-accent" data-testid="hud-ammo">
                {selected ? selected.ammo : 0}
                <span className="text-[11px] text-ufo-dim">/{weapon?.ammo ?? 0}</span>
              </div>
              <div className="text-center font-mono text-[9px] text-ufo-dim">запас: {selected?.ammoReserve ?? 0}</div>
              <Btn className="mt-1 w-full !min-h-[26px] !text-[9px]" onClick={reloadWeapon} testId="hud-reload">
                перезарядка
              </Btn>
            </div>

            {/* Действия */}
            <div className="grid w-[236px] shrink-0 grid-cols-3 gap-1">
              <Btn
                className="!min-h-[40px] !px-1 !text-[9px]"
                active={mode === 'move'}
                onClick={() => activate('move')}
                testId="hud-move"
              >
                идти
              </Btn>
              <Btn className="!min-h-[40px] !px-1 !text-[9px]" active={selected?.stance === 'crouch'} onClick={toggleStance} testId="hud-crouch">
                присесть
              </Btn>
              <Btn
                className="!min-h-[40px] !px-1 !text-[9px]"
                active={mode === 'shoot-aimed'}
                onClick={() => activate('shoot-aimed')}
                testId="hud-aim"
              >
                прицел
              </Btn>
              <Btn
                className="!min-h-[40px] !px-1 !text-[9px]"
                active={mode === 'shoot-snap'}
                onClick={() => activate('shoot-snap')}
                testId="hud-shoot"
              >
                выстрел
              </Btn>
              <Btn
                className="!min-h-[40px] !px-1 !text-[9px]"
                active={mode === 'grenade'}
                disabled={!selected || selected.grenades <= 0}
                onClick={() => activate('grenade')}
                testId="hud-grenade"
              >
                граната
              </Btn>
              <Btn
                className="!min-h-[40px] !px-1 !text-[9px]"
                disabled={!selected || selected.medkits <= 0}
                onClick={useMedkit}
                testId="hud-medkit"
              >
                аптечка
              </Btn>
              <Btn className="!min-h-[40px] !px-1 !text-[9px]" onClick={() => setPanel('squad')} testId="hud-squad">
                отряд
              </Btn>
              <Btn
                className="!min-h-[40px] !px-1 !text-[9px]"
                disabled={!selected}
                onClick={() => selected && openLoadout(selected.id)}
                testId="hud-loadout"
              >
                рюкзак
              </Btn>
              <Btn className="!min-h-[40px] !px-1 !text-[9px]" variant="warm" onClick={endTurn} testId="hud-end-turn">
                конец хода
              </Btn>
            </div>

            {/* Карточка бойца */}
            <div className="ufo-panel-flat flex min-w-0 flex-1 flex-col justify-between px-2 py-1.5" data-testid="hud-unit">
              {selected ? (
                <>
                  <div className="flex items-baseline gap-2">
                    <span className="truncate text-[13px] text-ufo-text" data-testid="hud-unit-name">
                      {selected.name}
                    </span>
                    <span className="ufo-label">{selected.stance === 'crouch' ? 'присел' : 'стоя'}</span>
                    <span className="ml-auto font-mono text-[10px] text-ufo-dim">
                      {selected.tu}/{selected.maxTu} TU
                    </span>
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5">
                    <Bar label="HP" value={selected.hp} max={selected.maxHp} compact />
                    <Bar label="TU" value={selected.tu} max={selected.maxTu} color="blue" compact />
                    <Bar label="Энергия" value={selected.energy} max={selected.maxEnergy} color="warm" compact />
                    <Bar label="Мораль" value={selected.morale} max={100} color="violet" compact />
                  </div>
                  <div className="mt-1 grid grid-cols-4 gap-x-2">
                    <Stat label="Метк." value={selected.aim} />
                    <Stat label="Реакц." value={selected.reaction} />
                    <Stat label="Броня" value={selected.armor} />
                    <Stat label="Убито" value={selected.kills} />
                  </div>
                </>
              ) : (
                <p className="text-[11px] text-ufo-dim">Выберите бойца на карте или в списке отряда.</p>
              )}
            </div>

            {/* Отряд */}
            <div className="flex w-[124px] shrink-0 flex-col gap-0.5" data-testid="hud-squad-list">
              {squad.map((unit) => (
                <button
                  key={unit.id}
                  type="button"
                  onClick={() => selectUnit(unit.id)}
                  className={`flex items-center gap-1 border px-1 py-0.5 text-left ${
                    battle.selectedId === unit.id
                      ? 'border-ufo-accent bg-ufo-accent/10'
                      : unit.alive
                        ? 'border-ufo-line/70'
                        : 'border-ufo-danger/40 opacity-50'
                  }`}
                  data-testid={`squad-${unit.id}`}
                >
                  <span className="min-w-0 flex-1 truncate text-[10px] text-ufo-text">{unit.name}</span>
                  <span className={`font-mono text-[9px] ${unit.hp / unit.maxHp < 0.35 ? 'text-ufo-danger' : 'text-ufo-accent'}`}>
                    {Math.max(0, unit.hp)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </footer>
      </div>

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
                        selectUnit(unit.id);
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
