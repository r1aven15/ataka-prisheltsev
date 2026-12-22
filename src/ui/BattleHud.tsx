/** Тактический бой: 3D-сцена, HUD, действия, панели. */
import { useEffect, useRef, useState } from 'react';
import { ambience, ambienceProfile } from '../game/ambience';
import { BattleView } from '../game/battleView';
import { initialQuality } from '../game/quality';
import { sfx } from '../game/sfx';
import { GRENADE_RANGE, STUN_TU, pathFor, reachableFor, shotChance, stunChance } from '../logic/battle';
import { BIOMES, WEATHER_NAMES } from '../logic/biomes';
import { objectiveSummary } from '../logic/missions';
import { registry } from '../logic/registry';
import type { BattleEvent, BattleUnit } from '../logic/types';
import { useGame } from '../store/gameStore';
import { Bar, Btn, MusicToggle, Panel, SfxToggle, Tag, Toasts } from './common';
import { DossierPanel, HelpPanel } from './panels';
import { LoadoutPanel } from './LoadoutPanel';

type Mode = 'move' | 'shoot-aimed' | 'shoot-snap' | 'stun' | 'grenade' | 'grenade-inc' | 'rocket';
type PanelKind = 'dossier' | 'journal' | 'help' | 'squad' | null;

/** Мини-карта 100×100: туман, отряд, замеченные пришельцы, артефакты. Тап — перенос камеры. */
function Minimap({ battle, onJump }: { battle: NonNullable<ReturnType<typeof useGame.getState>['battle']>; onJump: (x: number, y: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { map, visible, explored } = battle;
    const size = canvas.width;
    const cell = size / Math.max(map.w, map.h);
    ctx.clearRect(0, 0, size, size);
    // Вся карта видна силуэтом, неразведанные клетки — тёмные.
    ctx.fillStyle = '#07100f';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#0e1e1c';
    ctx.fillRect(0, 0, map.w * cell, map.h * cell);

    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const i = y * map.w + x;
        if (!explored[i]) continue;
        const tile = map.tiles[i];
        ctx.fillStyle = visible[i]
          ? tile.ground === 'road'
            ? '#6b7f8a'
            : tile.ground === 'metal' || tile.ground === 'floor'
              ? '#3f6f74'
              : tile.ground === 'concrete'
                ? '#5a6368'
                : tile.ground === 'sand'
                  ? '#8a7a58'
                  : tile.ground === 'snow'
                    ? '#8fa6b4'
                    : '#2f5d46'
          : '#16262a';
        ctx.fillRect(x * cell, y * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }

    for (const pickup of battle.pickups) {
      if (pickup.taken) continue;
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(pickup.x * cell, pickup.y * cell, Math.max(1.5, cell * 1.4), Math.max(1.5, cell * 1.4));
    }

    for (const unit of battle.units) {
      const i = unit.y * map.w + unit.x;
      if (unit.faction === 'alien') {
        if (!unit.alive || !visible[i]) continue;
        // Оглушённый пришелец мигает бирюзовым: видно, кого берём живым.
        ctx.fillStyle = unit.stunTurns ? (Math.floor(performance.now() / 350) % 2 ? '#5cf0d2' : '#ff5d5d') : '#ff5d5d';
        ctx.fillRect(unit.x * cell - 0.5, unit.y * cell - 0.5, Math.max(2, cell * 2), Math.max(2, cell * 2));
        continue;
      }
      if (!unit.alive && !unit.downed) continue;
      const size = Math.max(2, cell * 2);
      const left = unit.x * cell - 0.5;
      const top = unit.y * cell - 0.5;
      // Раненый мигает крестом: на мини-карте видно, куда бежать с аптечкой.
      ctx.fillStyle = unit.downed ? (Math.floor(performance.now() / 400) % 2 ? '#ffffff' : '#5cf0d2') : '#5cf0d2';
      ctx.fillRect(left, top, size, size);
      if (unit.downed) {
        ctx.fillStyle = '#0b1416';
        ctx.fillRect(left + size * 0.45, top, size * 0.1, size);
        ctx.fillRect(left, top + size * 0.45, size, size * 0.1);
      }
    }
  }, [battle]);

  return (
    <canvas
      ref={ref}
      width={112}
      height={112}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const x = Math.floor(((event.clientX - rect.left) / rect.width) * battle.map.w);
        const y = Math.floor(((event.clientY - rect.top) / rect.height) * battle.map.h);
        onJump(x, y);
      }}
      className="absolute right-1.5 top-[74px] z-10 border border-ufo-line/70 bg-ufo-deep/70 sm:top-9 md:right-2 md:top-10"
      style={{ width: 88, height: 88, imageRendering: 'pixelated' }}
      data-testid="battle-minimap"
    />
  );
}

