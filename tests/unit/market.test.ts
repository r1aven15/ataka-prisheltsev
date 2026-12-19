/** Рынок: цены, покупка и продажа трофеев и снаряжения. */
import { describe, expect, it } from 'vitest';
import { createGeo } from '../../src/logic/geoscape';
import { marketBuy, marketCatalog, marketSell, storageValue } from '../../src/logic/market';
import type { GeoState } from '../../src/logic/types';

const geoWith = (patch: Partial<GeoState>): GeoState => ({ ...createGeo(5), ...patch });

describe('галактический рынок', () => {
  it('трофеи продаются дороже, чем покупаются у нас', () => {
    const geo = createGeo(5);
    const alloy = marketCatalog(geo).find((entry) => entry.id === 'alien_alloy')!;
    expect(alloy.sell).toBeGreaterThan(0);
    expect(alloy.buy).toBeGreaterThan(alloy.sell);
    expect(alloy.canSell).toBe(true);
  });

  it('продажа списывает предмет со склада и начисляет деньги', () => {
    const geo = geoWith({ money: 1000, storage: { ...createGeo(5).storage, corpse_grey: 2 } });
    const price = marketCatalog(geo).find((entry) => entry.id === 'corpse_grey')!.sell;
    const next = marketSell(geo, 'corpse_grey');
    expect(next.money).toBe(1000 + price);
    expect(next.storage.corpse_grey).toBe(1);
    expect(next.log[0]).toContain('продано');
  });

  it('последний предмет уходит со склада полностью', () => {
    const geo = geoWith({ storage: { ...createGeo(5).storage, elerium: 1 } });
    const next = marketSell(geo, 'elerium');
    expect(next.storage.elerium).toBeUndefined();
  });

  it('без денег покупка не проходит', () => {
    const geo = geoWith({ money: 10 });
    expect(marketBuy(geo, 'alien_alloy')).toBe(geo);
  });

  it('покупка кладёт предмет на склад и списывает цену', () => {
    const geo = geoWith({ money: 2000 });
    const entry = marketCatalog(geo).find((item) => item.id === 'alien_alloy')!;
    const before = geo.storage.alien_alloy ?? 0;
    const next = marketBuy(geo, 'alien_alloy');
    expect(next.money).toBe(2000 - entry.buy);
    expect(next.storage.alien_alloy).toBe(before + 1);
  });

  it('проданное не появляется снова, если его нет на складе', () => {
    const geo = geoWith({ storage: {} });
    expect(marketSell(geo, 'ufo_power')).toBe(geo);
  });

  it('оценка склада считает только трофеи', () => {
    const geo = geoWith({ storage: { corpse_grey: 2, alien_alloy: 1, rifle: 4 } });
    const value = storageValue(geo);
    const catalog = marketCatalog(geo);
    const expected =
      (catalog.find((entry) => entry.id === 'corpse_grey')!.sell ?? 0) * 2 +
      (catalog.find((entry) => entry.id === 'alien_alloy')!.sell ?? 0);
    expect(value).toBe(expected);
  });
});
