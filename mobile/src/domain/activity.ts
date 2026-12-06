import type {
  EventTypeCode,
  JournalEvent,
  JournalPlayback,
  PlaybackStatus,
} from '../native/monitor';
import { colors } from '../theme';
import type { IconName } from '../components/ui';

/** Titre principal : la série pour un épisode, sinon le titre du média. */
export function playbackTitle(
  p: Pick<JournalPlayback, 'seriesName' | 'title'>,
): string {
  return p.seriesName ?? p.title;
}

/** Sous-titre : « S1:E3 · Titre de l'épisode » pour un épisode, l'année pour un film. */
export function playbackSubtitle(
  p: Pick<JournalPlayback, 'seriesName' | 'episodeCode' | 'title' | 'year'>,
): string | null {
  if (p.seriesName) {
    return [p.episodeCode, p.title].filter(Boolean).join(' · ') || null;
  }
  return p.year != null ? String(p.year) : null;
}

/** Même seuil que le service natif (RESUMED_START_MIN_MS) : début repris depuis une position enregistrée. */
export const RESUMED_START_MIN_MS = 60_000;

export function isResumedStart(e: {
  type: string;
  positionMs: number | null;
}): boolean {
  return e.type === 'start' && (e.positionMs ?? 0) >= RESUMED_START_MIN_MS;
}

export function isOpen(status: PlaybackStatus): boolean {
  return status === 'playing' || status === 'paused';
}

export const STATUS_COLORS: Record<PlaybackStatus, string> = {
  playing: colors.playing,
  paused: colors.paused,
  finished: colors.completed,
  stopped: colors.stopped,
  unknown: colors.textMuted,
};

export const EVENT_ICONS: Record<EventTypeCode, IconName> = {
  start: 'play',
  pause: 'pause',
  resume: 'play-circle-outline',
  finish: 'check',
  stop: 'stop',
  unknown: 'help-circle-outline',
};

export const EVENT_COLORS: Record<EventTypeCode, string> = {
  start: colors.playing,
  pause: colors.paused,
  resume: colors.playing,
  finish: colors.completed,
  stop: colors.stopped,
  unknown: colors.textMuted,
};

/**
 * Temps de lecture effectif (pauses exclues), calculé à partir de la chronologie du journal.
 * Une lecture encore ouverte est comptée jusqu'à « now ».
 */
export function watchedMs(
  playback: Pick<JournalPlayback, 'startedAt' | 'endedAt' | 'status'>,
  events: JournalEvent[],
  now: number = Date.now(),
): number {
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  let total = 0;
  let playingSince: number | null = null;
  for (const e of sorted) {
    switch (e.type) {
      case 'start':
      case 'resume':
        if (playingSince == null) {
          playingSince =
            e.type === 'start' ? Math.min(e.at, playback.startedAt) : e.at;
        }
        break;
      case 'pause':
      case 'finish':
      case 'stop':
      case 'unknown':
        if (playingSince != null) {
          total += Math.max(0, e.at - playingSince);
          playingSince = null;
        }
        break;
    }
  }
  if (playingSince != null && isOpen(playback.status)) {
    total += Math.max(0, now - playingSince);
  }
  return total;
}

/** Durée totale de la séance (début → fin, pauses comprises). */
export function sessionSpanMs(
  p: Pick<JournalPlayback, 'startedAt' | 'endedAt' | 'lastSeenAt' | 'status'>,
  now: number = Date.now(),
): number {
  const end = p.endedAt ?? (isOpen(p.status) ? now : p.lastSeenAt);
  return Math.max(0, end - p.startedAt);
}

/** Libellé de jour pour regrouper le journal : « Aujourd'hui », « Hier » ou la date. */
export function dayKey(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface DaySection<T> {
  key: string;
  timestamp: number;
  data: T[];
}

/** Regroupe des lectures (déjà triées par début décroissant) par jour de début. */
export function groupByDay<T extends { startedAt: number }>(
  items: T[],
): DaySection<T>[] {
  const sections: DaySection<T>[] = [];
  for (const item of items) {
    const key = dayKey(item.startedAt);
    const last = sections[sections.length - 1];
    if (last && last.key === key) {
      last.data.push(item);
    } else {
      sections.push({ key, timestamp: item.startedAt, data: [item] });
    }
  }
  return sections;
}

/** Extrait l'identifiant de lecture d'un lien « jellyconnect://activity/<uid> ». */
export function parseActivityLink(
  url: string | null | undefined,
): string | null {
  if (!url) {
    return null;
  }
  const match = /^jellyconnect:\/\/activity\/([^/?#]+)/.exec(url);
  if (!match) {
    return null;
  }
  try {
    return match[1] ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}
