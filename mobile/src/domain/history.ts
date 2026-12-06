import { progressKey, type EnhancedProgress } from '../api/jellyfin/enhanced';
import type { PrPlay, PrPlayCount } from '../api/jellyfin/playbackReporting';
import type { BaseItemDto } from '../api/jellyfin/types';
import type { JournalPlayback } from '../native/monitor';
import { colors } from '../theme';

/**
 * Historique : fusion de Playback Reporting (une ligne par lecture, côté serveur), du journal
 * local (positions, pauses, état final) et des données Jellyfin (UserData, Jellyfin Enhanced).
 * Conception §5. Fonctions pures, testées dans __tests__/history.test.ts.
 */

export type HistoryStatus =
  | 'playing'
  | 'paused'
  | 'finished'
  | 'stopped'
  | 'interrupted'
  | 'unknown';
export const HISTORY_STATUSES: HistoryStatus[] = [
  'playing',
  'paused',
  'finished',
  'stopped',
  'interrupted',
  'unknown',
];

/** Origine du pourcentage affiché (§5.2). */
export type PercentSource = 'journal' | 'enhanced' | 'userdata' | 'estimated';

export const HISTORY_STATUS_COLORS: Record<HistoryStatus, string> = {
  playing: colors.playing,
  paused: colors.paused,
  finished: colors.completed,
  stopped: colors.stopped,
  interrupted: colors.transcode,
  unknown: colors.textMuted,
};

/** Métadonnées d'un média, éventuellement avec l'état de lecture d'un utilisateur. */
export interface ItemMeta {
  itemId: string;
  itemType: string;
  name: string;
  seriesName: string | null;
  seriesId: string | null;
  episodeCode: string | null;
  year: number | null;
  runtimeMs: number | null;
  posterItemId: string;
  posterTag: string | null;
  played: boolean | null;
  playedPercentage: number | null;
}

/** Une lecture de l'historique (objet sérialisable : passé tel quel à la fiche détaillée). */
export interface HistoryEntry {
  key: string;
  startedAt: number;
  userId: string;
  userName: string;
  itemId: string;
  itemType: string;
  title: string;
  seriesName: string | null;
  seriesId: string | null;
  episodeCode: string | null;
  year: number | null;
  posterItemId: string;
  posterTag: string | null;
  runtimeMs: number | null;
  /** Durée regardée hors pauses (Playback Reporting), en secondes. */
  watchedSec: number | null;
  client: string | null;
  deviceName: string | null;
  playMethod: string | null;
  percent: number | null;
  percentSource: PercentSource | null;
  status: HistoryStatus;
  journalUid: string | null;
  inPlaybackReporting: boolean;
  /** Mesure serveur Jellyfin Enhanced pour ce média et cet utilisateur (toutes lectures confondues). */
  enhanced: EnhancedProgress | null;
  /** Nombre de lectures de ce média par cet utilisateur dans Playback Reporting. */
  playCount: number | null;
  /**
   * Séances regroupées dans cette ligne (même utilisateur, même média), de la plus récente
   * à la plus ancienne. Renseigné par [collapseHistory] ; absent sur une lecture brute.
   */
  sessions?: HistorySession[];
}

/** Une séance d'une ligne regroupée de l'historique. */
export interface HistorySession {
  key: string;
  startedAt: number;
  percent: number | null;
  percentSource: PercentSource | null;
  status: HistoryStatus;
  watchedSec: number | null;
  deviceName: string | null;
  client: string | null;
  journalUid: string | null;
}

export const normalizeId = (id: string) => id.replace(/-/g, '').toLowerCase();

/** « Série - s01e02 - Titre » (nom enregistré par Playback Reporting pour un épisode). */
export function parsePrItemName(name: string): {
  seriesName: string | null;
  episodeCode: string | null;
  title: string;
} {
  const m = /^(.*) - s(\d+)e(\d+) - (.*)$/i.exec(name);
  if (m && m[1] && m[2] && m[3]) {
    return {
      seriesName: m[1],
      episodeCode: `S${Number(m[2])}:E${Number(m[3])}`,
      title: m[4] ?? '',
    };
  }
  return { seriesName: null, episodeCode: null, title: name };
}

