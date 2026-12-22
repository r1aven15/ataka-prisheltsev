/** Проверка обновлений через GitHub Releases: работает и в браузере, и в APK. */

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.0.0';
export const RELEASES_API = 'https://api.github.com/repos/r1aven15/ataka-prisheltsev/releases/latest';
export const APK_URL = 'https://github.com/r1aven15/ataka-prisheltsev/releases/latest/download/app-release.apk';
/** Зеркало на GitHub Pages: без редиректов на CDN релизов, качается заметно стабильнее. */
export const APK_MIRROR_URL = 'https://r1aven15.github.io/ataka-prisheltsev/download/app-release.apk';
/**
 * Прямая витрина обновлений: отдаёт version.json и APK с заголовком attachment.
 * Отдельный origin нужен, чтобы service worker игры не перехватывал ссылку на APK
 * и не открывал вместо скачивания саму игру.
 */
export const UPDATE_FEED_URL = 'https://work-2-wpaviephpfmxnint.prod-runtime.all-hands.dev/version.json';
export const APK_DIRECT_URL = 'https://work-2-wpaviephpfmxnint.prod-runtime.all-hands.dev/app-release.apk';

interface UpdateFeed {
  version?: string;
  url?: string;
  notes?: string;
  publishedAt?: string;
}

/** Витрина обновлений: быстрее и надёжнее GitHub API, работает и внутри APK. */
async function fromFeed(): Promise<UpdateInfo | null> {
  try {
    const response = await fetch(UPDATE_FEED_URL, { cache: 'no-store' });
    if (!response.ok) return null;
    const data = (await response.json()) as UpdateFeed;
    const latest = (data.version ?? '').replace(/^v/i, '');
    if (!latest) return null;
    return {
      current: APP_VERSION,
      latest,
      hasUpdate: compareVersions(latest, APP_VERSION) > 0,
      url: data.url ?? APK_DIRECT_URL,
      notes: data.notes ?? '',
      publishedAt: data.publishedAt ?? ''
    };
  } catch {
    return null;
  }
}

export interface UpdateInfo {
  current: string;
  latest: string;
  hasUpdate: boolean;
  url: string;
  notes: string;
  publishedAt: string;
}

/** Сравнивает версии вида «1.2.0» и «v1.3». */
export function compareVersions(a: string, b: string): number {
  const parse = (value: string) =>
    value
      .replace(/^v/i, '')
      .split(/[.\-+]/)
      .map((part) => Number.parseInt(part, 10))
      .map((n) => (Number.isFinite(n) ? n : 0));
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/** Запрашивает последний релиз. Возвращает текст ошибки вместо исключения. */
export async function checkForUpdate(): Promise<UpdateInfo | { error: string }> {
  // GitHub Releases — основной канал: релиз живёт постоянно, а витрина стенда может исчезнуть.
  try {
    const response = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (response.ok) {
      const data = (await response.json()) as { tag_name?: string; name?: string; body?: string; published_at?: string; assets?: { name: string; browser_download_url: string }[] };
      // Тег релиза может быть «latest» — тогда номер берём из названия («АТАКА ПРИШЕЛЬЦЕВ 1.3.0»).
      const tag = (data.tag_name ?? '').replace(/^v/i, '');
      const latest = /^\d/.test(tag) ? tag : (/(\d+\.\d+(?:\.\d+)?)/.exec(data.name ?? '')?.[1] ?? '');
      if (latest) {
        const asset = data.assets?.find((a) => a.name === 'app-release.apk') ?? data.assets?.find((a) => a.name.endsWith('.apk'));
        return {
          current: APP_VERSION,
          latest,
          hasUpdate: compareVersions(latest, APP_VERSION) > 0,
          url: asset?.browser_download_url ?? APK_MIRROR_URL,
          notes: (data.body ?? '').split('\n').slice(0, 6).join('\n'),
          publishedAt: data.published_at ?? ''
        };
      }
    }
  } catch {
    // Сеть недоступна — пробуем витрину стенда.
  }
  const feed = await fromFeed();
  if (feed) return feed;
  return { error: 'Не удалось проверить обновления. Проверьте интернет и повторите.' };
}

/** Открывает ссылку во внешнем браузере (в APK — через системный интент). */
export function openExternal(url: string): void {
  const win = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (win.Capacitor?.isNativePlatform?.()) {
    window.open(url, '_system');
    return;
  }
  window.open(url, '_blank', 'noopener');
}
