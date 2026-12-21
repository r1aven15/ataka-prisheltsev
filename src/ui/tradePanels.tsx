/** Галактический рынок и командный центр: торговля трофеями, контракты стран. */
import { useState } from 'react';
import { countryMission, dailyFunding } from '../logic/geoscape';
import { marketCatalog, storageValue, type MarketKind } from '../logic/market';
import { useGame } from '../store/gameStore';
import { Btn, Divider, Panel, Tag } from './common';

const TABS: { id: MarketKind; label: string }[] = [
  { id: 'trophy', label: 'Трофеи' },
  { id: 'item', label: 'Расходники' },
  { id: 'weapon', label: 'Оружие' },
  { id: 'armor', label: 'Броня' }
];

export function MarketPanel({ onClose }: { onClose: () => void }) {
  const geo = useGame((s) => s.geo);
  const buy = useGame((s) => s.marketBuyItem);
  const sell = useGame((s) => s.marketSellItem);
  const [tab, setTab] = useState<MarketKind>('trophy');
  const entries = marketCatalog(geo).filter((entry) => entry.kind === tab);

  return (
    <Panel
      title="Галактический рынок"
      subtitle={`касса $${geo.money} · склад трофеев $${storageValue(geo)}`}
      onClose={onClose}
      testId="panel-market"
      className="h-full"
    >
      <div className="mb-2 flex gap-1">
        {TABS.map((entry) => (
          <Btn
            key={entry.id}
            variant={tab === entry.id ? 'accent' : 'default'}
            className="!min-h-[26px] !flex-1 !px-1 !text-[9.5px]"
            onClick={() => setTab(entry.id)}
            testId={`market-tab-${entry.id}`}
          >
            {entry.label}
          </Btn>
        ))}
      </div>
      <div className="space-y-1">
        {entries.map((entry) => {
          const count = geo.storage[entry.storageKey ?? entry.id] ?? 0;
          return (
            <div key={entry.id} className="border border-ufo-line/60 bg-black/30 px-2 py-1" data-testid={`market-${entry.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11.5px] text-ufo-text">{entry.name}</span>
                <span className="shrink-0 font-mono text-[10px] text-ufo-warm">×{count}</span>
              </div>
              <p className="line-clamp-2 text-[9.5px] leading-snug text-ufo-dim">{entry.description}</p>
              <div className="mt-1 flex items-center justify-between gap-1.5">
                <span className="font-mono text-[9px] text-ufo-dim">
                  покупка ${entry.buy} · продажа ${entry.sell}
                </span>
                <div className="flex shrink-0 gap-1">
                  <Btn
                    className="!min-h-[26px] !px-2 !text-[9px]"
                    disabled={!entry.canBuy || entry.buy <= 0 || geo.money < entry.buy}
                    onClick={() => buy(entry.id)}
                    testId={`market-buy-${entry.id}`}
                  >
                    Купить
                  </Btn>
                  <Btn
                    variant="accent"
                    className="!min-h-[26px] !px-2 !text-[9px]"
                    disabled={!entry.canSell}
                    onClick={() => sell(entry.id)}
                    testId={`market-sell-${entry.id}`}
                  >
                    Продать
                  </Btn>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[9.5px] leading-snug text-ufo-dim">
        Трупы и обломки нужны лаборатории: не продавайте последнее, если тема исследования ещё не открыта.
      </p>
    </Panel>
  );
}

export function CommandPanel({ onClose }: { onClose: () => void }) {
  const geo = useGame((s) => s.geo);
  const openSquadPicker = useGame((s) => s.openSquadPicker);
  const funding = dailyFunding(geo);

  return (
    <Panel
      title="Командный центр"
      subtitle={`спонсоров: ${geo.countries.length} · финансирование $${funding}/сутки`}
      onClose={onClose}
      testId="panel-command"
      className="h-full"
    >
      <div className="space-y-1.5">
        {geo.countries.map((country) => {
          const mission = countryMission(geo, country.id);
          const tone = country.panic > 60 ? 'danger' : country.panic > 30 ? 'warn' : 'accent';
          return (
            <div key={country.id} className="border border-ufo-line/60 bg-black/30 px-2 py-1.5" data-testid={`country-${country.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] text-ufo-text">{country.name}</span>
                <span className="font-mono text-[9.5px] text-ufo-dim">${country.funding}/сутки</span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="ufo-label w-12 shrink-0">паника</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-black/60">
                  <div
                    className={country.panic > 60 ? 'h-full bg-ufo-danger' : country.panic > 30 ? 'h-full bg-ufo-warn' : 'h-full bg-ufo-accent'}
                    style={{ width: `${Math.min(100, country.panic)}%` }}
                  />
                </div>
                <span className="w-8 shrink-0 text-right font-mono text-[9.5px] text-ufo-dim">{country.panic}%</span>
              </div>
              <p className="mt-1 line-clamp-2 text-[9.5px] leading-snug text-ufo-dim">{mission?.description}</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <Tag tone={tone}>
                  {mission ? `премия $${mission.reward}` : 'нет заданий'}
                </Tag>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[9px] text-ufo-dim">спасено: {country.saved}</span>
                  <Btn
                    variant="accent"
                    className="!min-h-[26px] !px-2 !text-[9px]"
                    onClick={() => openSquadPicker(country.id)}
                    testId={`country-mission-${country.id}`}
                  >
                    Принять
                  </Btn>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <Divider />
      <p className="mt-1 text-[9.5px] leading-snug text-ufo-dim">
        Успешная операция снижает панику и приносит премию; провал — поднимает панику у всех спонсоров.
        Страна с паникой 100% выходит из проекта и перестаёт платить.
      </p>
    </Panel>
  );
}
