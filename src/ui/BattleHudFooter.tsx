/** Нижняя панель боя: боец, полосы, отряд, оружие и действия. */
import type { RefObject } from 'react';
import { GRENADE_RANGE, STUN_TU } from '../logic/battle';
import { ROLE_CSS, ROLE_NAMES, soldierRole } from '../game/roles';
import type { BattleState, BattleUnit } from '../logic/types';
import { Btn } from './common';
import { MiniBar, UnitPortrait, WEAPON_GLYPH, type BattleMode } from './BattleHudParts';

export interface BattleHudFooterProps {
  battle: BattleState;
  selected: BattleUnit | undefined;
  squad: BattleUnit[];
  weapon: { id: string; short: string; ammo: number } | null;
  rockets: number;
  reviveTarget: BattleUnit | undefined;
  compact: boolean;
  setCompact: (value: boolean) => void;
  setConfirm: (value: 'end' | 'retreat') => void;
  footerRef: RefObject<HTMLElement | null>;
  requestNext: () => void;
  requestSelect: (id: string) => void;
  openLoadout: (id: string | null) => void;
  reloadWeapon: () => void;
  toggleStance: () => void;
  toggleOverwatch: () => void;
  useMedkit: () => void;
  reviveNearest: () => void;
  centerOn: (x: number, y: number) => void;
  mode: BattleMode;
  activate: (mode: BattleMode) => void;
}

export function BattleHudFooter(props: BattleHudFooterProps) {
  const {
    battle,
    selected,
    squad,
    weapon,
    rockets,
    reviveTarget,
    compact,
    setCompact,
    setConfirm,
    footerRef,
    requestNext,
    requestSelect,
    openLoadout,
    reloadWeapon,
    toggleStance,
    toggleOverwatch,
    useMedkit,
    reviveNearest,
    centerOn,
    mode,
    activate
  } = props;

  return (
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
          {selected && <UnitPortrait unit={selected} size={20} />}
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
                <UnitPortrait unit={selected} size={26} />
                <span className="max-w-[26vw] truncate text-[12px] text-ufo-text sm:max-w-none" data-testid="hud-unit-name">
                  {selected.name}
                </span>
                <span
                  className="shrink-0 border px-1 py-[1px] text-[8.5px] uppercase leading-tight tracking-wide"
                  style={{ color: ROLE_CSS[soldierRole(selected)], borderColor: `${ROLE_CSS[soldierRole(selected)]}88` }}
                  data-testid="hud-role"
                  title="Визуальная роль: цвет брони и значок"
                >
                  {ROLE_NAMES[soldierRole(selected)]}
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
                  onClick={() => centerOn(selected.x, selected.y)}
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
                    <UnitPortrait unit={unit} size={16} />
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
  );
}
