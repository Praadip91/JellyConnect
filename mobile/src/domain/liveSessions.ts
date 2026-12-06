import type { PlayMethod, SessionInfoDto } from '../api/jellyfin/types';
import { parseDate, percent, ticksToMs } from '../utils/format';

/** Lecture en cours, prête à l'affichage (aucune donnée inventée : null si inconnue). */
export interface LiveSession {
  sessionId: string;
  userId: string | null;
  userName: string;
  userImageTag: string | null;
  client: string;
  deviceName: string;
  remoteAddress: string | null;
  itemId: string;
  itemType: string;
  title: string; // titre du film / de l'épisode
  subtitle: string | null; // « Série — S1:E27 », artiste…
  year: number | null;
  /** Élément dont on affiche l'affiche (la série pour un épisode). */
  posterItemId: string;
  posterTag: string | null;
  isPaused: boolean;
  positionMs: number | null;
  durationMs: number | null;
  /** Horodatage local (Date.now()) de la mesure de position, pour extrapoler. */
  observedAt: number;
  playMethod: PlayMethod | null;
  transcode: {
    videoCodec: string | null;
    audioCodec: string | null;
    container: string | null;
    bitrate: number | null;
    hardware: string | null;
    reasons: string[];
    isVideoDirect: boolean | null;
    isAudioDirect: boolean | null;
  } | null;
  lastPausedAt: Date | null;
}

export function formatEpisodeCode(
  season?: number | null,
  episode?: number | null,
): string | null {
  if (season == null && episode == null) {
    return null;
  }
  const s = season != null ? `S${season}` : '';
  const e = episode != null ? `E${episode}` : '';
  return s && e ? `${s}:${e}` : s || e;
}

/**
 * Convertit les sessions Jellyfin en lectures en cours.
 * Ignore les sessions sans média et la session de Jellyconnect elle-même.
 */
export function toLiveSessions(
  sessions: SessionInfoDto[] | null | undefined,
  options: { ownDeviceId?: string; now?: number } = {},
): LiveSession[] {
  const now = options.now ?? Date.now();
  const result: LiveSession[] = [];
  for (const s of sessions ?? []) {
    const item = s.NowPlayingItem;
    if (!s.Id || !item?.Id) {
      continue;
    }
    if (options.ownDeviceId && s.DeviceId === options.ownDeviceId) {
      continue;
    }
    const isEpisode = item.Type === 'Episode';
    const isAudio = item.Type === 'Audio';
    const episodeCode = formatEpisodeCode(
      item.ParentIndexNumber,
      item.IndexNumber,
    );

    let subtitle: string | null = null;
    if (isEpisode) {
      subtitle =
        [item.SeriesName, episodeCode].filter(Boolean).join(' — ') || null;
    } else if (isAudio) {
      subtitle =
        [item.AlbumArtist, item.Album].filter(Boolean).join(' — ') || null;
    } else if (item.ChannelName) {
      subtitle = item.ChannelName;
    }

    const useSeriesPoster =
      isEpisode && !!item.SeriesId && !!item.SeriesPrimaryImageTag;
    const ti = s.TranscodingInfo;
    const playMethod = s.PlayState?.PlayMethod ?? null;

    result.push({
      sessionId: s.Id,
      userId: s.UserId ?? null,
      userName: s.UserName ?? '—',
      userImageTag: s.UserPrimaryImageTag ?? null,
      client: s.Client ?? '—',
      deviceName: s.DeviceName ?? '—',
      remoteAddress: s.RemoteEndPoint ?? null,
      itemId: item.Id,
      itemType: item.Type ?? 'Unknown',
      title: item.Name ?? '—',
      subtitle,
      year: item.ProductionYear ?? null,
      posterItemId: useSeriesPoster ? (item.SeriesId as string) : item.Id,
      posterTag: useSeriesPoster
        ? item.SeriesPrimaryImageTag ?? null
        : item.ImageTags?.Primary ?? null,
      isPaused: s.PlayState?.IsPaused === true,
      positionMs: ticksToMs(s.PlayState?.PositionTicks),
      durationMs: ticksToMs(item.RunTimeTicks),
      observedAt: now,
      playMethod,
      transcode:
        playMethod === 'Transcode' && ti
          ? {
              videoCodec: ti.VideoCodec ?? null,
              audioCodec: ti.AudioCodec ?? null,
              container: ti.Container ?? null,
              bitrate: ti.Bitrate ?? null,
              hardware:
                ti.HardwareAccelerationType &&
                ti.HardwareAccelerationType !== 'none'
                  ? ti.HardwareAccelerationType
                  : null,
              reasons: ti.TranscodeReasons ?? [],
              isVideoDirect: ti.IsVideoDirect ?? null,
              isAudioDirect: ti.IsAudioDirect ?? null,
            }
          : null,
      lastPausedAt: parseDate(s.LastPausedDate),
    });
  }
  // Lectures actives d'abord, puis par utilisateur.
  return result.sort(
    (a, b) =>
      Number(a.isPaused) - Number(b.isPaused) ||
      a.userName.localeCompare(b.userName, 'fr'),
  );
}

/**
 * Position estimée à l'instant « now » : avance en temps réel si la lecture
 * n'est pas en pause, sans jamais dépasser la durée totale.
 */
export function extrapolatePositionMs(
  session: Pick<
    LiveSession,
    'positionMs' | 'durationMs' | 'isPaused' | 'observedAt'
  >,
  now: number,
): number | null {
  if (session.positionMs == null) {
    return null;
  }
  if (session.isPaused) {
    return session.positionMs;
  }
  const elapsed = Math.max(0, now - session.observedAt);
  const pos = session.positionMs + elapsed;
  return session.durationMs != null ? Math.min(pos, session.durationMs) : pos;
}

export function progressPercent(
  session: Pick<
    LiveSession,
    'positionMs' | 'durationMs' | 'isPaused' | 'observedAt'
  >,
  now: number,
): number | null {
  return percent(extrapolatePositionMs(session, now), session.durationMs);
}

export interface LiveCounters {
  total: number;
  playing: number;
  paused: number;
  transcode: number;
  directStream: number;
  directPlay: number;
}

export function countSessions(list: LiveSession[]): LiveCounters {
  const c: LiveCounters = {
    total: list.length,
    playing: 0,
    paused: 0,
    transcode: 0,
    directStream: 0,
    directPlay: 0,
  };
  for (const s of list) {
    if (s.isPaused) {
      c.paused++;
    } else {
      c.playing++;
    }
    if (s.playMethod === 'Transcode') {
      c.transcode++;
    } else if (s.playMethod === 'DirectStream') {
      c.directStream++;
    } else if (s.playMethod === 'DirectPlay') {
      c.directPlay++;
    }
  }
  return c;
}
