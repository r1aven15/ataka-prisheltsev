import { describe, expect, it } from 'vitest';
import { reachStyle } from '../../src/logic/visibility';

describe('подсветка хода', () => {
  it('на снегу заливка плотнее и с тёмным контуром', () => {
    const snow = reachStyle('arctic');
    const forest = reachStyle('forest');
    expect(snow.fillOpacity).toBeGreaterThan(forest.fillOpacity);
    expect(snow.border).not.toBe(snow.fill);
    expect(snow.borderOpacity).toBeGreaterThan(forest.borderOpacity);
  });

  it('на обычных биомах остаётся бирюзовая подсветка', () => {
    expect(reachStyle('forest').fill).toBe(0x5cf0d2);
    expect(reachStyle(undefined).fillOpacity).toBeGreaterThan(0);
  });
});
