import type { PrPlay } from '../api/jellyfin/playbackReporting';
import { normalizeId, parsePrItemName } from './history';

/**
 * Statistiques calculées sur les lignes Playback Reporting d'une période (conception §6).
 * L'agrégation se fait sur le téléphone pour que jours et heures suivent son fuseau horaire.
 */

export type PeriodPreset = '7d' | '30d' | '90d' | '12m';
export const PERIOD_PRESETS: PeriodPreset[] = ['7d', '30d', '90d', '12m'];

export interface Period {
  /** Début inclus (ms epoch, minuit local). */
  from: number;
  /** Fin exclue (ms epoch, minuit local du lendemain du dernier jour). */
  to: number;
}

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Période se terminant aujourd'hui (journée en cours comprise). */
export function presetPeriod(
  preset: PeriodPreset,
  now: Date = new Date(),
): Period {
  const today = startOfDay(now);
  const to = addDays(today, 1).getTime();
  switch (preset) {
    case '7d':
      return { from: addDays(today, -6).getTime(), to };
    case '30d':
      return { from: addDays(today, -29).getTime(), to };
    case '90d':
      return { from: addDays(today, -89).getTime(), to };
    case '12m':
      return {
        from: addDays(
          new Date(today.getFullYear() - 1, today.getMonth(), today.getDate()),
          1,
        ).getTime(),
        to,
      };
  }
}

