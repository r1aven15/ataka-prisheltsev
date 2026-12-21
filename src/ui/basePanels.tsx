/** Панели базы: склад трофеев, мастерская, ангар со спутниками, проверка обновлений. */
import { useState } from 'react';
import { registry } from '../logic/registry';
import {
  PRODUCTION_TARGET,
  UPGRADES,
  bestReadyAircraft,
  productionCatalog,
  productionEta,
  radarRange,
  shipDamage
} from '../logic/geoscape';
import { APK_MIRROR_URL, APP_VERSION, checkForUpdate, openExternal, type UpdateInfo } from '../logic/updater';
import { useGame } from '../store/gameStore';
import { Bar, Btn, Divider, Panel, Stat, Tag } from './common';

const TROPHY_IDS = ['alien_alloy', 'elerium', 'ufo_power', 'weapon_fragment', 'corpse_grey', 'corpse_armored', 'corpse_muton'];

export function StoragePanel({ onClose }: { onClose: () => void }) {
  const geo = useGame((s) => s.geo);
  const entries = Object.entries(geo.storage).filter(([, count]) => count > 0);
  const trophies = entries.filter(([id]) => TROPHY_IDS.includes(id));
  const gear = entries.filter(([id]) => !TROPHY_IDS.includes(id));

  const row = ([id, count]: [string, number]) => {
    const item = registry.item(id);
    const known = registry.get().items.some((entry) => entry.id === id);
    const name = known ? item.name : (registry.weapon(id).id === id ? registry.weapon(id).name : registry.armor(id).name);
    return (
      <div key={id} className="flex items-start justify-between gap-2 border border-ufo-line/60 bg-black/25 px-2 py-1" data-testid={`storage-${id}`}>
        <div className="min-w-0">
          <div className="truncate text-[11px] text-ufo-text">{name}</div>
          <div className="line-clamp-2 text-[9.5px] leading-snug text-ufo-dim">{known ? item.desc : 'Снаряжение со склада.'}</div>
        </div>
        <span className="shrink-0 font-mono text-[12px] text-ufo-warm">×{count}</span>
      </div>
    );
  };

  return (
    <Panel title="Склад базы" subtitle={`${entries.length} позиций`} onClose={onClose} testId="panel-storage" className="h-full">
      <div className="ufo-label mb-1">Трофеи с мест падения</div>
      {trophies.length === 0 ? (
        <p className="mb-3 text-[10px] text-ufo-dim">Пусто. Трофеи привозят с заданий: трупы, сплавы, элерий, энергоблоки.</p>
      ) : (
        <div className="mb-3 space-y-1">{trophies.map(row)}</div>
      )}
      <Divider />
      <div className="ufo-label mb-1 mt-2">Снаряжение</div>
      {gear.length === 0 ? (
        <p className="text-[10px] text-ufo-dim">Снаряжение закончилось: закажите в мастерской.</p>
      ) : (
        <div className="space-y-1">{gear.map(row)}</div>
      )}
      <p className="mt-2 text-[9.5px] leading-snug text-ufo-dim">
        Трофеи тратятся на исследования в лаборатории и на сборку спутников. Каждое задание приносит новые.
      </p>
    </Panel>
  );
}

