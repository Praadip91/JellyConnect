import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { fetchEpisodeSeries } from '../api/jellyfin/items';
import {
  fetchFirstPlay,
  fetchPlays,
  type PrPlay,
} from '../api/jellyfin/playbackReporting';
import { normalizeId } from '../domain/history';
import {
  groupSeries,
  summarize,
  type EpisodeSeries,
  type Period,
} from '../domain/stats';
import { useAuthStore } from '../stores/authStore';
import { useServerPlugins } from './useHistory';

/** Plafond de lignes lues pour une période (au-delà, l'écran signale que les chiffres sont partiels). */
export const STATS_ROW_LIMIT = 20_000;

interface StatsData {
  plays: PrPlay[];
  truncated: boolean;
  series: [string, EpisodeSeries][];
}

/** Statistiques d'une période, éventuellement limitées à un utilisateur (fiche utilisateur). */
export function useStats(period: Period, userId: string | null = null) {
  const client = useAuthStore(s => s.client);
  const plugins = useServerPlugins();
  const query = useQuery({
    queryKey: ['stats', client?.baseUrl, period.from, period.to, userId],
    enabled: !!client && plugins.playbackReporting === true,
    queryFn: async (): Promise<StatsData> => {
      const plays = await fetchPlays(client!, {
        from: period.from,
        to: period.to,
        userId,
        limit: STATS_ROW_LIMIT,
      });
      const episodeIds = plays
        .filter(p => p.itemType === 'Episode')
        .map(p => p.itemId);
      // Regroupement par série : si /Items échoue, repli sur le nom enregistré par le plugin.
      const series = await fetchEpisodeSeries(client!, episodeIds).catch(
        () => new Map<string, EpisodeSeries>(),
      );
      return {
        plays,
        truncated: plays.length >= STATS_ROW_LIMIT,
        series: [...series.entries()],
      };
    },
    staleTime: 60_000,
  });

  const result = useMemo(() => {
    if (!query.data) {
      return null;
    }
    const summary = summarize(query.data.plays);
    const seriesMap = new Map(query.data.series);
    return {
      plays: query.data.plays,
      truncated: query.data.truncated,
      summary,
      topSeries: groupSeries(summary.episodeItems, query.data.plays, seriesMap),
    };
  }, [query.data]);

  return {
    ...query,
    stats: result,
    prMissing: plugins.playbackReporting === false,
    pluginsLoading: plugins.isLoading,
  };
}

/** Première lecture enregistrée par Playback Reporting (début de l'historique disponible). */
export function useFirstPlay() {
  const client = useAuthStore(s => s.client);
  const plugins = useServerPlugins();
  return useQuery({
    queryKey: ['prFirst', client?.baseUrl],
    enabled: !!client && plugins.playbackReporting === true,
    queryFn: () => fetchFirstPlay(client!),
    staleTime: 10 * 60_000,
  });
}

/** Films et épisodes marqués « vus » par un utilisateur (UserData). */
export function usePlayedCounts(userId: string) {
  const client = useAuthStore(s => s.client);
  return useQuery({
    queryKey: ['playedCounts', client?.baseUrl, normalizeId(userId)],
    enabled: !!client,
    queryFn: async () => {
      const [movies, episodes] = await Promise.all([
        client!.countPlayed(userId, 'Movie'),
        client!.countPlayed(userId, 'Episode'),
      ]);
      return { movies, episodes };
    },
    staleTime: 5 * 60_000,
  });
}