/** « JJ/MM/AAAA » → minuit local, ou null si la date n'existe pas. */
export function parseFrenchDate(text: string): Date | null {
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(text);
  if (!m) {
    return null;
  }
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const d = new Date(year, month - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

export function formatFrenchDate(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}/${String(
    d.getMonth() + 1,
  ).padStart(2, '0')}/${d.getFullYear()}`;
}

export type CustomPeriodError =
  | 'invalidFrom'
  | 'invalidTo'
  | 'order'
  | 'future';

/** Période personnalisée, bornes incluses (du premier jour 0 h au dernier jour 24 h). */
export function customPeriod(
  fromText: string,
  toText: string,
  now: Date = new Date(),
): Period | CustomPeriodError {
  const from = parseFrenchDate(fromText);
  if (!from) {
    return 'invalidFrom';
  }
  const to = parseFrenchDate(toText);
  if (!to) {
    return 'invalidTo';
  }
  if (to.getTime() < from.getTime()) {
    return 'order';
  }
  if (from.getTime() > now.getTime()) {
    return 'future';
  }
  return { from: from.getTime(), to: addDays(to, 1).getTime() };
}

export function periodDays(p: Period): number {
  return Math.max(1, Math.round((p.to - p.from) / 86_400_000));
}

export type Granularity = 'day' | 'week' | 'month';

/** Granularité par défaut du graphique d'évolution. */
export function defaultGranularity(p: Period): Granularity {
  const days = periodDays(p);
  return days <= 31 ? 'day' : days <= 120 ? 'week' : 'month';
}

/** Granularités proposées (le détail par jour devient illisible au-delà de 3 mois). */
export function allowedGranularities(p: Period): Granularity[] {
  const days = periodDays(p);
  const list: Granularity[] = [];
  if (days <= 92) {
    list.push('day');
  }
  if (days >= 14) {
    list.push('week');
  }
  if (days >= 60 || list.length === 0) {
    list.push('month');
  }
  return list;
}

/** Début (minuit local) du jour, de la semaine (lundi) ou du mois contenant ts. */
export function bucketStart(ts: number, g: Granularity): number {
  const d = new Date(ts);
  if (g === 'day') {
    return startOfDay(d).getTime();
  }
  if (g === 'week') {
    const offset = (d.getDay() + 6) % 7; // lundi = 0
    return addDays(startOfDay(d), -offset).getTime();
  }
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

function nextBucket(start: number, g: Granularity): number {
  const d = new Date(start);
  if (g === 'day') {
    return addDays(d, 1).getTime();
  }
  if (g === 'week') {
    return addDays(d, 7).getTime();
  }
  return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
}

export interface Bucket {
  start: number;
  count: number;
  seconds: number;
}

export interface RankedUser {
  userId: string;
  count: number;
  seconds: number;
}

export interface RankedItem {
  /** ItemId (film) ou SeriesId / nom de série (séries). */
  key: string;
  itemId: string;
  name: string;
  count: number;
  seconds: number;
  /** Utilisateurs différents. */
  users: number;
}

export interface StatsSummary {
  plays: number;
  seconds: number;
  users: number;
  items: number;
  movies: { count: number; seconds: number };
  episodes: { count: number; seconds: number };
  byUser: RankedUser[];
  topMovies: RankedItem[];
  /** Épisodes regroupés par média (à regrouper ensuite par série avec groupSeries). */
  episodeItems: RankedItem[];
  /** Nombre de lectures par heure de début (0 à 23, heure du téléphone). */
  hours: number[];
  /** Méthode de lecture : Direct Play / Direct Stream / Transcodage. */
  methods: Record<
    'DirectPlay' | 'DirectStream' | 'Transcode' | 'Other',
    number
  >;
  /** Appareils et applications les plus utilisés. */
  clients: { name: string; count: number; seconds: number }[];
}

/** Seuil sous lequel les graphiques affichent « Pas encore assez de données ». */
export const MIN_PLAYS_FOR_CHARTS = 3;

export function methodOf(
  playbackMethod: string | null,
): keyof StatsSummary['methods'] {
  const m = (playbackMethod ?? '').toLowerCase();
  if (m.startsWith('transcode')) {
    return 'Transcode';
  }
  if (m.startsWith('directstream')) {
    return 'DirectStream';
  }
  if (m.startsWith('directplay')) {
    return 'DirectPlay';
  }
  return 'Other';
}

function rank<T extends { count: number; seconds: number }>(list: T[]): T[] {
  return list.sort((a, b) => b.seconds - a.seconds || b.count - a.count);
}

export function summarize(plays: PrPlay[]): StatsSummary {
  const users = new Map<string, RankedUser>();
  const movies = new Map<string, RankedItem & { userSet: Set<string> }>();
  const episodes = new Map<string, RankedItem & { userSet: Set<string> }>();
  const clients = new Map<
    string,
    { name: string; count: number; seconds: number }
  >();
  const hours = new Array<number>(24).fill(0);
  const methods = { DirectPlay: 0, DirectStream: 0, Transcode: 0, Other: 0 };
  const summary = {
    plays: 0,
    seconds: 0,
    movies: { count: 0, seconds: 0 },
    episodes: { count: 0, seconds: 0 },
  };
  const itemSet = new Set<string>();

  for (const p of plays) {
    const userId = normalizeId(p.userId);
    const itemId = normalizeId(p.itemId);
    summary.plays += 1;
    summary.seconds += p.playDuration;
    itemSet.add(itemId);

    const u = users.get(userId) ?? { userId, count: 0, seconds: 0 };
    u.count += 1;
    u.seconds += p.playDuration;
    users.set(userId, u);

    const isEpisode = p.itemType === 'Episode';
    const bucket = isEpisode ? summary.episodes : summary.movies;
    bucket.count += 1;
    bucket.seconds += p.playDuration;

    const map = isEpisode ? episodes : movies;
    const item = map.get(itemId) ?? {
      key: itemId,
      itemId,
      name: isEpisode ? p.itemName : parsePrItemName(p.itemName).title,
      count: 0,
      seconds: 0,
      users: 0,
      userSet: new Set<string>(),
    };
    item.count += 1;
    item.seconds += p.playDuration;
    item.userSet.add(userId);
    map.set(itemId, item);

    const hour = new Date(p.ts).getHours();
    hours[hour] = (hours[hour] ?? 0) + 1;
    methods[methodOf(p.playbackMethod)] += 1;

    const clientName =
      [p.clientName, p.deviceName].filter(Boolean).join(' · ') || '?';
    const c = clients.get(clientName) ?? {
      name: clientName,
      count: 0,
      seconds: 0,
    };
    c.count += 1;
    c.seconds += p.playDuration;
    clients.set(clientName, c);
  }

  const finish = (
    m: Map<string, RankedItem & { userSet: Set<string> }>,
  ): RankedItem[] =>
    rank(
      [...m.values()].map(({ userSet, ...rest }) => ({
        ...rest,
        users: userSet.size,
      })),
    );

  return {
    ...summary,
    users: users.size,
    items: itemSet.size,
    byUser: rank([...users.values()]),
    topMovies: finish(movies).slice(0, 10),
    episodeItems: finish(episodes),
    hours,
    methods,
    clients: rank([...clients.values()]).slice(0, 8),
  };
}

/** Série d'un épisode (d'après /Items) ; absente si l'épisode a été supprimé. */
export interface EpisodeSeries {
  seriesId: string;
  seriesName: string;
  /** Média dont on affiche l'affiche (la série). */
  posterItemId: string;
  posterTag: string | null;
}

export interface RankedSeries extends RankedItem {
  posterItemId: string | null;
  posterTag: string | null;
}

/** Top séries : épisodes regroupés par SeriesId, ou par nom de série si l'épisode n'existe plus. */
export function groupSeries(
  episodeItems: RankedItem[],
  plays: PrPlay[],
  seriesOf: Map<string, EpisodeSeries>,
  limit = 10,
): RankedSeries[] {
  const keyOfItem = new Map<
    string,
    { key: string; name: string; poster: EpisodeSeries | null }
  >();
  for (const e of episodeItems) {
    const s = seriesOf.get(e.itemId);
    if (s) {
      keyOfItem.set(e.itemId, {
        key: `id:${s.seriesId}`,
        name: s.seriesName,
        poster: s,
      });
    } else {
      const name = parsePrItemName(e.name).seriesName ?? e.name;
      keyOfItem.set(e.itemId, {
        key: `name:${name.toLowerCase()}`,
        name,
        poster: null,
      });
    }
  }
  const groups = new Map<string, RankedSeries & { userSet: Set<string> }>();
  for (const p of plays) {
    if (p.itemType !== 'Episode') {
      continue;
    }
    const info = keyOfItem.get(normalizeId(p.itemId));
    if (!info) {
      continue;
    }
    const g = groups.get(info.key) ?? {
      key: info.key,
      itemId: info.poster?.seriesId ?? normalizeId(p.itemId),
      name: info.name,
      count: 0,
      seconds: 0,
      users: 0,
      userSet: new Set<string>(),
      posterItemId: info.poster?.posterItemId ?? null,
      posterTag: info.poster?.posterTag ?? null,
    };
    g.count += 1;
    g.seconds += p.playDuration;
    g.userSet.add(normalizeId(p.userId));
    groups.set(info.key, g);
  }
  return rank(
    [...groups.values()].map(({ userSet, ...rest }) => ({
      ...rest,
      users: userSet.size,
    })),
  ).slice(0, limit);
}

/** Évolution sur la période : tous les intervalles, y compris ceux sans lecture (valeur réelle 0). */
export function timeline(
  plays: PrPlay[],
  period: Period,
  g: Granularity,
): Bucket[] {
  const buckets = new Map<number, Bucket>();
  for (
    let s = bucketStart(period.from, g);
    s < period.to;
    s = nextBucket(s, g)
  ) {
    buckets.set(s, { start: s, count: 0, seconds: 0 });
  }
  for (const p of plays) {
    const b = buckets.get(bucketStart(p.ts, g));
    if (b) {
      b.count += 1;
      b.seconds += p.playDuration;
    }
  }
  return [...buckets.values()];
}
