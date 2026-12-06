import {
  itemMetaFromDto,
  normalizeId,
  type ItemMeta,
} from '../../domain/history';
import type { EpisodeSeries } from '../../domain/stats';
import { progressKey } from './enhanced';
import type { JellyfinClient } from './client';

const CHUNK = 100;

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) {
    out.push(list.slice(i, i + size));
  }
  return out;
}

/** Exécute les tâches par petits groupes pour ménager le serveur (mini-PC). */
async function inBatches<T, R>(
  tasks: T[],
  size: number,
  run: (t: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  for (const group of chunks(tasks, size)) {
    out.push(...(await Promise.all(group.map(run))));
  }
  return out;
}

/**
 * Métadonnées et UserData de médias, par utilisateur (UserData dépend de l'utilisateur).
 * Renvoie des paires [progressKey(utilisateur, média), métadonnées] (sérialisables pour le cache).
 */
export async function fetchItemMetas(
  client: JellyfinClient,
  pairs: { userId: string; itemId: string }[],
): Promise<[string, ItemMeta][]> {
  const byUser = new Map<string, Set<string>>();
  for (const p of pairs) {
    const userId = normalizeId(p.userId);
    const set = byUser.get(userId) ?? new Set<string>();
    set.add(normalizeId(p.itemId));
    byUser.set(userId, set);
  }
  const tasks = [...byUser.entries()].flatMap(([userId, ids]) =>
    chunks([...ids], CHUNK).map(group => ({ userId, ids: group })),
  );
  const results = await inBatches(tasks, 3, async task => {
    const res = await client.getItemsByIds(task.ids, task.userId);
    return (res.Items ?? [])
      .map(itemMetaFromDto)
      .filter((m): m is ItemMeta => m !== null)
      .map(m => [progressKey(task.userId, m.itemId), m] as [string, ItemMeta]);
  });
  return results.flat();
}

// Les épisodes ne changent pas de série : cache pour toute la durée de l'application.
const seriesCache = new Map<string, EpisodeSeries | null>();

/** Série de chaque épisode (via /Items), mise en cache. Les épisodes supprimés sont absents. */
export async function fetchEpisodeSeries(
  client: JellyfinClient,
  episodeIds: string[],
): Promise<Map<string, EpisodeSeries>> {
  const ids = [...new Set(episodeIds.map(normalizeId))];
  const missing = ids.filter(id => !seriesCache.has(id));
  await inBatches(chunks(missing, CHUNK), 3, async group => {
    const res = await client.getItemsByIds(group);
    const found = new Set<string>();
    for (const item of res.Items ?? []) {
      if (!item.Id) {
        continue;
      }
      const id = normalizeId(item.Id);
      found.add(id);
      seriesCache.set(
        id,
        item.SeriesId
          ? {
              seriesId: normalizeId(item.SeriesId),
              seriesName: item.SeriesName ?? '?',
              posterItemId: normalizeId(item.SeriesId),
              posterTag: item.SeriesPrimaryImageTag ?? null,
            }
          : null,
      );
    }
    for (const id of group) {
      if (!found.has(id)) {
        seriesCache.set(id, null);
      }
    }
  });
  const out = new Map<string, EpisodeSeries>();
  for (const id of ids) {
    const s = seriesCache.get(id);
    if (s) {
      out.set(id, s);
    }
  }
  return out;
}
