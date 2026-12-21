/** Стратегический экран: глобус, база, радар, перехват, панели управления. */
import { useEffect, useRef, useState } from 'react';
import { GlobeView } from '../game/globeView';
import { formatDate, radarRange } from '../logic/geoscape';
import { useGame } from '../store/gameStore';
import { Btn, MusicToggle, Panel, Stat, Tag, Toasts } from './common';
import { DossierPanel, HelpPanel, JournalPanel, ModsPanel, ResearchPanel, ShipPanel, SoldiersPanel } from './panels';
import { LoadoutPanel } from './LoadoutPanel';
import { SquadPicker } from './SquadPicker';
import { HangarPanel, LabPanel, StoragePanel, UpdatePanel, WorkshopPanel } from './basePanels';
import { CommandPanel, MarketPanel } from './tradePanels';

type PanelKind =
  | 'research'
  | 'soldiers'
  | 'loadout'
  | 'dossier'
  | 'ship'
  | 'journal'
  | 'help'
  | 'base'
  | 'storage'
  | 'workshop'
  | 'hangar'
  | 'update'
  | 'market'
  | 'command'
  | 'mods'
  | 'lab'
  | null;

const SPEEDS = [
  { label: '❚❚', value: 0 },
  { label: '1×', value: 2 },
  { label: '5×', value: 10 },
  { label: '30×', value: 60 }
];

/** Кнопки панелей базы. На телефоне та же лента едет горизонтально, на десктопе — колонкой справа. */
const ACTIONS: { id: Exclude<PanelKind, null>; label: string; testId: string }[] = [
  { id: 'command', label: '⌂ Штаб', testId: 'geo-command' },
  { id: 'market', label: '₿ Рынок', testId: 'geo-market' },
  { id: 'research', label: '◈ Наука', testId: 'geo-research' },
  { id: 'workshop', label: '⚙ Мастерская', testId: 'geo-workshop' },
  { id: 'storage', label: '▣ Склад', testId: 'geo-storage' },
  { id: 'hangar', label: '✈ Ангар', testId: 'geo-hangar' },
  { id: 'soldiers', label: '☰ Отряд', testId: 'geo-soldiers' },
  { id: 'ship', label: '✈ Мститель', testId: 'geo-ship' },
  { id: 'dossier', label: '◉ Досье', testId: 'geo-dossier' },
  { id: 'journal', label: '≡ Журнал', testId: 'geo-journal' },
  { id: 'help', label: '? Помощь', testId: 'geo-help' },
  { id: 'lab', label: '⌬ Лаборатория', testId: 'geo-lab' },
  { id: 'mods', label: '⧉ Моды', testId: 'geo-mods' },
  { id: 'update', label: '⟳ Обновл.', testId: 'geo-update' }
];

