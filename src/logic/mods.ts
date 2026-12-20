/** JSON-моды: проверка файлов и подключение поверх базового реестра. */
import { registry, type ModFile, type Registry } from './registry';

export interface ModIssue {
  file: string;
  message: string;
}

export interface ModLoadResult {
  registry: Registry;
  names: string[];
  issues: ModIssue[];
}

const ID = /^[a-z0-9_-]{2,40}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const LIST_KEYS = ['weapons', 'armor', 'items', 'aliens', 'research', 'ships'] as const;

/** Обязательные числовые поля новых записей: без них запись ломает баланс и расчёты боя. */
const REQUIRED: Record<(typeof LIST_KEYS)[number], string[]> = {
  weapons: ['damage', 'aim', 'tuShot', 'tuSnap', 'range', 'ammo'],
  armor: ['armor'],
  items: [],
  aliens: ['hp', 'aim', 'reaction', 'armor'],
  research: ['cost'],
  ships: ['speed', 'accel', 'fuel']
};

/**
 * Разбирает один файл мода. Файл либо принимается целиком, либо отклоняется:
 * частично применённый мод оставляет реестр в непредсказуемом состоянии.
 */
export function parseMod(
  raw: unknown,
  file = 'mod.json',
  knownIds: Set<string> = new Set()
): { mod: ModFile | null; issues: ModIssue[] } {
  const issues: ModIssue[] = [];

  if (!isRecord(raw)) return { mod: null, issues: [{ file, message: 'ожидался JSON-объект' }] };

  if (raw.name !== undefined && typeof raw.name !== 'string') {
    return { mod: null, issues: [{ file, message: 'поле "name" должно быть строкой' }] };
  }

  for (const key of LIST_KEYS) {
    const list = raw[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) return { mod: null, issues: [{ file, message: `поле "${key}" должно быть массивом` }] };
    for (const [index, entry] of list.entries()) {
      const where = `${key}[${index}]`;
      if (!isRecord(entry)) return { mod: null, issues: [{ file, message: `${where}: ожидался объект` }] };
      if (typeof entry.id !== 'string' || !ID.test(entry.id)) {
        return {
          mod: null,
          issues: [{ file, message: `${where}: id должен состоять из строчных латинских букв, цифр, "_" или "-"` }]
        };
      }
      // Правка существующей записи может быть частичной: обязательны только новые записи.
      if (knownIds.has(`${key}:${entry.id}`)) continue;
      for (const field of REQUIRED[key]) {
        if (!isNumber(entry[field])) {
          return { mod: null, issues: [{ file, message: `${where} (${entry.id}): поле "${field}" должно быть числом` }] };
        }
      }
      if (key === 'aliens' && typeof entry.weaponId !== 'string') {
        return { mod: null, issues: [{ file, message: `${where} (${entry.id}): нужен weaponId` }] };
      }
    }
  }

  const hasContent = LIST_KEYS.some((key) => Array.isArray(raw[key]) && raw[key].length > 0);
  if (!hasContent) return { mod: null, issues: [{ file, message: 'мод не содержит ни одной записи' }] };

  return { mod: raw as ModFile, issues };
}

/** Проверяет ссылки уже применённого мода: оружие пришельцев и темы исследований должны существовать. */
export function validateModLinks(registryValue: Registry): ModIssue[] {
  const issues: ModIssue[] = [];
  for (const alien of registryValue.aliens) {
    if (!registryValue.weapons.some((weapon) => weapon.id === alien.weaponId)) {
      issues.push({ file: 'mod', message: `пришелец ${alien.id} ссылается на неизвестное оружие ${alien.weaponId}` });
    }
  }
  for (const node of registryValue.research) {
    for (const requirement of node.requires ?? []) {
      if (!registryValue.research.some((item) => item.id === requirement)) {
        issues.push({ file: 'mod', message: `тема ${node.id} требует неизвестную тему ${requirement}` });
      }
    }
  }
  return issues;
}

/** Применяет файлы по порядку; отклонённые файлы не влияют на реестр. */
export function loadModFiles(files: { file: string; data: unknown }[]): ModLoadResult {
  const accepted: ModFile[] = [];
  const names: string[] = [];
  const issues: ModIssue[] = [];

  const current = registry.get();
  const knownIds = new Set<string>(
    LIST_KEYS.flatMap((key) => current[key].map((item) => `${key}:${item.id}`))
  );
  for (const entry of files) {
    const parsed = parseMod(entry.data, entry.file, knownIds);
    if (!parsed.mod) {
      issues.push(...parsed.issues);
      continue;
    }
    accepted.push(parsed.mod);
    names.push(parsed.mod.name ?? entry.file);
  }

  const next = registry.loadMods(accepted);
  const linkIssues = validateModLinks(next);
  if (linkIssues.length) {
    // Битые ссылки опаснее, чем потеря мода: возвращаем базовый реестр.
    issues.push(...linkIssues);
    registry.reset();
    return { registry: registry.get(), names: [], issues };
  }
  return { registry: next, names, issues };
}

export function parseModIndex(raw: unknown): string[] {
  if (!isRecord(raw) || !Array.isArray(raw.mods)) return [];
  return raw.mods.filter((item): item is string => typeof item === 'string' && item.endsWith('.json')).slice(0, 20);
}

const fetchJson = async (url: string): Promise<unknown> => {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

/**
 * Загружает моды из папки `mods`: `index.json` перечисляет файлы.
 * Ошибка сети не критична — игра продолжает работать на базовом контенте.
 */
export async function fetchMods(indexUrl = 'mods/index.json'): Promise<ModLoadResult> {
  const issues: ModIssue[] = [];
  let list: string[] = [];
  try {
    list = parseModIndex(await fetchJson(indexUrl));
  } catch (error) {
    return { registry: registry.get(), names: [], issues: [{ file: indexUrl, message: (error as Error).message }] };
  }

  const files: { file: string; data: unknown }[] = [];
  for (const relative of list) {
    try {
      files.push({ file: relative, data: await fetchJson(relative) });
    } catch (error) {
      issues.push({ file: relative, message: (error as Error).message });
    }
  }

  const result = loadModFiles(files);
  return { ...result, issues: [...issues, ...result.issues] };
}

