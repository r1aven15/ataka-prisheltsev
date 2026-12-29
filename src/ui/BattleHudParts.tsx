/** Вспомогательные элементы боя: мини-карта, звук событий, портреты, полосы и значки оружия. */
import { useEffect, useRef } from 'react';
import { sfx } from '../game/sfx';
import { ROLE_CSS, soldierRole } from '../game/roles';
import type { BattleEvent, BattleUnit } from '../logic/types';
import { useGame } from '../store/gameStore';

export type BattleMode = 'move' | 'shoot-aimed' | 'shoot-snap' | 'stun' | 'grenade' | 'grenade-inc' | 'rocket';

/** Мини-карта 100×100: туман, отряд, замеченные пришельцы, артефакты. Тап — перенос камеры. */
export function Minimap({ battle, onJump }: { battle: NonNullable<ReturnType<typeof useGame.getState>['battle']>; onJump: (x: number, y: number) => void }) {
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
export function playEventSounds(events: BattleEvent[]) {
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

/** Мини-портрет юнита в HUD: шлем по роли и цвету брони или морда пришельца. */
export function UnitPortrait({ unit, size = 26 }: { unit: BattleUnit; size?: number }) {
  if (unit.faction === 'alien') {
    const brute = unit.alienId === 'brute';
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" className="shrink-0" aria-hidden="true">
        <rect x="0.5" y="0.5" width="31" height="31" fill="#0a1418" stroke={brute ? '#944a44' : '#445858'} />
        {brute ? (
          <>
            <path d="M7 21 Q7 9 16 9 Q25 9 25 21 L22 25 H10 Z" fill="#6b2f2c" stroke="#944a44" />
            <rect x="10" y="15" width="12" height="3" fill="#ff5a3c" />
            <path d="M8 11 L4 5 L11 9 Z M24 11 L28 5 L21 9 Z" fill="#944a44" />
            <path d="M11 24 L12 27 L13 24 Z M19 24 L20 27 L21 24 Z" fill="#d9cdb4" />
          </>
        ) : (
          <>
            <ellipse cx="16" cy="14" rx="8" ry="9" fill="#8d9b96" stroke="#6f7d79" />
            <ellipse cx="16" cy="8" rx="6.5" ry="5" fill="#a8b6b1" />
            <ellipse cx="12.3" cy="15" rx="2.4" ry="3" fill="#070b0d" />
            <ellipse cx="19.7" cy="15" rx="2.4" ry="3" fill="#070b0d" />
            <circle cx="12.8" cy="14" r="0.9" fill="#bfe9ff" />
            <circle cx="20.2" cy="14" r="0.9" fill="#bfe9ff" />
            <path d="M14 21 H18" stroke="#3d4a46" strokeWidth="1.2" />
          </>
        )}
      </svg>
    );
  }
  const role = soldierRole(unit);
  const color = ROLE_CSS[role];
  const tier = unit.armor >= 40 ? 2 : unit.armor > 0 ? 1 : 0;
  const plate = tier === 2 ? '#8ba4b5' : tier === 1 ? '#74899a' : '#566a60';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className="shrink-0" aria-hidden="true" data-role={role}>
      <rect x="0.5" y="0.5" width="31" height="31" fill="#0a1418" stroke={color} />
      <path d="M8 29 Q9 22 16 22 Q23 22 24 29 Z" fill={plate} />
      <path d="M7 14 Q7 5 16 5 Q25 5 25 14 Q25 19 16 19 Q7 19 7 14 Z" fill={plate} stroke="#232c33" />
      <rect x="9.5" y="12" width="13" height="4.2" rx="1.4" fill="#39e0ff" />
      <rect x="14" y="4" width="4" height="8" fill={color} />
      <circle cx="16" cy="16.6" r="1.6" fill="#232c33" />
      {role === 'medic' && <path d="M22 24 H25 M23.5 22.5 V25.5" stroke={color} strokeWidth="1.6" />}
      {role === 'sniper' && <circle cx="24.5" cy="25.5" r="2" fill="none" stroke={color} strokeWidth="1" />}
      {role === 'heavy' && (
        <>
          <rect x="22.5" y="23.5" width="4" height="1.6" fill={color} />
          <rect x="22.5" y="26.1" width="4" height="1.6" fill={color} />
        </>
      )}
      {role === 'assault' && <path d="M22.5 27 L25.5 23" stroke={color} strokeWidth="1.6" />}
    </svg>
  );
}

export const WEAPON_GLYPH: Record<string, string> = {
  pistol: '🔫',
  rifle: '🔫',
  heavy: '🛠',
  laser: '⚡',
  plasma: '☄',
  rocket: '🚀'
};

export const BAR_TONE: Record<string, string> = {
  hp: 'bg-emerald-400',
  tu: 'bg-sky-400',
  energy: 'bg-amber-400',
  morale: 'bg-violet-400'
};

export function MiniBar({ label, value, max, tone }: { label: string; value: number; max: number; tone: keyof typeof BAR_TONE }) {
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
