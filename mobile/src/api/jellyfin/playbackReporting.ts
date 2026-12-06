import type { JellyfinClient } from './client';

/**
 * Accès en lecture seule à la base du plugin Playback Reporting.
 *
 * Le point d'accès `submit_custom_query` exécute n'importe quel SQL : seules les requêtes
 * figées de ce fichier y sont envoyées, et uniquement avec des paramètres validés
 * (identifiants hexadécimaux, horodatages entiers, types de média d'une liste fermée).
 * Aucune saisie libre de l'utilisateur n'entre jamais dans le SQL.
 */

export class PlaybackReportingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlaybackReportingError';
  }
}

/** Une ligne de la table PlaybackActivity (une lecture). */
export interface PrPlay {
  /** Début de la lecture (ms epoch), converti depuis l'heure locale du serveur. */
  ts: number;
  userId: string;
  itemId: string;
  itemType: string;
  itemName: string;
  playbackMethod: string | null;
  clientName: string | null;
  deviceName: string | null;
  /** Durée regardée hors pauses (secondes). */
  playDuration: number;
}

export interface PrPlayCount {
  userId: string;
  itemId: string;
  count: number;
  /** Début de la lecture la plus récente (ms epoch). */
  lastTs: number;
}

export const MEDIA_TYPES = ['Movie', 'Episode'] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

const GUID_RE = /^[0-9a-f]{32}$/;

/** Identifiant Jellyfin au format « N » (32 caractères hexadécimaux minuscules). */
export function normalizeGuid(id: string): string {
  const n = id.replace(/-/g, '').toLowerCase();
  if (!GUID_RE.test(n)) {
    throw new PlaybackReportingError('Identifiant invalide');
  }
  return n;
}

function epochSeconds(ms: number): number {
  if (!Number.isFinite(ms) || ms < 0 || ms > 8.64e15) {
    throw new PlaybackReportingError('Date invalide');
  }
  return Math.floor(ms / 1000);
}

function positiveInt(n: number, max: number): number {
  if (!Number.isInteger(n) || n < 0 || n > max) {
    throw new PlaybackReportingError('Paramètre invalide');
  }
  return n;
}

function mediaTypes(types: readonly string[] | undefined): MediaType[] {
  const list = types ?? MEDIA_TYPES;
  for (const t of list) {
    if (!(MEDIA_TYPES as readonly string[]).includes(t)) {
      throw new PlaybackReportingError('Type de média invalide');
    }
  }
  return list as MediaType[];
}

// Playback Reporting enregistre DateCreated à l'heure locale du serveur (« yyyy-MM-dd HH:mm:ss.fffffff »).
// SQLite la convertit en epoch UTC avec le fuseau du serveur ; les bornes suivent le chemin inverse.
const TS_EXPR =
  "CAST(strftime('%s', substr(DateCreated, 1, 19), 'utc') AS INTEGER)";
const fromBound = (sec: number) =>
  `DateCreated >= datetime(${sec}, 'unixepoch', 'localtime')`;
const toBound = (sec: number) =>
  `DateCreated < datetime(${sec}, 'unixepoch', 'localtime')`;

export interface PlaysQuery {
  from: number;
  to: number;
  userId?: string | null;
  types?: readonly string[];
  limit: number;
  offset?: number;
}

/** Lectures d'une période, de la plus récente à la plus ancienne. */
export function buildPlaysQuery(q: PlaysQuery): string {
  const where = [fromBound(epochSeconds(q.from)), toBound(epochSeconds(q.to))];
  if (q.userId) {
    where.push(`UserId = '${normalizeGuid(q.userId)}'`);
  }
  where.push(
    `ItemType IN (${mediaTypes(q.types)
      .map(t => `'${t}'`)
      .join(', ')})`,
  );
  return [
    `SELECT ${TS_EXPR} AS ts, UserId, ItemId, ItemType, ItemName, PlaybackMethod, ClientName, DeviceName, PlayDuration`,
    'FROM PlaybackActivity',
    `WHERE ${where.join(' AND ')}`,
    'ORDER BY DateCreated DESC, rowid DESC',
    `LIMIT ${positiveInt(q.limit, 50_000)} OFFSET ${positiveInt(
      q.offset ?? 0,
      10_000_000,
    )}`,
  ].join(' ');
}

/** Nombre de lectures (toutes dates) et date de la plus récente, par (utilisateur, média). */
export function buildPlayCountsQuery(itemIds: string[]): string {
  const ids = [...new Set(itemIds.map(normalizeGuid))];
  if (ids.length === 0 || ids.length > 500) {
    throw new PlaybackReportingError('Liste de médias invalide');
  }
  return [
    `SELECT UserId, ItemId, COUNT(*) AS n, MAX(${TS_EXPR}) AS lastTs`,
    'FROM PlaybackActivity',
    `WHERE ItemId IN (${ids.map(id => `'${id}'`).join(', ')})`,
    'GROUP BY UserId, ItemId',
  ].join(' ');
}

