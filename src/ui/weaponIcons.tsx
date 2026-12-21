/** Силуэты оружия и снаряжения для рюкзака: выбирать оружие по картинке, а не по названию. */
import type { ReactNode } from 'react';

interface IconProps {
  className?: string;
}

const Svg = ({ className, children, viewBox = '0 0 64 32' }: IconProps & { children: ReactNode; viewBox?: string }) => (
  <svg viewBox={viewBox} className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

/** Заливка корпуса: сплошной силуэт читается лучше тонкого контура. */
const body = { fill: 'currentColor', fillOpacity: 0.85 };

export function PistolIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M18 9h34v7H30l-3 9h-8l3-9h-4z" {...body} />
      <path d="M22 16a5 5 0 0 0 5 5" strokeOpacity={0.7} />
      <path d="M30 20l-2 6" strokeOpacity={0.7} />
    </Svg>
  );
}

export function RifleIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M4 13h12l4-3h26v6H22l-4 3H4z" {...body} />
      <path d="M46 13h14v3H46z" {...body} />
      <path d="M30 19h6l2 8h-7z" {...body} />
      <path d="M40 9h8v3h-8z" {...body} />
      <path d="M14 19l-4 7h5l3-7z" {...body} />
    </Svg>
  );
}

export function HeavyIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M6 11h22v10H6z" {...body} />
      <path d="M28 12h24v7H28z" {...body} />
      <path d="M52 13h10v4H52z" {...body} />
      <circle cx="16" cy="24" r="5" {...body} />
      <path d="M28 21l-6 8M40 19l4 9" strokeOpacity={0.8} />
    </Svg>
  );
}

export function LaserIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M6 13h10l3-3h20v8H19l-3-3H6z" {...body} />
      <path d="M39 12h20v4H39z" {...body} />
      <path d="M44 8v12M50 8v12" strokeOpacity={0.8} />
      <path d="M26 18h6l2 8h-6z" {...body} />
      <path d="M16 9h12v3H16z" {...body} />
    </Svg>
  );
}

export function PlasmaIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M6 14h12l4-4h18v10H22l-4-4H6z" {...body} />
      <circle cx="48" cy="16" r="7" {...body} />
      <circle cx="48" cy="16" r="3" fill="#0b1416" stroke="none" />
      <path d="M55 16h7" strokeOpacity={0.9} />
      <path d="M26 20h6l2 7h-6z" {...body} />
      <path d="M30 10V5M36 10V6" strokeOpacity={0.7} />
    </Svg>
  );
}

export function RocketIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M6 12h30v8H6z" {...body} />
      <path d="M36 9l16 7-16 7z" {...body} />
      <path d="M14 20l-3 8h6l2-8z" {...body} />
      <path d="M6 16h-4" strokeOpacity={0.8} />
    </Svg>
  );
}

export function GrenadeIcon({ className, burning = false }: IconProps & { burning?: boolean }) {
  return (
    <Svg className={className} viewBox="0 0 32 32">
      <path d="M12 11h8v-3l-2-2h-4l-2 2z" {...body} />
      <circle cx="16" cy="21" r="9" {...body} />
      <path d="M16 21h.01" />
      {burning ? (
        <path d="M16 6c2-3 5-3 6-6-1 4-3 5-6 6z" fill="currentColor" stroke="none" />
      ) : (
        <path d="M20 5l4-3" strokeOpacity={0.9} />
      )}
      <path d="M12 21h8M16 17v8" stroke="#0b1416" strokeWidth={1.8} />
    </Svg>
  );
}

export function MedkitIcon({ className }: IconProps) {
  return (
    <Svg className={className} viewBox="0 0 32 32">
      <rect x="3" y="10" width="26" height="19" rx="2" {...body} />
      <path d="M12 10V6h8v4" />
      <path d="M16 14v10M11 19h10" stroke="#0b1416" strokeWidth={2.4} />
    </Svg>
  );
}

export function MagazineIcon({ className }: IconProps) {
  return (
    <Svg className={className} viewBox="0 0 32 32">
      <path d="M10 5h12v17l-4 6h-5l-3-6z" {...body} />
      <path d="M11 12h10M11 17h10M11 22h8" stroke="#0b1416" strokeWidth={1.4} />
    </Svg>
  );
}

/** Человечек в броне: центр рюкзака, вокруг — оружие и снаряжение. */
export function SoldierSilhouette({ className, armor = 0 }: IconProps & { armor?: number }) {
  const tone = armor >= 30 ? '#9be9ff' : armor >= 14 ? '#5cf0d2' : '#c7d3d6';
  return (
    <svg viewBox="0 0 120 200" className={className} aria-hidden="true">
      <g fill={tone} fillOpacity={0.2} stroke={tone} strokeWidth={2} strokeLinejoin="round">
        <path d="M60 10c8 0 13 6 13 14s-5 14-13 14-13-6-13-14 5-14 13-14z" fillOpacity={0.3} />
        <path d="M47 24h26" strokeOpacity={0.6} />
        <path d="M58 38h4v8h-4z" />
        <path d="M40 48h40l8 12-6 26H38l-6-26z" fillOpacity={0.26} />
        <path d="M40 50l-14 10-8 24 9 3 10-22M80 50l14 10 8 24-9 3-10-22" fillOpacity={0.2} />
        <path d="M52 54h16v34H52z" fillOpacity={0.14} />
        <path d="M44 86l-2 14h36l-2-14" />
        <path d="M44 100l-3 38 4 30h13l-2-30 2-38" fillOpacity={0.2} />
        <path d="M76 100l3 38-4 30H62l2-30-2-38" fillOpacity={0.2} />
        <path d="M41 168h17v8H38zM79 168H62v8h20z" fillOpacity={0.3} />
      </g>
    </svg>
  );
}

/** Иконка по идентификатору оружия: неизвестные моды получают нейтральный силуэт винтовки. */
export function WeaponIcon({ id, className }: { id: string; className?: string }) {
  switch (id) {
    case 'pistol':
    case 'alien_pistol':
      return <PistolIcon className={className} />;
    case 'heavy':
      return <HeavyIcon className={className} />;
    case 'laser':
      return <LaserIcon className={className} />;
    case 'plasma':
    case 'heavy_plasma':
    case 'alien_rifle':
      return <PlasmaIcon className={className} />;
    case 'rocket':
      return <RocketIcon className={className} />;
    default:
      return <RifleIcon className={className} />;
  }
}

/** Иконка предмета рюкзака. */
export function ItemIcon({ id, className }: { id: string; className?: string }) {
  switch (id) {
    case 'grenade':
      return <GrenadeIcon className={className} />;
    case 'grenade_inc':
      return <GrenadeIcon className={className} burning />;
    case 'medkit':
      return <MedkitIcon className={className} />;
    case 'rocket':
      return <RocketIcon className={className} />;
    default:
      return <MagazineIcon className={className} />;
  }
}
