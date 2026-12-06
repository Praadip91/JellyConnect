import type {
  ActivityLogEntry,
  AuthenticationResult,
  BaseItemDto,
  PluginInfo,
  PublicSystemInfo,
  QueryResult,
  ServerConfiguration,
  SessionInfoDto,
  SystemInfo,
  UserDto,
} from './types';

/** Identité du client envoyée à Jellyfin (visible dans Tableau de bord → Appareils). */
export interface ClientIdentity {
  client: string;
  device: string;
  deviceId: string;
  version: string;
}

export type JellyfinErrorKind =
  | 'network' // serveur injoignable, DNS, certificat…
  | 'timeout'
  | 'unauthorized' // 401 : identifiants ou jeton invalides
  | 'forbidden' // 403
  | 'notFound' // 404
  | 'server' // 5xx
  | 'http' // autre statut
  | 'invalidResponse'; // réponse non JSON / inattendue

export class JellyfinError extends Error {
  constructor(
    readonly kind: JellyfinErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'JellyfinError';
  }
}

/** Les valeurs de l'en-tête sont entre guillemets : on retire ce qui casserait l'analyse. */
function sanitizeHeaderValue(value: string): string {
  return value.replace(/["\\,=\r\n]/g, ' ').trim() || 'inconnu';
}

export function buildAuthorizationHeader(
  identity: ClientIdentity,
  token?: string | null,
): string {
  const parts = [
    `Client="${sanitizeHeaderValue(identity.client)}"`,
    `Device="${sanitizeHeaderValue(identity.device)}"`,
    `DeviceId="${sanitizeHeaderValue(identity.deviceId)}"`,
    `Version="${sanitizeHeaderValue(identity.version)}"`,
  ];
  if (token) {
    parts.push(`Token="${sanitizeHeaderValue(token)}"`);
  }
  return `MediaBrowser ${parts.join(', ')}`;
}

type FetchLike = typeof fetch;

export interface JellyfinClientOptions {
  baseUrl: string;
  identity: ClientIdentity;
  token?: string | null;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

const DEFAULT_TIMEOUT_MS = 10_000;

export class JellyfinClient {
  readonly baseUrl: string;
  readonly identity: ClientIdentity;
  private readonly token: string | null;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;

  constructor(options: JellyfinClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.identity = options.identity;
    this.token = options.token ?? null;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  withToken(token: string | null): JellyfinClient {
    return new JellyfinClient({
      baseUrl: this.baseUrl,
      identity: this.identity,
      token,
      timeoutMs: this.timeoutMs,
      fetchImpl: this.fetchImpl,
    });
  }

  withBaseUrl(baseUrl: string, timeoutMs?: number): JellyfinClient {
    return new JellyfinClient({
      baseUrl,
      identity: this.identity,
      token: this.token,
      timeoutMs: timeoutMs ?? this.timeoutMs,
      fetchImpl: this.fetchImpl,
    });
  }

  async request<T>(
    method: 'GET' | 'POST',
    path: string,
    options: {
      query?: Record<string, string | number | boolean | undefined>;
      body?: unknown;
      expectJson?: boolean;
    } = {},
  ): Promise<T> {
    const url = this.buildUrl(path, options.query);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: buildAuthorizationHeader(this.identity, this.token),
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        body:
          options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch (e) {
      if (controller.signal.aborted) {
        throw new JellyfinError(
          'timeout',
          `Délai dépassé (${this.timeoutMs} ms)`,
        );
      }
      throw new JellyfinError(
        'network',
        e instanceof Error ? e.message : 'Erreur réseau',
      );
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw errorFromStatus(response.status);
    }
    if (options.expectJson === false || response.status === 204) {
      return undefined as T;
    }
    try {
      return (await response.json()) as T;
    } catch {
      throw new JellyfinError(
        'invalidResponse',
        "La réponse du serveur n'est pas du JSON valide",
      );
    }
  }

  private buildUrl(
    path: string,
    query?: Record<string, string | number | boolean | undefined>,
  ): string {
    const params = Object.entries(query ?? {})
      .filter(
        (entry): entry is [string, string | number | boolean] =>
          entry[1] !== undefined,
      )
      .map(
        ([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`,
      )
      .join('&');
    return `${this.baseUrl}${path}${params ? `?${params}` : ''}`;
  }

  // ─── Endpoints ──────────────────────────────────────────────────────────

  getPublicSystemInfo(): Promise<PublicSystemInfo> {
    return this.request('GET', '/System/Info/Public');
  }

  getSystemInfo(): Promise<SystemInfo> {
    return this.request('GET', '/System/Info');
  }

  authenticateByName(
    username: string,
    password: string,
  ): Promise<AuthenticationResult> {
    return this.request('POST', '/Users/AuthenticateByName', {
      body: { Username: username, Pw: password },
    });
  }

  getCurrentUser(): Promise<UserDto> {
    return this.request('GET', '/Users/Me');
  }

  getUsers(): Promise<UserDto[]> {
    return this.request('GET', '/Users');
  }

  getSessions(activeWithinSeconds = 960): Promise<SessionInfoDto[]> {
    return this.request('GET', '/Sessions', { query: { activeWithinSeconds } });
  }

  getPlugins(): Promise<PluginInfo[]> {
    return this.request('GET', '/Plugins');
  }

  getServerConfiguration(): Promise<ServerConfiguration> {
    return this.request('GET', '/System/Configuration');
  }

  getActivityLog(limit = 20): Promise<QueryResult<ActivityLogEntry>> {
    return this.request('GET', '/System/ActivityLog/Entries', {
      query: { limit, hasUserId: true },
    });
  }

  /**
   * Médias par identifiants. Avec userId, Jellyfin ajoute UserData (vu, % de la dernière lecture).
   * Les médias supprimés sont simplement absents de la réponse.
   */
  getItemsByIds(
    ids: string[],
    userId?: string,
  ): Promise<QueryResult<BaseItemDto>> {
    return this.request('GET', '/Items', {
      query: {
        ids: ids.join(','),
        userId,
        enableUserData: userId ? true : undefined,
        enableImages: true,
        imageTypeLimit: 1,
        enableTotalRecordCount: false,
      },
    });
  }

  /** Nombre de médias d'un type marqués « vus » par un utilisateur. */
  async countPlayed(
    userId: string,
    itemType: 'Movie' | 'Episode',
  ): Promise<number> {
    const result = await this.request<QueryResult<BaseItemDto>>(
      'GET',
      '/Items',
      {
        query: {
          userId,
          isPlayed: true,
          includeItemTypes: itemType,
          recursive: true,
          limit: 0,
          enableTotalRecordCount: true,
        },
      },
    );
    return result.TotalRecordCount ?? 0;
  }

  /**
   * Playback Reporting : exécute une requête SQL. Réservé aux requêtes figées construites
   * dans playbackReporting.ts — ne jamais y faire passer une saisie de l'utilisateur.
   */
  submitPlaybackReportingQuery(sql: string): Promise<unknown> {
    return this.request('POST', '/user_usage_stats/submit_custom_query', {
      body: { CustomQueryString: sql, ReplaceUserId: false },
    });
  }

  /** Jellyfin Enhanced : flux d'activité (404 si l'option « Activity Feed » est désactivée). */
  getEnhancedActivity(limit = 200): Promise<unknown> {
    return this.request('GET', '/JellyfinEnhanced/activity', {
      query: { limit: Math.min(200, Math.max(1, Math.round(limit))) },
    });
  }

  logout(): Promise<void> {
    return this.request('POST', '/Sessions/Logout', { expectJson: false });
  }

  // ─── Images (pas d'authentification requise par Jellyfin) ───────────────

  itemImageUrl(
    itemId: string,
    type: 'Primary' | 'Backdrop' | 'Thumb',
    opts: { tag?: string | null; maxWidth?: number } = {},
  ): string {
    return this.buildUrl(
      `/Items/${encodeURIComponent(itemId)}/Images/${type}`,
      {
        tag: opts.tag ?? undefined,
        maxWidth: opts.maxWidth ?? 300,
        quality: 85,
      },
    );
  }

  userImageUrl(userId: string, tag?: string | null): string {
    return this.buildUrl('/UserImage', { userId, tag: tag ?? undefined });
  }
}

function errorFromStatus(status: number): JellyfinError {
  if (status === 401) {
    return new JellyfinError(
      'unauthorized',
      'Authentification refusée',
      status,
    );
  }
  if (status === 403) {
    return new JellyfinError('forbidden', 'Accès interdit', status);
  }
  if (status === 404) {
    return new JellyfinError('notFound', 'Ressource introuvable', status);
  }
  if (status >= 500) {
    return new JellyfinError('server', `Erreur du serveur (${status})`, status);
  }
  return new JellyfinError('http', `Erreur HTTP ${status}`, status);
}
