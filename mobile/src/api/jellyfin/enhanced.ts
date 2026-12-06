import { JellyfinError, type JellyfinClient } from './client';

/**
 * Jellyfin Enhanced : une entrée « Watched » par (utilisateur, média) avec la progression
 * maximale jamais atteinte et l'indicateur « vu jusqu'au bout au moins une fois ».
 */
export interface EnhancedProgress {
  /** 0 à 100. */
  progress: number;
  completed: boolean;
  /** Date de l'activité (ms epoch) si connue. */
  at: number | null;
}

/** Clé « utilisateur|média » (identifiants au format N). */
export const progressKey = (userId: string, itemId: string) =>
  `${userId.replace(/-/g, '').toLowerCase()}|${itemId
    .replace(/-/g, '')
    .toLowerCase()}`;

function field(obj: unknown, name: string): unknown {
  if (!obj || typeof obj !== 'object') {
    return undefined;
  }
  const rec = obj as Record<string, unknown>;
  const key = Object.keys(rec).find(
    k => k.toLowerCase() === name.toLowerCase(),
  );
  return key !== undefined ? rec[key] : undefined;
}

const str = (v: unknown): string | null =>
  typeof v === 'string' && v.length > 0 ? v : null;

function parseTimestamp(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return v < 1e12 ? v * 1000 : v;
  }
  if (typeof v === 'string') {
    const n = Date.parse(v);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

/** Analyse la réponse de GET /JellyfinEnhanced/activity (casse des propriétés indifférente). */
export function parseEnhancedActivity(
  raw: unknown,
): Map<string, EnhancedProgress> {
  const map = new Map<string, EnhancedProgress>();
  const items = Array.isArray(raw) ? raw : field(raw, 'items');
  if (!Array.isArray(items)) {
    return map;
  }
  for (const entry of items) {
    const type = str(field(entry, 'activityType'));
    if (type && type.toLowerCase() !== 'watched') {
      continue;
    }
    const userId = str(field(entry, 'userId'));
    const itemId =
      str(field(field(entry, 'item'), 'id')) ?? str(field(entry, 'itemId'));
    if (!userId || !itemId) {
      continue;
    }
    const rawProgress = field(entry, 'progress');
    const progress =
      typeof rawProgress === 'number' && Number.isFinite(rawProgress)
        ? rawProgress
        : 0;
    const completed = field(entry, 'completed') === true;
    const key = progressKey(userId, itemId);
    const value: EnhancedProgress = {
      progress: Math.round(
        Math.min(1, Math.max(0, progress <= 1 ? progress : progress / 100)) *
          100,
      ),
      completed,
      at: parseTimestamp(
        field(entry, 'timestamp') ?? field(entry, 'occurredAt'),
      ),
    };
    const prev = map.get(key);
    map.set(
      key,
      prev
        ? {
            progress: Math.max(prev.progress, value.progress),
            completed: prev.completed || value.completed,
            at: Math.max(prev.at ?? 0, value.at ?? 0) || null,
          }
        : value,
    );
  }
  return map;
}

/** null si l'extension n'est pas installée ou si son flux d'activité est désactivé. */
export async function fetchEnhancedProgress(
  client: JellyfinClient,
): Promise<Map<string, EnhancedProgress> | null> {
  try {
    return parseEnhancedActivity(await client.getEnhancedActivity(200));
  } catch (e) {
    if (
      e instanceof JellyfinError &&
      (e.kind === 'notFound' || e.kind === 'forbidden')
    ) {
      return null;
    }
    throw e;
  }
}