export function GeoHud() {
  const containerRef = useRef<HTMLDivElement>(null);
  const globeRef = useRef<GlobeView | null>(null);
  const geo = useGame((s) => s.geo);
  const advance = useGame((s) => s.advance);
  const intercept = useGame((s) => s.intercept);
  const openSquadPicker = useGame((s) => s.openSquadPicker);
  const squadPicker = useGame((s) => s.squadPicker);
  const squadSize = useGame((s) => s.geo.squadIds?.length ?? 0);
  const toMenu = useGame((s) => s.toMenu);
  const loadoutSoldierId = useGame((s) => s.loadoutSoldierId);
  const openLoadout = useGame((s) => s.openLoadout);
  const savedAt = useGame((s) => s.savedAt);
  const mods = useGame((s) => s.mods);
  const [panel, setPanel] = useState<PanelKind>(null);
  const [speed, setSpeed] = useState(2);

  useEffect(() => {
    if (!containerRef.current) return;
    const view = new GlobeView(containerRef.current, { onBaseClick: () => setPanel('base'), onUfoClick: () => setPanel(null) }, 'high', true);
    globeRef.current = view;
    (window as unknown as { __GLOBE__?: GlobeView }).__GLOBE__ = view;
    return () => {
      view.dispose();
      globeRef.current = null;
      delete (window as unknown as { __GLOBE__?: GlobeView }).__GLOBE__;
    };
  }, []);

  useEffect(() => {
    globeRef.current?.setGeo(geo);
  }, [geo]);

  useEffect(() => {
    if (speed === 0) return;
    const timer = window.setInterval(() => advance(speed), 500);
    return () => window.clearInterval(timer);
  }, [speed, advance]);

  // Глобус крутится тем быстрее, чем больше ускорение времени; на паузе — стоит.
  useEffect(() => {
    globeRef.current?.setSpinSpeed(speed / 2);
  }, [speed]);

  const ufo = geo.ufo;
  const detected = ufo ? ufo.detected || ufo.crashed : false;
  const squadReady = geo.soldiers.filter((s) => s.alive).length;

  return (
    <div className="relative h-full w-full overflow-hidden bg-ufo-deep">
      <div ref={containerRef} className="absolute inset-0" data-testid="geo-globe" />

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ufo-deep via-transparent to-ufo-deep/70" />
      {/* Всплывающие сообщения вне панелей с backdrop-filter: иначе fixed считается от них. */}
      <Toasts />

      <div className="relative flex h-full flex-col">
        {/* Верхняя строка */}
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-ufo-line/70 bg-ufo-deep/80 px-3 py-1.5 backdrop-blur-sm">
          <span className="text-[11px] font-bold tracking-[0.14em] text-ufo-accent sm:text-[12px] sm:tracking-[0.18em]">
            АТАКА ПРИШЕЛЬЦЕВ
          </span>
          <span className="font-mono text-[10px] text-ufo-text/80 sm:text-[11px]" data-testid="geo-clock">
            {formatDate(geo.time)}
          </span>
          <span className="font-mono text-[11px] text-ufo-warm" data-testid="geo-money">
            ${Math.round(geo.money)}
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {SPEEDS.map((option) => (
              <button
                key={option.label}
                type="button"
                onClick={() => setSpeed(option.value)}
                className={`min-h-[30px] min-w-[34px] border px-2 font-mono text-[10px] ${
                  speed === option.value ? 'border-ufo-accent text-ufo-accent' : 'border-ufo-line text-ufo-dim'
                }`}
                data-testid={`speed-${option.value}`}
              >
                {option.label}
              </button>
            ))}
            <Btn className="!min-h-[30px] !px-2 !text-[10px]" onClick={toMenu} testId="geo-menu">
              меню
            </Btn>
          </div>
        </header>

        {/* На телефоне колонки базы закрывали глобус: оставляем компактную строку статуса. */}
        <div
          className="flex flex-wrap items-center gap-1 border-b border-ufo-line/40 bg-ufo-deep/60 px-2 py-1 sm:hidden"
          data-testid="geo-status-mobile"
        >
          <Tag tone="accent" className="shrink-0">
            {geo.base.name}
          </Tag>
          <Tag className="shrink-0">бойцы {squadReady}</Tag>
          <Tag className="shrink-0">радар {radarRange(geo)}°</Tag>
          {ufo ? (
            ufo.crashed ? (
              <Btn
                className="!min-h-[26px] shrink-0 !px-2 !text-[9.5px]"
                variant="accent"
                onClick={() => openSquadPicker()}
                testId="geo-m-crash-mission"
              >
                к обломкам
              </Btn>
            ) : (
              <Btn
                className="!min-h-[26px] shrink-0 !px-2 !text-[9.5px]"
                variant={ufo.detected ? 'warm' : 'default'}
                disabled={!geo.interceptor.ready || !ufo.detected}
                onClick={intercept}
                testId="geo-m-intercept"
              >
                {geo.interceptor.ready ? 'перехват' : 'дозаправка'}
              </Btn>
            )
          ) : (
            <Tag className="shrink-0">эфир тих</Tag>
          )}
          <span className="ml-auto shrink-0 font-mono text-[9px] leading-4 text-ufo-dim" data-testid="geo-saved-mobile">
            {savedAt ? `сохр. ${new Date(savedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : ''}
          </span>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Левая колонка: база и контакт */}
          <div className="hidden w-[186px] shrink-0 flex-col gap-1.5 p-2 sm:flex">
            <div className="ufo-panel-flat px-2 py-1.5" data-testid="geo-base">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-ufo-text">{geo.base.name}</span>
                <Tag tone="accent">онлайн</Tag>
              </div>
              <div className="mt-1 grid grid-cols-1 gap-x-2 sm:grid-cols-2">
                <Stat label="Учёные" value={geo.scientists} />
                <Stat label="Инженеры" value={geo.engineers} />
                <Stat label="Бойцы" value={squadReady} />
                <Stat label="Радар" value={`${radarRange(geo)}°`} />
              </div>
            </div>

            <div className="ufo-panel-flat px-2 py-1.5" data-testid="geo-contact">
              <div className="flex items-center justify-between">
                <span className="ufo-label">контакт</span>
                {ufo && <span className={`h-1.5 w-1.5 ${detected ? 'bg-ufo-danger ufo-pulse' : 'bg-ufo-dim'}`} />}
              </div>
              {ufo ? (
                <>
                  <div className="mt-0.5 text-[11px] text-ufo-text">
                    {ufo.crashed ? 'Обломки НЛО' : ufo.detected ? 'НЛО в зоне радара' : 'Слабый сигнал'}
                  </div>
                  <div className="font-mono text-[10px] text-ufo-dim">
                    {ufo.lat.toFixed(0)}° / {ufo.lon.toFixed(0)}° · HP {Math.round(ufo.hp)}
                  </div>
                  {!ufo.crashed && (
                    <Btn
                      className="mt-1.5 w-full !min-h-[32px] !text-[10px]"
                      variant={ufo.detected ? 'warm' : 'default'}
                      disabled={!geo.interceptor.ready || !ufo.detected}
                      onClick={intercept}
                      testId="geo-intercept"
                    >
                      {geo.interceptor.ready ? 'Перехват' : 'Дозаправка'}
                    </Btn>
                  )}
                  {ufo.crashed && (
                    <Btn className="mt-1.5 w-full !min-h-[32px] !text-[10px]" variant="accent" onClick={() => openSquadPicker()} testId="geo-crash-mission">
                      К обломкам
                    </Btn>
                  )}
                </>
              ) : (
                <p className="mt-0.5 text-[10px] leading-snug text-ufo-dim">Тишина в эфире. Ускорьте время, чтобы поймать сигнал.</p>
              )}
            </div>

            <div className="ufo-panel-flat px-2 py-1.5">
              <div className="ufo-label mb-0.5">журнал</div>
              <p className="line-clamp-3 text-[10px] leading-snug text-ufo-text/80">{geo.log[0]}</p>
            </div>
          </div>

          {/* Правая колонка кнопок (десктоп) */}
          <div className="ml-auto hidden w-[124px] shrink-0 flex-col gap-1 overflow-y-auto p-2 sm:flex">
            {ACTIONS.map((action) => (
              <Btn
                key={action.id}
                className="!min-h-[27px] shrink-0 !justify-start !px-1.5 !py-0 !text-[9px]"
                onClick={() => setPanel(action.id)}
                testId={action.testId}
              >
                {action.label}
              </Btn>
            ))}
          </div>
        </div>

        {/* Лента действий для телефона: горизонтальная прокрутка вместо колонки поверх глобуса. */}
        <div className="flex gap-1 overflow-x-auto px-2 py-1 sm:hidden" data-testid="geo-actions-mobile">
          {ACTIONS.map((action) => (
            <Btn
              key={action.id}
              className="!min-h-[30px] shrink-0 !px-2 !text-[9.5px]"
              onClick={() => setPanel(action.id)}
              testId={`${action.testId}-m`}
            >
              {action.label}
            </Btn>
          ))}
        </div>

        {/* Нижняя панель */}
        <footer className="relative flex items-center gap-2 border-t border-ufo-line/70 bg-ufo-deep/85 px-3 py-2 backdrop-blur-sm">
          <Btn
            variant="accent"
            className="!h-11 whitespace-nowrap !px-2.5 !text-[11px] sm:!px-4 sm:!text-[12px]"
            onClick={() => openSquadPicker()}
            testId="geo-start-mission"
          >
            ▸ Вылет на задание
          </Btn>
          <span className="hidden shrink-0 font-mono text-[10px] text-ufo-dim sm:inline" data-testid="geo-squad-size">
            отряд {squadSize || 'авто'}
          </span>
          <Btn className="!h-11 whitespace-nowrap !px-2 !text-[11px] sm:!px-3 sm:!text-[12px]" onClick={() => setPanel('soldiers')} testId="geo-squad">
            Отряд · {squadReady}
          </Btn>
          <div className="hidden sm:block">
            <Btn className="!h-11" onClick={() => setPanel('research')} testId="geo-research-quick">
              Наука
            </Btn>
          </div>
          <span
            className="ml-auto hidden shrink-0 font-mono text-[9.5px] text-ufo-dim sm:ml-2 sm:inline"
            data-testid="geo-saved"
            title="Прогресс сохраняется автоматически"
          >
            {savedAt
              ? `сохранено ${new Date(savedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
              : 'автосохранение'}
          </span>
          {mods.names.length > 0 && (
            <span className="shrink-0 font-mono text-[9.5px] text-ufo-accent" data-testid="geo-mods-badge">
              моды: {mods.names.length}
            </span>
          )}
          <div className="ml-auto hidden items-center gap-3 font-mono text-[10px] text-ufo-dim md:flex">
            <MusicToggle />
            <span>миссий: {geo.stats.missions}</span>
            <span>побед: {geo.stats.wins}</span>
            {geo.campaignWon && <span className="text-ufo-accent">кампания пройдена</span>}
            <span>НЛО сбито: {geo.stats.ufosDown}</span>
          </div>
        </footer>
      </div>

      {panel && (
        <div className="absolute inset-0 z-30 flex items-start justify-center bg-black/55 p-2 pt-10 md:p-6 md:pt-12">
          <div className="h-[calc(100%-24px)] w-full max-w-[680px]">
            {panel === 'research' && <ResearchPanel onClose={() => setPanel(null)} />}
            {panel === 'soldiers' && <SoldiersPanel onClose={() => setPanel(null)} onOpenLoadout={(id) => openLoadout(id)} />}
            {panel === 'dossier' && <DossierPanel onClose={() => setPanel(null)} />}
            {panel === 'ship' && <ShipPanel onClose={() => setPanel(null)} />}
            {panel === 'journal' && <JournalPanel onClose={() => setPanel(null)} />}
            {panel === 'help' && <HelpPanel onClose={() => setPanel(null)} />}
            {panel === 'workshop' && <WorkshopPanel onClose={() => setPanel(null)} />}
            {panel === 'storage' && <StoragePanel onClose={() => setPanel(null)} />}
            {panel === 'hangar' && <HangarPanel onClose={() => setPanel(null)} />}
            {panel === 'update' && <UpdatePanel onClose={() => setPanel(null)} />}
            {panel === 'market' && <MarketPanel onClose={() => setPanel(null)} />}
            {panel === 'command' && <CommandPanel onClose={() => setPanel(null)} />}
            {panel === 'mods' && <ModsPanel onClose={() => setPanel(null)} />}
            {panel === 'lab' && <LabPanel onClose={() => setPanel(null)} />}
            {panel === 'base' && (
              <Panel title={geo.base.name} subtitle="постройки" onClose={() => setPanel(null)} testId="panel-base" className="h-full">
                <div className="grid grid-cols-2 gap-1.5">
                  {geo.base.buildings.map((building) => (
                    <div key={building.id} className="border border-ufo-line/60 bg-black/30 px-2 py-1">
                      <div className="text-[11px] text-ufo-text">{building.name}</div>
                      <div className="ufo-label">уровень {building.level}</div>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[10px] leading-snug text-ufo-dim">
                  Радар ловит цели в радиусе {radarRange(geo)}°. Бортов в ангаре: {geo.aircraft.length}, спутников на
                  орбите: {geo.satellites.length}.
                </p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  <Btn className="!min-h-[32px] !text-[9.5px]" onClick={() => setPanel('storage')} testId="base-storage">
                    Склад
                  </Btn>
                  <Btn className="!min-h-[32px] !text-[9.5px]" onClick={() => setPanel('workshop')} testId="base-workshop">
                    Мастерская
                  </Btn>
                  <Btn className="!min-h-[32px] !text-[9.5px]" onClick={() => setPanel('hangar')} testId="base-hangar">
                    Ангар
                  </Btn>
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}

      {squadPicker && (
        <div className="absolute inset-0 z-50 flex items-start justify-center bg-black/65 p-2 pt-8 md:p-6">
          <div className="h-[calc(100%-16px)] w-full max-w-[720px]">
            <SquadPicker />
          </div>
        </div>
      )}

      {loadoutSoldierId && (
        <div className="absolute inset-0 z-40 flex items-start justify-center bg-black/65 p-2 pt-10 md:p-6">
          <div className="h-[calc(100%-24px)] w-full max-w-[720px]">
            <LoadoutPanel soldierId={loadoutSoldierId} onClose={() => openLoadout(null)} />
          </div>
        </div>
      )}
    </div>
  );
}