export function itemMetaFromDto(item: BaseItemDto): ItemMeta | null {
  if (!item.Id) {
    return null;
  }
  const id = normalizeId(item.Id);
  const isEpisode = item.Type === 'Episode';
  const seriesId = item.SeriesId ? normalizeId(item.SeriesId) : null;
  const useSeriesPoster =
    isEpisode && seriesId != null && !!item.SeriesPrimaryImageTag;
  const code =
    isEpisode && item.ParentIndexNumber != null && item.IndexNumber != null
      ? `S${item.ParentIndexNumber}:E${item.IndexNumber}`
      : null;
  return {
    itemId: id,
    itemType: item.Type ?? '',
    name: item.Name ?? '',
    seriesName: item.SeriesName ?? null,
    seriesId,
    episodeCode: code,
    year: item.ProductionYear ?? null,
    runtimeMs: item.RunTimeTicks
      ? Math.round(item.RunTimeTicks / 10_000)
      : null,
    posterItemId: useSeriesPoster && seriesId ? seriesId : id,
    posterTag: useSeriesPoster
      ? item.SeriesPrimaryImageTag ?? null
      : item.ImageTags?.Primary ?? null,
    played: item.UserData ? item.UserData.Played ?? false : null,
    playedPercentage: item.UserData?.PlayedPercentage ?? null,
  };
}

/** État affiché d'une lecture du journal (§5.3 : terminé / arrêté / interrompu / inconnu). */
export function journalStatus(
  p: Pick<JournalPlayback, 'status' | 'closeReason'>,
): HistoryStatus {
  switch (p.status) {
    case 'playing':
    case 'paused':
    case 'finished':
      return p.status;
    case 'stopped':
      return p.closeReason === 'disappeared' ? 'interrupted' : 'stopped';
    default:
      return 'unknown';
  }
}

/** Tolérance de rapprochement entre une ligne Playback Reporting et le journal (§5.2). */
export const MATCH_TOLERANCE_MS = 2 * 60_000;

function matchDelta(play: PrPlay, j: JournalPlayback): number | null {
  const delta = Math.abs(play.ts - j.startedAt);
  if (delta <= MATCH_TOLERANCE_MS) {
    return delta;
  }
  // Début estimé (lecture déjà en cours quand la surveillance a démarré) : le vrai début
  // peut précéder startedAt de beaucoup : on accepte une ligne commencée jusqu'à 6 h plus tôt.
  if (
    !j.startObserved &&
    play.ts < j.startedAt &&
    play.ts >= j.startedAt - 6 * 3600_000
  ) {
    return delta;
  }
  return null;
}

export interface MergeInput {
  plays: PrPlay[];
  journal: JournalPlayback[];
  /** Comptes par progressKey(utilisateur, média) ; absent si la requête a échoué. */
  counts: Map<string, PrPlayCount> | null;
  enhanced: Map<string, EnhancedProgress> | null;
  /** Métadonnées par progressKey(utilisateur, média) (UserData propre à l'utilisateur). */
  items: Map<string, ItemMeta>;
  users: Map<string, string>;
  /** Lectures du journal retenues seules : début dans [lowerBound, upperBound[. */
  lowerBound: number;
  upperBound: number;
  /** Filtres appliqués aussi aux lectures présentes seulement dans le journal. */
  userId?: string | null;
  types?: readonly string[];
}

interface PercentResult {
  percent: number | null;
  source: PercentSource | null;
}

function clampPct(v: number): number {
  return Math.round(Math.min(100, Math.max(0, v)));
}

/** Pourcentage d'une lecture selon l'ordre de priorité de la conception (§5.2). */
export function computePercent(
  play: PrPlay | null,
  journal: JournalPlayback | null,
  count: PrPlayCount | null | undefined,
  enhanced: EnhancedProgress | null | undefined,
  meta: ItemMeta | null | undefined,
): PercentResult {
  if (journal?.maxPercent != null) {
    return { percent: clampPct(journal.maxPercent), source: 'journal' };
  }
  if (play && count) {
    if (count.count === 1 && enhanced) {
      return {
        percent: enhanced.completed ? 100 : clampPct(enhanced.progress),
        source: 'enhanced',
      };
    }
    const isLatest = Math.abs(count.lastTs - play.ts) < 1000;
    if (isLatest && meta && meta.played != null) {
      if (meta.played) {
        return { percent: 100, source: 'userdata' };
      }
      if (meta.playedPercentage != null && meta.playedPercentage > 0) {
        return { percent: clampPct(meta.playedPercentage), source: 'userdata' };
      }
    }
  }
  const runtimeMs = journal?.runtimeMs ?? meta?.runtimeMs ?? null;
  if (play && runtimeMs && runtimeMs > 0) {
    return {
      percent: clampPct((play.playDuration * 1000 * 100) / runtimeMs),
      source: 'estimated',
    };
  }
  return { percent: null, source: null };
}