/** Звук по событиям боя: выстрелы, взрывы, лечение и подбор артефактов. */
function playEventSounds(events: BattleEvent[]) {
  for (const event of events) {
    if (event.type === 'shot') {
      sfx.play(event.faction === 'xcom' ? 'shot' : 'alien-shot');
      if (event.hit) sfx.play('hit');
    } else if (event.type === 'explosion') {
      sfx.play('explosion');
    } else if (event.type === 'death') {
      sfx.play('death');
    } else if (event.type === 'down') {
      sfx.play('down');
    } else if (event.type === 'revive') {
      sfx.play('revive');
    } else if (event.type === 'heal') {
      sfx.play('heal');
    } else if (event.type === 'pickup') {
      sfx.play('pickup');
    } else if (event.type === 'stun') {
      sfx.play('stun');
    }
  }
}

const WEAPON_GLYPH: Record<string, string> = {
  pistol: '🔫',
  rifle: '🔫',
  heavy: '🛠',
  laser: '⚡',
  plasma: '☄',
  rocket: '🚀'
};

const BAR_TONE: Record<string, string> = {
  hp: 'bg-emerald-400',
  tu: 'bg-sky-400',
  energy: 'bg-amber-400',
  morale: 'bg-violet-400'
};

function MiniBar({ label, value, max, tone }: { label: string; value: number; max: number; tone: keyof typeof BAR_TONE }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <span className="flex shrink-0 items-center gap-1" title={`${label}: ${Math.round(value)}/${Math.round(max)}`}>
      <span className="text-[8.5px] uppercase tracking-wide text-ufo-dim">{label}</span>
      <span className="relative h-1.5 w-9 overflow-hidden bg-black/60 sm:w-12">
        <span className={`absolute inset-y-0 left-0 ${BAR_TONE[tone]}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="font-mono text-[9px] text-ufo-text/85">
        {Math.round(value)}/{Math.round(max)}
      </span>
    </span>
  );
}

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

  useEffect(() => {
    if (!battle) return;
    ambience.start(ambienceProfile(battle.map.biome, battle.map.weather));
    return () => ambience.stop();
  }, [battle?.map.biome, battle?.map.weather]);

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
          {battle.map.biome && (
            <Tag tone="accent" className="hidden whitespace-nowrap sm:inline-flex">
              {BIOMES[battle.map.biome].name} · {WEATHER_NAMES[battle.map.weather ?? 'clear']}
            </Tag>
          )}
          {battle.objective && (
            <span data-testid="battle-objective" className="inline-flex">
              <Tag tone={battle.objective.progress >= battle.objective.goal ? 'accent' : 'warn'} className="whitespace-nowrap">
                {objectiveSummary(battle)}
              </Tag>
            </span>
          )}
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
        <footer ref={footerRef} className="pointer-events-auto border-t border-ufo-line/80 bg-ufo-deep/92 backdrop-blur">
          {compact ? (
            <div className="flex items-center gap-2 px-1.5 py-1" data-testid="hud-compact">
              <button
                type="button"
                onClick={() => setCompact(false)}
                className="min-h-[26px] border border-ufo-line/70 px-2 text-[10px] text-ufo-accent"
                data-testid="hud-expand"
                title="Развернуть панель"
              >
                ▲
              </button>
              <span className="min-w-0 truncate text-[11px] text-ufo-text" data-testid="hud-unit-name">
                {selected?.name ?? '—'}
              </span>
              {selected && (
                <>
                  <MiniBar label="HP" value={selected.hp} max={selected.maxHp} tone="hp" />
                  <MiniBar label="TU" value={selected.tu} max={selected.maxTu} tone="tu" />
                  <span className="ml-auto shrink-0 font-mono text-[10px] text-ufo-accent" data-testid="hud-ammo">
                    {selected.ammo}/{weapon?.ammo ?? 0}
                  </span>
                  <Btn
                    className="!min-h-[26px] !px-2 !text-[9px]"
                    variant="warm"
                    disabled={battle.phase !== 'player'}
                    onClick={() => setConfirm('end')}
                    testId="hud-end-turn"
                    title="Завершить ход: непотраченные TU сгорят"
                  >
                    конец
                  </Btn>
                </>
              )}
            </div>
          ) : (
            <>
              {/* Строка 1: боец, полосы, статы, отряд */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1.5 pt-1" data-testid="hud-unit">
                {selected ? (
                  <>
                    <span className="max-w-[26vw] truncate text-[12px] text-ufo-text sm:max-w-none" data-testid="hud-unit-name">
                      {selected.name}
                    </span>
                    <span className="ufo-label hidden shrink-0 sm:inline">{selected.stance === 'crouch' ? 'присел' : 'стоя'}</span>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <MiniBar label="HP" value={selected.hp} max={selected.maxHp} tone="hp" />
                      <MiniBar label="TU" value={selected.tu} max={selected.maxTu} tone="tu" />
                      <span className="hidden min-[420px]:contents">
                        <MiniBar label="ЭН" value={selected.energy} max={selected.maxEnergy} tone="energy" />
                        <MiniBar label="МР" value={selected.morale} max={100} tone="morale" />
                      </span>
                    </div>
                    <span className="hidden font-mono text-[9px] text-ufo-dim sm:inline">
                      МЕТ {selected.aim} · РЕА {selected.reaction} · БРО {selected.armor} · УБИТО {selected.kills}
                    </span>
                    <button
                      type="button"
                      className="hidden border border-ufo-line/60 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-ufo-dim hover:border-ufo-accent/60 hover:text-ufo-accent sm:inline-block"
                      onClick={() => viewRef.current?.centerOn(selected.x, selected.y)}
                      data-testid="hud-center"
                    >
                      к бойцу
                    </button>
                  </>
                ) : (
                  <span className="text-[11px] text-ufo-dim">Выберите бойца на карте или в списке отряда.</span>
                )}

                <button
                  type="button"
                  onClick={() => setCompact(true)}
                  className="ml-auto shrink-0 border border-ufo-line/60 px-1.5 py-0.5 text-[9px] text-ufo-dim sm:ml-0"
                  data-testid="hud-collapse"
                  title="Свернуть панель — карта станет больше"
                >
                  ▼
                </button>
                <div className="flex min-w-0 max-w-full basis-full items-center gap-1 sm:ml-auto sm:max-w-[46%] sm:basis-auto" data-testid="hud-squad-list">
                  <button
                    type="button"
                    onClick={requestNext}
                    disabled={battle.phase !== 'player'}
                    className="shrink-0 border border-ufo-accent/50 bg-ufo-accent/10 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.1em] text-ufo-accent disabled:border-ufo-line/50 disabled:bg-transparent disabled:text-ufo-dim"
                    data-testid="hud-next"
                  >
                    след. ▸
                  </button>
                  <div className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
                    {squad.map((unit) => (
                      <button
                        key={unit.id}
                        type="button"
                        onClick={() => {
                          if (unit.downed) {
                            // Раненого нельзя выбрать: клик по чипу наводит камеру на тело.
                            (window as unknown as { __BATTLE_VIEW__?: { focusUnit: (id: string) => void } }).__BATTLE_VIEW__?.focusUnit(unit.id);
                            return;
                          }
                          requestSelect(unit.id);
                        }}
                        className={`flex shrink-0 items-center gap-1 border px-1 py-0.5 ${
                          battle.selectedId === unit.id
                            ? 'border-ufo-accent bg-ufo-accent/10'
                            : unit.downed
                              ? 'border-ufo-danger bg-ufo-danger/10'
                              : unit.alive
                                ? 'border-ufo-line/70'
                                : 'border-ufo-danger/40 opacity-50'
                        }`}
                        data-testid={`squad-${unit.id}`}
                      >
                        <span className="text-[10px] text-ufo-text">
                          {unit.overwatch ? <span className="text-ufo-accent">◉ </span> : null}
                          {unit.name.split(' ')[0]}
                        </span>
                        {unit.downed ? (
                          <span className="font-mono text-[9px] text-ufo-danger" data-testid={`squad-down-${unit.id}`}>
                            ✚{unit.bleedOut ?? 0}
                          </span>
                        ) : (
                          <span className={`font-mono text-[9px] ${unit.hp / unit.maxHp < 0.35 ? 'text-ufo-danger' : 'text-ufo-accent'}`}>
                            {Math.max(0, unit.hp)}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

              </div>

              {/* Строка 2: оружие, действия, конец хода */}
              <div className="flex flex-wrap items-stretch gap-1 px-1.5 pb-1 pt-1">
                {/* Клик по оружию открывает рюкзак: смена снаряжения без похода по меню. */}
                <div
                  onClick={() => selected && openLoadout(selected.id)}
                  className="flex w-full min-w-0 cursor-pointer items-center gap-1.5 border border-ufo-line/60 bg-black/25 px-1.5 py-1 hover:border-ufo-accent/60 sm:w-auto sm:min-w-[118px] sm:shrink-0"
                  data-testid="hud-weapon"
                  title="Сменить оружие в рюкзаке"
                >
                  <span className="text-[16px] leading-none">{weapon ? WEAPON_GLYPH[weapon.id] ?? '🔫' : '—'}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-[10px] leading-tight text-ufo-text">
                      <span className="truncate">{weapon?.short ?? '—'}</span>
                      <span className="text-[9px] text-ufo-dim" data-testid="hud-backpack-hint">🎒</span>
                    </div>
                    <div className="font-mono text-[12px] leading-tight text-ufo-accent" data-testid="hud-ammo">
                      {selected ? selected.ammo : 0}
                      <span className="text-[9px] text-ufo-dim">/{weapon?.ammo ?? 0}</span>
                      <span className="ml-1 text-[8.5px] text-ufo-dim">+{selected?.ammoReserve ?? 0}</span>
                      {rockets > 0 ? <span className="ml-1 text-[8.5px] text-ufo-warm" data-testid="hud-rockets">🚀{rockets}</span> : null}
                    </div>
                  </div>
                  <span className="ml-auto" onClick={(event) => event.stopPropagation()}>
                    <Btn
                      className="!min-h-[24px] !px-1.5 !text-[8.5px]"
                      disabled={battle.phase !== 'player'}
                      onClick={reloadWeapon}
                      testId="hud-reload"
                    >
                      заряд
                    </Btn>
                  </span>
                </div>

                <div className="hud-actions min-w-0 flex-1">
                  <Btn className="!min-h-[30px] !px-0.5 !text-[9px]" active={mode === 'move'} disabled={battle.phase !== 'player'} onClick={() => activate('move')} testId="hud-move">
                    идти
                  </Btn>
                  <Btn
                    className="!min-h-[30px] !px-0.5 !text-[9px]"
                    active={selected?.stance === 'crouch'}
                    disabled={battle.phase !== 'player'}
                    onClick={toggleStance}
                    testId="hud-crouch"
                    title="Присесть: укрытие +12, но меньше обзора"
                  >
                    сесть
                  </Btn>
                  <Btn className="!min-h-[30px] !px-0.5 !text-[9px]" active={mode === 'shoot-aimed'} disabled={battle.phase !== 'player'} onClick={() => activate('shoot-aimed')} testId="hud-aim">
                    прицел
                  </Btn>
                  <Btn className="!min-h-[30px] !px-0.5 !text-[9px]" active={mode === 'shoot-snap'} disabled={battle.phase !== 'player'} onClick={() => activate('shoot-snap')} testId="hud-shoot">
                    выстрел
                  </Btn>
                  <Btn
                    className="!min-h-[30px] !px-0.5 !text-[9px]"
                    active={mode === 'stun'}
                    disabled={battle.phase !== 'player' || !selected || selected.tu < STUN_TU}
                    onClick={() => activate('stun')}
                    testId="hud-stun"
                    title={`Стан-луч: дальность ${battle.stunRange ?? 5} клеток, ${STUN_TU} TU, оглушение на ${battle.stunTurns ?? 5} ходов. Оглушённого пришельца можно взять живым и допросить`}
                  >
                    стан
                  </Btn>
                  <Btn
                    className="!min-h-[30px] !px-0.5 !text-[9px]"
                    active={mode === 'grenade'}
                    disabled={battle.phase !== 'player' || !selected || selected.grenades <= 0}
                    onClick={() => activate('grenade')}
                    testId="hud-grenade"
                    title={`Осколочная граната: дальность ${GRENADE_RANGE} клеток, урон по площади, ломает ящики и бочки`}
                  >
                    оскол.{selected ? selected.grenades : 0}
                  </Btn>
                  <Btn
                    className="!min-h-[30px] !px-0.5 !text-[9px]"
                    active={mode === 'grenade-inc'}
                    disabled={battle.phase !== 'player' || !selected || (selected.incendiaries ?? 0) <= 0}
                    onClick={() => activate('grenade-inc')}
                    testId="hud-grenade-inc"
                    title={`Зажигательная граната: дальность ${GRENADE_RANGE} клеток, огонь на 4 хода`}
                  >
                    зажиг.{selected?.incendiaries ?? 0}
                  </Btn>
                  <Btn className="!min-h-[30px] !px-0.5 !text-[9px]" disabled={battle.phase !== 'player' || !selected || selected.medkits <= 0} onClick={useMedkit} testId="hud-medkit">
                    аптечка
                  </Btn>
                  <Btn
                    className="!min-h-[30px] !px-0.5 !text-[9px]"
                    active={mode === 'rocket'}
                    disabled={battle.phase !== 'player' || rockets <= 0}
                    onClick={() => activate('rocket')}
                    testId="hud-rocket"
                    title="Ракетница: залп по площади, разрушает укрытия"
                  >
                    🚀{rockets}
                  </Btn>
                  <Btn
                    className="!min-h-[30px] !px-0.5 !text-[9px]"
                    variant="accent"
                    disabled={battle.phase !== 'player' || !selected || !reviveTarget || selected.medkits <= 0}
                    onClick={reviveNearest}
                    testId="hud-revive"
                    title="Реанимация раненого: нужна аптечка и соседняя клетка"
                  >
                    реаним.
                  </Btn>
                  <Btn
                    className="!min-h-[30px] !px-0.5 !text-[9px]"
                    active={!!selected?.overwatch}
                    disabled={battle.phase !== 'player' || !selected}
                    onClick={toggleOverwatch}
                    testId="hud-overwatch"
                    title="Наблюдение: боец стреляет по движущимся пришельцам в их ход"
                  >
                    {selected?.overwatch ? 'наблюд. ●' : 'наблюд.'}
                  </Btn>
                  <Btn
                    className="!min-h-[30px] !px-0.5 !text-[9px] whitespace-nowrap"
                    variant="warm"
                    disabled={battle.phase !== 'player'}
                    onClick={() => setConfirm('end')}
                    testId="hud-end-turn"
                    title="Завершить ход: непотраченные TU сгорят"
                  >
                    конец
                  </Btn>
                </div>
              </div>
            </>
          )}
        </footer>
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
