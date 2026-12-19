import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_VERSION, checkForUpdate, compareVersions } from '../../src/logic/updater';

const mockFetch = (payload: unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => payload }) as unknown as Response)
  );

afterEach(() => vi.unstubAllGlobals());

describe('проверка обновлений', () => {
  it('сравнивает версии', () => {
    expect(compareVersions('1.3.0', '1.2.9')).toBe(1);
    expect(compareVersions('v1.3', '1.3.0')).toBe(0);
    expect(compareVersions('1.2', '1.3.0')).toBe(-1);
  });

  it('берёт номер из названия, если тег — «latest»', async () => {
    mockFetch({
      tag_name: 'latest',
      name: 'АТАКА ПРИШЕЛЬЦЕВ 9.9.9',
      body: 'заметки',
      published_at: '2026-01-01T00:00:00Z',
      assets: [{ name: 'app-release.apk', browser_download_url: 'https://example.com/app-release.apk' }]
    });
    const info = await checkForUpdate();
    expect('error' in info).toBe(false);
    if ('error' in info) return;
    expect(info.latest).toBe('9.9.9');
    expect(info.hasUpdate).toBe(true);
    expect(info.url).toBe('https://example.com/app-release.apk');
    expect(info.current).toBe(APP_VERSION);
  });

  it('не находит обновление, когда версия совпадает', async () => {
    mockFetch({ tag_name: `v${APP_VERSION}`, name: 'АТАКА ПРИШЕЛЬЦЕВ', assets: [] });
    const info = await checkForUpdate();
    if ('error' in info) throw new Error(info.error);
    expect(info.hasUpdate).toBe(false);
  });
});