function prOnlyStatus(p: PercentResult): HistoryStatus {
  return p.percent === 100 && p.source !== 'estimated' ? 'finished' : 'unknown';
}

/** Fusionne les sources en une liste de lectures sans doublon, de la plus récente à la plus ancienne. */
export function mergeHistory(input: MergeInput): HistoryEntry[] {
  const journalByKey = new Map<string, JournalPlayback[]>();
  for (const j of input.journal) {
    const key = progressKey(j.userId, j.itemId);
    const list = journalByKey.get(key) ?? [];
    list.push(j);
    journalByKey.set(key, list);
  }
  const matched = new Set<string>();
  const entries: HistoryEntry[] = [];

  for (const play of input.plays) {
    const key = progressKey(play.userId, play.itemId);
    let best: JournalPlayback | null = null;
    let bestDelta = Infinity;
    for (const j of journalByKey.get(key) ?? []) {
      if (matched.has(j.uid)) {
        continue;
      }
      const d = matchDelta(play, j);
      if (d != null && d < bestDelta) {
        best = j;
        bestDelta = d;
      }
    }
    if (best) {
      matched.add(best.uid);
    }
    const meta = input.items.get(key);
    const count = input.counts?.get(key);
    const enhanced = input.enhanced?.get(key) ?? null;
    const pct = computePercent(play, best, count, enhanced, meta);
    const parsed = parsePrItemName(play.itemName);
    entries.push({
      key: `pr:${play.ts}:${key}`,
      startedAt: best?.startedAt ?? play.ts,
      userId: normalizeId(play.userId),
      userName:
        best?.userName ?? input.users.get(normalizeId(play.userId)) ?? '?',
      itemId: normalizeId(play.itemId),
      itemType: play.itemType || meta?.itemType || '',
      title: best?.title ?? (meta?.name || parsed.title),
      seriesName: best?.seriesName ?? meta?.seriesName ?? parsed.seriesName,
      seriesId: meta?.seriesId ?? null,
      episodeCode: best?.episodeCode ?? meta?.episodeCode ?? parsed.episodeCode,
      year: best?.year ?? meta?.year ?? null,
      posterItemId:
        best?.posterItemId ?? meta?.posterItemId ?? normalizeId(play.itemId),
      posterTag: best?.posterTag ?? meta?.posterTag ?? null,
      runtimeMs: best?.runtimeMs ?? meta?.runtimeMs ?? null,
      watchedSec: play.playDuration,
      client: best?.client ?? play.clientName,
      deviceName: best?.deviceName ?? play.deviceName,
      playMethod: play.playbackMethod ?? best?.playMethod ?? null,
      percent: pct.percent,
      percentSource: pct.source,
      status: best ? journalStatus(best) : prOnlyStatus(pct),
      journalUid: best?.uid ?? null,
      inPlaybackReporting: true,
      enhanced,
      playCount: count?.count ?? null,
    });
  }

  // Lectures absentes de Playback Reporting (moins de ~20 s, plugin absent, ligne pas encore écrite).
  const userFilter = input.userId ? normalizeId(input.userId) : null;
  for (const j of input.journal) {
    if (
      matched.has(j.uid) ||
      j.startedAt < input.lowerBound ||
      j.startedAt >= input.upperBound
    ) {
      continue;
    }
    if (userFilter && normalizeId(j.userId) !== userFilter) {
      continue;
    }
    if (input.types && !input.types.includes(j.itemType)) {
      continue;
    }
    const key = progressKey(j.userId, j.itemId);
    const meta = input.items.get(key);
    const pct = computePercent(null, j, null, null, meta);
    entries.push({
      key: `j:${j.uid}`,
      startedAt: j.startedAt,
      userId: normalizeId(j.userId),
      userName: j.userName,
      itemId: normalizeId(j.itemId),
      itemType: j.itemType,
      title: j.title,
      seriesName: j.seriesName,
      seriesId: meta?.seriesId ?? null,
      episodeCode: j.episodeCode,
      year: j.year,
      posterItemId: j.posterItemId,
      posterTag: j.posterTag,
      runtimeMs: j.runtimeMs,
      watchedSec: null,
      client: j.client,
      deviceName: j.deviceName,
      playMethod: j.playMethod,
      percent: pct.percent,
      percentSource: pct.source,
      status: journalStatus(j),
      journalUid: j.uid,
      inPlaybackReporting: false,
      enhanced: input.enhanced?.get(key) ?? null,
      playCount: null,
    });
  }

  return entries.sort((a, b) => b.startedAt - a.startedAt);
}

