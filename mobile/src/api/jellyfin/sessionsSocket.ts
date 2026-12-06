import type { SessionInfoDto } from './types';
import { toWebSocketUrl } from './url';

/**
 * WebSocket Jellyfin : abonnement aux mises à jour de sessions (« SessionsStart »).
 * Le serveur envoie un message « Sessions » à chaque changement (et au plus
 * toutes les 2 s). Reconnexion automatique avec attente progressive.
 *
 * Le jeton passe dans l'en-tête Authorization de la requête d'ouverture (React Native
 * Android accepte des en-têtes). Jellyfin récent refuse le paramètre « api_key » par
 * défaut (autorisation héritée désactivée) : la connexion était rejetée en 403.
 */

export type SocketStatus = 'connecting' | 'open' | 'closed';

export interface SessionsSocketOptions {
  baseUrl: string;
  /** En-tête « MediaBrowser …, Token="…" » complet. */
  authorization: string;
  deviceId: string;
  onSessions: (sessions: SessionInfoDto[]) => void;
  onStatus?: (status: SocketStatus) => void;
  /** Injection pour les tests. */
  webSocketImpl?: typeof WebSocket;
}

const MAX_BACKOFF_MS = 30_000;

/** Constructeur React Native : troisième argument facultatif avec des en-têtes. */
type WebSocketWithHeaders = new (
  url: string,
  protocols?: string | string[],
  options?: { headers: Record<string, string> },
) => WebSocket;

export class SessionsSocket {
  private ws: WebSocket | null = null;
  private stopped = true;
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly options: SessionsSocketOptions) {}

  start(): void {
    if (!this.stopped) {
      return;
    }
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.send(JSON.stringify({ MessageType: 'SessionsStop', Data: '' }));
      } catch {
        // socket déjà fermée
      }
      ws.close();
    }
    this.options.onStatus?.('closed');
  }

  private connect(): void {
    const { baseUrl, authorization, deviceId } = this.options;
    const Impl = (this.options.webSocketImpl ??
      WebSocket) as unknown as WebSocketWithHeaders;
    const url = `${toWebSocketUrl(
      baseUrl,
    )}/socket?deviceId=${encodeURIComponent(deviceId)}`;
    this.options.onStatus?.('connecting');
    const ws = new Impl(url, undefined, {
      headers: { Authorization: authorization },
    });
    this.ws = ws;

    ws.onopen = () => {
      this.attempt = 0;
      this.options.onStatus?.('open');
      ws.send(JSON.stringify({ MessageType: 'SessionsStart', Data: '0,2000' }));
    };

    ws.onmessage = event => {
      let msg: { MessageType?: string; Data?: unknown };
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      switch (msg.MessageType) {
        case 'Sessions':
          if (Array.isArray(msg.Data)) {
            this.options.onSessions(msg.Data as SessionInfoDto[]);
          }
          break;
        case 'ForceKeepAlive': {
          // Data = délai d'expiration en secondes ; on répond à la moitié.
          const seconds =
            typeof msg.Data === 'number' && msg.Data > 0 ? msg.Data : 60;
          this.sendKeepAlive();
          if (this.keepAliveTimer) {
            clearInterval(this.keepAliveTimer);
          }
          this.keepAliveTimer = setInterval(
            () => this.sendKeepAlive(),
            (seconds * 1000) / 2,
          );
          break;
        }
        default:
          break;
      }
    };

    ws.onerror = () => {
      // onclose suit toujours : la reconnexion y est gérée.
    };

    ws.onclose = () => {
      this.ws = null;
      if (this.keepAliveTimer) {
        clearInterval(this.keepAliveTimer);
        this.keepAliveTimer = null;
      }
      if (this.stopped) {
        return;
      }
      this.options.onStatus?.('closed');
      const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** this.attempt);
      this.attempt++;
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };
  }

  private sendKeepAlive(): void {
    try {
      this.ws?.send(JSON.stringify({ MessageType: 'KeepAlive' }));
    } catch {
      // ignorée : onclose déclenchera la reconnexion
    }
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
  }
}