export function WorkshopPanel({ onClose }: { onClose: () => void }) {
  const geo = useGame((s) => s.geo);
  const produce = useGame((s) => s.produce);
  const catalog = productionCatalog(geo);
  const current = geo.production ? catalog.find((entry) => entry.id === geo.production!.itemId) : null;
  const eta = productionEta(geo);

  return (
    <Panel
      title="Мастерская"
      subtitle={`инженеров: ${geo.engineers} · $${Math.round(geo.money)}`}
      onClose={onClose}
      testId="panel-workshop"
      className="h-full"
    >
      {geo.production && (
        <div className="mb-2 border border-ufo-accent/50 bg-ufo-accent/5 p-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-ufo-accent">{current?.name ?? geo.production.itemId}</span>
            <Tag tone="accent">в работе</Tag>
          </div>
          <div className="mt-1.5">
            <Bar label="Готовность" value={geo.production.progress} max={PRODUCTION_TARGET} />
          </div>
          <p className="mt-1 font-mono text-[10px] text-ufo-dim" data-testid="workshop-eta">
            {eta === null ? 'нужны инженеры' : `останется ~${eta} игровых минут`}
          </p>
        </div>
      )}
      <div className="space-y-1.5">
        {catalog.map((entry) => {
          const locked = entry.requires.filter((req) => !geo.completedResearch.includes(req));
          const affordable = geo.money >= entry.cost;
          return (
            <div key={entry.id} className="border border-ufo-line/70 bg-black/25 p-2" data-testid={`workshop-${entry.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] text-ufo-text">{entry.name}</span>
                <span className="font-mono text-[10px] text-ufo-warm">${entry.cost}</span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-[9.5px] leading-snug text-ufo-dim">{entry.desc}</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="ufo-label truncate">
                  {locked.length ? `нужна тема: ${locked.map((id) => registry.researchNode(id)?.name ?? id).join(', ')}` : 'готово к заказу'}
                </span>
                <Btn
                  className="!min-h-[28px] !px-2 !text-[9.5px]"
                  variant="accent"
                  disabled={locked.length > 0 || !affordable || !!geo.production}
                  onClick={() => produce(entry.id)}
                  testId={`produce-${entry.id}`}
                >
                  Заказать
                </Btn>
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function HangarPanel({ onClose }: { onClose: () => void }) {
  const geo = useGame((s) => s.geo);
  const buyAircraft = useGame((s) => s.buyAircraft);
  const buyUpgrade = useGame((s) => s.buyUpgrade);
  const launchSatellite = useGame((s) => s.launchSatellite);
  const best = bestReadyAircraft(geo);
  const satellitesReady = geo.storage.satellite ?? 0;

  return (
    <Panel
      title="Ангар и орбита"
      subtitle={`бортов: ${geo.aircraft.length} · спутников: ${geo.satellites.length}`}
      onClose={onClose}
      testId="panel-hangar"
      className="h-full"
    >
      <div className="space-y-1">
        {geo.aircraft.map((plane) => {
          const ship = registry.ship(plane.modelId);
          return (
            <div key={plane.id} className="border border-ufo-line/60 bg-black/25 px-2 py-1" data-testid={`aircraft-${plane.id}`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-ufo-text">{plane.name}</span>
                <Tag tone={plane.ready ? 'accent' : 'warn'}>{plane.ready ? 'готов' : 'дозаправка'}</Tag>
              </div>
              <div className="mt-0.5 grid grid-cols-4 gap-1">
                <Stat label="урон" value={shipDamage(geo, plane.modelId)} />
                <Stat label="топливо" value={`${Math.round(plane.fuel)}%`} />
                <Stat label="корпус" value={`${Math.round(plane.hp)}%`} />
                <Stat label="скорость" value={ship.speed} />
              </div>
            </div>
          );
        })}
      </div>

      <Divider />
      <div className="ufo-label mb-1 mt-2">Покупка</div>
      <div className="grid grid-cols-2 gap-1.5">
        <Btn className="!min-h-[34px] !text-[10px]" onClick={() => buyAircraft('interceptor')} testId="buy-interceptor">
          Клинок · $900
        </Btn>
        <Btn
          className="!min-h-[34px] !text-[10px]"
          variant="warm"
          disabled={!geo.completedResearch.includes('ufo_nav')}
          onClick={() => buyAircraft('avenger')}
          testId="buy-avenger"
        >
          Мститель · $2600
        </Btn>
      </div>

      <div className="ufo-label mb-1 mt-2">Улучшения</div>
      <div className="space-y-1">
        {UPGRADES.map((upgrade) => {
          const owned = geo.upgrades.includes(upgrade.id);
          const researched = geo.completedResearch.includes(upgrade.requires);
          return (
            <div key={upgrade.id} className="flex items-center justify-between gap-2 border border-ufo-line/60 bg-black/25 px-2 py-1">
              <div className="min-w-0">
                <div className="truncate text-[10.5px] text-ufo-text">{upgrade.name}</div>
                <div className="truncate text-[9px] text-ufo-dim">
                  {owned ? 'установлено' : researched ? upgrade.desc : `нужна тема: ${registry.researchNode(upgrade.requires)?.name ?? upgrade.requires}`}
                </div>
              </div>
              <Btn
                className="!min-h-[26px] !px-2 !text-[9px]"
                disabled={owned || !researched || geo.money < upgrade.cost}
                onClick={() => buyUpgrade(upgrade.id)}
                testId={`upgrade-${upgrade.id}`}
              >
                {owned ? 'есть' : `$${upgrade.cost}`}
              </Btn>
            </div>
          );
        })}
      </div>

      <div className="ufo-label mb-1 mt-2">Спутники</div>
      <div className="flex items-center justify-between gap-2 border border-ufo-line/60 bg-black/25 px-2 py-1">
        <div>
          <div className="text-[10.5px] text-ufo-text">Зона радара: {radarRange(geo)}°</div>
          <div className="text-[9px] text-ufo-dim">на складе: {satellitesReady} · на орбите: {geo.satellites.length}</div>
        </div>
        <Btn
          className="!min-h-[28px] !px-2 !text-[9.5px]"
          variant="accent"
          disabled={satellitesReady <= 0}
          onClick={launchSatellite}
          testId="launch-satellite"
        >
          Запустить
        </Btn>
      </div>
      <p className="mt-2 text-[9.5px] leading-snug text-ufo-dim">
        Спутник собирается в мастерской после изучения «Орбитальных спутников»: +9° к радару и +$60 к суточному
        финансированию за каждый аппарат. Лучший борт на перехвате: {best ? registry.ship(best.modelId).name : 'нет готовых'}.
      </p>
    </Panel>
  );
}

export function UpdatePanel({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<'idle' | 'checking' | 'done' | 'error'>('idle');
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [error, setError] = useState('');

  const check = async () => {
    setState('checking');
    const result = await checkForUpdate();
    if ('error' in result) {
      setError(result.error);
      setState('error');
      return;
    }
    setInfo(result);
    setState('done');
  };

  return (
    <Panel title="Обновление" subtitle={`версия ${APP_VERSION}`} onClose={onClose} testId="panel-update" className="h-full">
      <div className="space-y-2">
        <div className="border border-ufo-line/60 bg-black/25 p-2">
          <Stat label="установлено" value={APP_VERSION} />
          <p className="mt-1 text-[10px] leading-snug text-ufo-dim">
            Проверка идёт через GitHub Releases. Игра работает офлайн, интернет нужен только для обновления.
          </p>
        </div>

        <Btn variant="accent" className="w-full !h-10" onClick={check} disabled={state === 'checking'} testId="check-update">
          {state === 'checking' ? 'Проверяем…' : 'Проверить обновление'}
        </Btn>

        {state === 'error' && <p className="text-[10px] text-ufo-danger">{error}</p>}

        {state === 'done' && info && (
          <div className="border border-ufo-line/60 bg-black/25 p-2" data-testid="update-result">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-ufo-text">Последняя версия: {info.latest}</span>
              <Tag tone={info.hasUpdate ? 'warn' : 'accent'}>{info.hasUpdate ? 'есть новая' : 'актуально'}</Tag>
            </div>
            {info.notes && <p className="mt-1 line-clamp-4 whitespace-pre-line text-[9.5px] leading-snug text-ufo-dim">{info.notes}</p>}
            {info.hasUpdate && (
              <>
                <Btn variant="warm" className="mt-2 w-full !h-10" onClick={() => openExternal(info.url)} testId="download-update">
                  Скачать APK
                </Btn>
                <Btn className="mt-1 w-full !h-9" onClick={() => openExternal(APK_MIRROR_URL)} testId="download-mirror">
                  Зеркало (если не качается)
                </Btn>
                <p className="mt-1 text-[9px] leading-snug text-ufo-dim">
                  Скачайте файл и откройте его: Android предложит обновить приложение. Данные сохранения останутся.
                  Если установка зависла — сначала удалите старую версию: у прежних сборок был другой ключ подписи.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
