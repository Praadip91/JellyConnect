import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { fetchEnhancedProgress, progressKey } from '../api/jellyfin/enhanced';
import { fetchItemMetas } from '../api/jellyfin/items';
import {
  fetchPlayCounts,
  fetchPlays,
  type PrPlay,
  type PrPlayCount,
} from '../api/jellyfin/playbackReporting';
import {
  collapseHistory,
  mergeHistory,
  normalizeId,
  type HistoryEntry,
  type ItemMeta,
} from '../domain/history';
import { detectPlugins } from '../domain/plugins';
import type { Period } from '../domain/stats';
import { monitor, monitorAvailable } from '../native/monitor';
import { useAuthStore } from '../stores/authStore';
import { usePlugins, useUsers } from './useServer';

export const HISTORY_PAGE_SIZE = 50;

interface HistoryPage {
  offset: number;
  plays: PrPlay[];
  counts: PrPlayCount[] | null;
  metas: [string, ItemMeta][];
}

/** Disponibilité des extensions serveur utilisées par l'historique et les statistiques. */
export function useServerPlugins() {
  const plugins = usePlugins();
  const detection = detectPlugins(plugins.data);
  const find = (key: 'playbackReporting' | 'jellyfinEnhanced') =>
    detection.known.find(d => d.plugin.key === key);
  return {
    isLoading: plugins.isLoading,
    playbackReporting: plugins.data
      ? find('playbackReporting')?.active ?? false
      : null,
    jellyfinEnhanced: plugins.data
      ? find('jellyfinEnhanced')?.active ?? false
      : null,
  };
}

/** Progression Jellyfin Enhanced (null si l'extension ou son flux d'activité est inactif). */
export function useEnhancedProgress(enabled: boolean) {
  const client = useAuthStore(s => s.client);
  return useQuery({
    queryKey: ['enhanced', client?.baseUrl],
    enabled: !!client && enabled,
    queryFn: () => fetchEnhancedProgress(client!),
    staleTime: 60_000,
  });
}

export function useUserNames(): Map<string, string> {
  const users = useUsers();
  return useMemo(() => {
    const map = new Map<string, string>();
    for (const u of users.data ?? []) {
      if (u.Id) {
        map.set(normalizeId(u.Id), u.Name ?? '?');
      }
    }
    return map;
  }, [users.data]);
}

export interface HistoryFilters {
  period: Period;
  userId: string | null;
  types: readonly string[];
}

/**
 * Historique d'une période : Playback Reporting page par page (50 lectures), enrichi par
 * le journal local, Jellyfin Enhanced et UserData, puis fusionné sans doublon.
 */
export function useHistory(filters: HistoryFilters) {
  const client = useAuthStore(s => s.client);
  const serverId = useAuthStore(s => s.config?.serverId);
  const plugins = useServerPlugins();
  const users = useUserNames();
  const enhanced = useEnhancedProgress(plugins.jellyfinEnhanced === true);
  const { period, userId, types } = filters;

  const journal = useQuery({
    queryKey: ['journal', 'range', serverId, period.from, period.to],
    enabled: !!serverId && monitorAvailable,
    queryFn: () =>
      monitor.listPlaybacksBetween(serverId as string, period.from, period.to),
    staleTime: 0,
  });

  const pr = useInfiniteQuery({
    queryKey: [
      'history',
      client?.baseUrl,
      period.from,
      period.to,
      userId,
      types.join(','),
    ],
    enabled: !!client && plugins.playbackReporting === true,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<HistoryPage> => {
      const plays = await fetchPlays(client!, {
        from: period.from,
        to: period.to,
        userId,
        types,
        limit: HISTORY_PAGE_SIZE,
        offset: pageParam,
      });
      const itemIds = [...new Set(plays.map(p => p.itemId))];
      const pairs = [
        ...new Map(
          plays.map(p => [
            progressKey(p.userId, p.itemId),
            { userId: p.userId, itemId: p.itemId },
          ]),
        ).values(),
      ];
      // Compléments facultatifs : en cas d'échec, le % se replie sur les sources suivantes.
      const [counts, metas] = await Promise.all([
        fetchPlayCounts(client!, itemIds).catch(() => null),
        fetchItemMetas(client!, pairs).catch(() => [] as [string, ItemMeta][]),
      ]);
      return { offset: pageParam, plays, counts, metas };
    },
    getNextPageParam: last =>
      last.plays.length < HISTORY_PAGE_SIZE
        ? undefined
        : last.offset + HISTORY_PAGE_SIZE,
    staleTime: 30_000,
  });

  const prState: 'loading' | 'ok' | 'missing' | 'error' =
    plugins.playbackReporting === false
      ? 'missing'
      : pr.isError
      ? 'error'
      : pr.data
      ? 'ok'
      : 'loading';

  const entries = useMemo<HistoryEntry[]>(() => {
    const pages = pr.data?.pages ?? [];
    const plays = pages.flatMap(p => p.plays);
    const counts = new Map<string, PrPlayCount>();
    let countsOk = pages.length > 0;
    for (const page of pages) {
      if (!page.counts) {
        countsOk = false;
      }
      for (const c of page.counts ?? []) {
        counts.set(progressKey(c.userId, c.itemId), c);
      }
    }
    const items = new Map<string, ItemMeta>(pages.flatMap(p => p.metas));
    const oldest = plays[plays.length - 1]?.ts;
    // Tant que des pages restent à charger, on ne montre du journal seul que ce qui est
    // plus récent que la plus ancienne ligne chargée (pas de trou dans l'ordre chronologique).
    const lowerBound =
      prState === 'ok' && pr.hasNextPage && oldest != null
        ? oldest
        : period.from;
    // Une seule ligne par utilisateur et par média (les séances restent visibles dans la fiche).
    return collapseHistory(
      mergeHistory({
        plays,
        journal: journal.data ?? [],
        counts: countsOk ? counts : null,
        enhanced: enhanced.data ?? null,
        items,
        users,
        lowerBound,
        upperBound: period.to,
        userId,
        types,
      }),
    );
  }, [
    pr.data,
    pr.hasNextPage,
    prState,
    journal.data,
    enhanced.data,
    users,
    period.from,
    period.to,
    userId,
    types,
  ]);

  return {
    entries,
    prState,
    enhancedActive: enhanced.data != null,
    isLoading:
      plugins.isLoading ||
      (prState === 'loading' && pr.isLoading) ||
      journal.isLoading,
    isRefetching: pr.isRefetching || journal.isRefetching,
    hasNextPage: pr.hasNextPage,
    isFetchingNextPage: pr.isFetchingNextPage,
    fetchNextPage: () => pr.fetchNextPage(),
    refetch: () =>
      Promise.all([
        plugins.playbackReporting ? pr.refetch() : null,
        serverId && monitorAvailable ? journal.refetch() : null,
        plugins.jellyfinEnhanced ? enhanced.refetch() : null,
      ]),
  };
}