const OPEN_STATUSES: HistoryStatus[] = ['playing', 'paused'];

/** Un pourcentage exact l'emporte sur une estimation ; à exactitude égale, le plus élevé. */
function betterPercent(a: HistoryEntry, b: HistoryEntry): boolean {
  if (b.percent == null) {
    return false;
  }
  if (a.percent == null) {
    return true;
  }
  const aExact = a.percentSource !== 'estimated';
  const bExact = b.percentSource !== 'estimated';
  if (aExact !== bExact) {
    return bExact;
  }
  return b.percent > a.percent;
}

/**
 * Regroupe les lectures d'un même utilisateur sur un même média en une seule ligne :
 * date, appareil et chronologie de la séance la plus récente ; pourcentage maximal
 * (exact de préférence) ; état « en cours » si la séance la plus récente l'est, sinon
 * « terminé » si une séance l'a été, sinon l'état de la plus récente ; durée regardée cumulée.
 * L'entrée doit être triée de la plus récente à la plus ancienne (sortie de [mergeHistory]).
 */
export function collapseHistory(entries: HistoryEntry[]): HistoryEntry[] {
  const groups = new Map<string, HistoryEntry[]>();
  for (const e of entries) {
    const key = `${e.userId}|${e.itemId}`;
    const list = groups.get(key);
    if (list) {
      list.push(e);
    } else {
      groups.set(key, [e]);
    }
  }
  const out: HistoryEntry[] = [];
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => b.startedAt - a.startedAt);
    const latest = sorted[0]!;
    let best = latest;
    for (const e of sorted) {
      if (betterPercent(best, e)) {
        best = e;
      }
    }
    const status = OPEN_STATUSES.includes(latest.status)
      ? latest.status
      : sorted.some(e => e.status === 'finished')
      ? 'finished'
      : latest.status;
    const watched = sorted.filter(e => e.watchedSec != null);
    out.push({
      ...latest,
      key: `g:${latest.userId}:${latest.itemId}:${latest.key}`,
      percent: best.percent,
      percentSource: best.percentSource,
      status,
      watchedSec:
        watched.length > 0
          ? watched.reduce((sum, e) => sum + (e.watchedSec ?? 0), 0)
          : null,
      inPlaybackReporting: sorted.some(e => e.inPlaybackReporting),
      enhanced: sorted.find(e => e.enhanced)?.enhanced ?? null,
      playCount: sorted.find(e => e.playCount != null)?.playCount ?? null,
      sessions: sorted.map(e => ({
        key: e.key,
        startedAt: e.startedAt,
        percent: e.percent,
        percentSource: e.percentSource,
        status: e.status,
        watchedSec: e.watchedSec,
        deviceName: e.deviceName,
        client: e.client,
        journalUid: e.journalUid,
      })),
    });
  }
  return out.sort((a, b) => b.startedAt - a.startedAt);
}

/** Minuscules sans accents, pour la recherche par titre (côté téléphone uniquement). */
export function normalizeSearch(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function filterHistory(
  entries: HistoryEntry[],
  opts: { statuses?: HistoryStatus[] | null; search?: string },
): HistoryEntry[] {
  const q = normalizeSearch(opts.search ?? '');
  const statuses =
    opts.statuses && opts.statuses.length > 0 ? new Set(opts.statuses) : null;
  return entries.filter(e => {
    if (statuses && !statuses.has(e.status)) {
      return false;
    }
    if (q && !normalizeSearch(`${e.seriesName ?? ''} ${e.title}`).includes(q)) {
      return false;
    }
    return true;
  });
}

/** Titre principal (série pour un épisode) et sous-titre, comme dans le journal. */
export const entryTitle = (e: Pick<HistoryEntry, 'seriesName' | 'title'>) =>
  e.seriesName ?? e.title;
export function entrySubtitle(
  e: Pick<HistoryEntry, 'seriesName' | 'episodeCode' | 'title' | 'year'>,
): string | null {
  if (e.seriesName) {
    return [e.episodeCode, e.title].filter(Boolean).join(' · ') || null;
  }
  return e.year != null ? String(e.year) : null;
}