/** Date de la toute première lecture enregistrée (seuil « pas encore assez de données »). */
export function buildFirstPlayQuery(): string {
  return `SELECT MIN(${TS_EXPR}) AS firstTs, COUNT(*) AS n FROM PlaybackActivity`;
}

// ─── Réponse ────────────────────────────────────────────────────────────────

function field(obj: Record<string, unknown>, ...names: string[]): unknown {
  const keys = Object.keys(obj);
  for (const name of names) {
    const key = keys.find(k => k.toLowerCase() === name.toLowerCase());
    if (key !== undefined) {
      return obj[key];
    }
  }
  return undefined;
}

/**
 * Réponse du plugin : { colums: string[], results: string[][], message: string }
 * (« colums » est l'orthographe du plugin). Une erreur SQL revient en HTTP 200 avec un message.
 */
export function parseQueryResponse(
  raw: unknown,
): Record<string, string | null>[] {
  if (!raw || typeof raw !== 'object') {
    throw new PlaybackReportingError(
      'Réponse inattendue de Playback Reporting',
    );
  }
  const obj = raw as Record<string, unknown>;
  const message = field(obj, 'message');
  if (typeof message === 'string' && /^\s*error/i.test(message)) {
    throw new PlaybackReportingError('Playback Reporting a refusé la requête');
  }
  const columns = field(obj, 'colums', 'columns');
  const results = field(obj, 'results');
  if (!Array.isArray(columns) || !Array.isArray(results)) {
    throw new PlaybackReportingError(
      'Réponse inattendue de Playback Reporting',
    );
  }
  const names = columns.map(c => String(c).toLowerCase());
  return results.map(row => {
    const cells = Array.isArray(row) ? row : [];
    const out: Record<string, string | null> = {};
    names.forEach((name, i) => {
      const v: unknown = cells[i];
      out[name] = v == null || v === '' ? null : String(v);
    });
    return out;
  });
}

const num = (v: string | null | undefined): number | null => {
  if (v == null) {
    return null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function rowToPlay(r: Record<string, string | null>): PrPlay | null {
  const ts = num(r.ts);
  const userId = r.userid;
  const itemId = r.itemid;
  if (ts == null || !userId || !itemId) {
    return null;
  }
  return {
    ts: ts * 1000,
    userId: userId.replace(/-/g, '').toLowerCase(),
    itemId: itemId.replace(/-/g, '').toLowerCase(),
    itemType: r.itemtype ?? '',
    itemName: r.itemname ?? '',
    playbackMethod: r.playbackmethod ?? null,
    clientName: r.clientname ?? null,
    deviceName: r.devicename ?? null,
    playDuration: Math.max(0, num(r.playduration) ?? 0),
  };
}

// ─── Appels ───────────────────────────────────────────────────────────────

export async function fetchPlays(
  client: JellyfinClient,
  q: PlaysQuery,
): Promise<PrPlay[]> {
  const rows = parseQueryResponse(
    await client.submitPlaybackReportingQuery(buildPlaysQuery(q)),
  );
  return rows.map(rowToPlay).filter((p): p is PrPlay => p !== null);
}

export async function fetchPlayCounts(
  client: JellyfinClient,
  itemIds: string[],
): Promise<PrPlayCount[]> {
  if (itemIds.length === 0) {
    return [];
  }
  const rows = parseQueryResponse(
    await client.submitPlaybackReportingQuery(buildPlayCountsQuery(itemIds)),
  );
  return rows
    .map(r => {
      const count = num(r.n);
      const lastTs = num(r.lastts);
      if (!r.userid || !r.itemid || count == null || lastTs == null) {
        return null;
      }
      return {
        userId: r.userid.replace(/-/g, '').toLowerCase(),
        itemId: r.itemid.replace(/-/g, '').toLowerCase(),
        count,
        lastTs: lastTs * 1000,
      };
    })
    .filter((c): c is PrPlayCount => c !== null);
}

export async function fetchFirstPlay(
  client: JellyfinClient,
): Promise<{ firstTs: number | null; total: number }> {
  const rows = parseQueryResponse(
    await client.submitPlaybackReportingQuery(buildFirstPlayQuery()),
  );
  const r = rows[0];
  const first = num(r?.firstts);
  return {
    firstTs: first != null ? first * 1000 : null,
    total: num(r?.n) ?? 0,
  };
}
