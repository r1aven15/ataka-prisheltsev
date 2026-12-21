/** Базовые элементы интерфейса: панели, кнопки, полосы, уведомления. */
import { useEffect, useState, type ReactNode } from 'react';
import { music } from '../game/music';
import { sfx } from '../game/sfx';
import { useGame } from '../store/gameStore';

export function Btn({
  children,
  onClick,
  variant = 'default',
  active = false,
  disabled = false,
  className = '',
  testId,
  title
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'default' | 'accent' | 'warm' | 'danger';
  active?: boolean;
  disabled?: boolean;
  className?: string;
  testId?: string;
  title?: string;
}) {
  const variantClass =
    variant === 'accent' ? 'ufo-btn-accent' : variant === 'warm' ? 'ufo-btn-warm' : variant === 'danger' ? 'ufo-btn-danger' : '';
  return (
    <button
      type="button"
      className={`ufo-btn ${variantClass} ${active ? 'ring-1 ring-ufo-accent' : ''} ${className}`}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      title={title}
    >
      {children}
    </button>
  );
}

export function Panel({
  title,
  subtitle,
  onClose,
  children,
  className = '',
  testId,
  actions
}: {
  title: string;
  subtitle?: string;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  testId?: string;
  actions?: ReactNode;
}) {
  return (
    <section className={`ufo-panel ufo-rise flex flex-col ${className}`} data-testid={testId}>
      <header className="flex items-center gap-3 border-b border-ufo-line/70 px-3 py-2">
        <h2 className="ufo-title truncate">{title}</h2>
        {/* Подзаголовок уступает место заголовку на узких экранах телефонов. */}
        {subtitle && <span className="ufo-label hidden truncate sm:inline">{subtitle}</span>}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {actions}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="flex h-6 w-6 items-center justify-center border border-ufo-line text-ufo-dim hover:border-ufo-accent hover:text-ufo-accent"
              aria-label="Закрыть"
              data-testid={testId ? `${testId}-close` : 'panel-close'}
            >
              ×
            </button>
          )}
        </div>
      </header>
      <div className="ufo-scroll min-h-0 flex-1 overflow-y-auto px-3 py-2">{children}</div>
    </section>
  );
}

export function Bar({
  label,
  value,
  max,
  color = 'accent',
  compact = false
}: {
  label: string;
  value: number;
  max: number;
  color?: 'accent' | 'warm' | 'danger' | 'blue' | 'violet';
  compact?: boolean;
}) {
  const ratio = Math.max(0, Math.min(1, max ? value / max : 0));
  const fill =
    color === 'warm'
      ? 'bg-ufo-warm'
      : color === 'danger'
        ? 'bg-ufo-danger'
        : color === 'blue'
          ? 'bg-ufo-accent2'
          : color === 'violet'
            ? 'bg-[#b46bff]'
            : 'bg-ufo-accent';
  return (
    <div className={compact ? 'space-y-0.5' : 'space-y-1'}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="ufo-label">{label}</span>
        <span className="font-mono text-[11px] text-ufo-text/90">
          {Math.round(value)}
          <span className="text-ufo-dim">/{Math.round(max)}</span>
        </span>
      </div>
      <div className={`w-full overflow-hidden border border-ufo-line/80 bg-black/60 ${compact ? 'h-1.5' : 'h-2'}`}>
        <div className={`h-full ${fill} transition-[width] duration-300`} style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}

export function Stat({ label, value, accent = false }: { label: string; value: ReactNode; accent?: boolean }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-1">
      <span className="ufo-label min-w-0 truncate">{label}</span>
      <span className={`shrink-0 font-mono text-[11px] ${accent ? 'text-ufo-accent' : 'text-ufo-text/90'}`}>{value}</span>
    </div>
  );
}

export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  const clear = useGame((s) => s.clearToasts);
  useEffect(() => {
    if (!toasts.length) return;
    // Уведомления не должны висеть поверх панелей: тишина 6 секунд — и они уходят.
    const timer = setTimeout(clear, 6000);
    return () => clearTimeout(timer);
  }, [toasts, clear]);
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed left-1/2 top-[108px] z-40 flex w-[92vw] max-w-[420px] -translate-x-1/2 flex-col items-center gap-1 sm:top-11">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          onClick={clear}
          className={`pointer-events-auto ufo-rise border px-3 py-1 font-mono text-[11px] ${
            toast.kind === 'good'
              ? 'border-ufo-accent/70 bg-ufo-accent/15 text-ufo-accent'
              : toast.kind === 'warn'
                ? 'border-ufo-danger/70 bg-ufo-danger/15 text-ufo-danger'
                : 'border-ufo-line2 bg-ufo-panel/95 text-ufo-text'
          }`}
        >
          {toast.text}
        </button>
      ))}
    </div>
  );
}

export function Divider() {
  return <div className="my-2 h-px w-full bg-gradient-to-r from-ufo-line/80 via-ufo-line/30 to-transparent" />;
}

/** Кнопка звука: включает и выключает процедурную музыку. */
export function MusicToggle({ className = '' }: { className?: string }) {
  const [on, setOn] = useState(() => music.isEnabled);
  return (
    <button
      type="button"
      className={`border border-ufo-line/70 px-2 py-[3px] font-mono text-[10px] uppercase tracking-wide text-ufo-dim hover:border-ufo-accent/60 hover:text-ufo-accent ${className}`}
      onClick={() => {
        const enabled = music.toggle();
        if (enabled) music.init();
        setOn(enabled);
      }}
      data-testid="music-toggle"
      title={on ? 'Выключить музыку' : 'Включить музыку'}
    >
      {on ? '♪ вкл' : '♪ выкл'}
    </button>
  );
}

export function SfxToggle({ className = '' }: { className?: string }) {
  const [on, setOn] = useState(() => sfx.isEnabled);
  return (
    <button
      type="button"
      className={`border border-ufo-line/70 px-2 py-[3px] font-mono text-[10px] uppercase tracking-wide text-ufo-dim hover:border-ufo-accent/60 hover:text-ufo-accent ${className}`}
      onClick={() => {
        const enabled = sfx.toggle();
        if (enabled) sfx.play('ui');
        setOn(enabled);
      }}
      data-testid="sfx-toggle"
      title={on ? 'Выключить звуки боя' : 'Включить звуки боя'}
    >
      {on ? '♬ вкл' : '♬ выкл'}
    </button>
  );
}

export function Tag({
  children,
  tone = 'default',
  className = ''
}: {
  children: ReactNode;
  tone?: 'default' | 'accent' | 'warn' | 'danger';
  className?: string;
}) {
  const toneClass =
    tone === 'accent'
      ? 'border-ufo-accent/60 text-ufo-accent'
      : tone === 'warn'
        ? 'border-ufo-warm/60 text-ufo-warm'
        : tone === 'danger'
          ? 'border-ufo-danger/60 text-ufo-danger'
          : 'border-ufo-line2 text-ufo-dim';
  return (
    <span className={`border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${toneClass} ${className}`}>
      {children}
    </span>
  );
}
