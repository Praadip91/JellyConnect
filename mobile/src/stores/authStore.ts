import { create } from 'zustand';
import { JellyfinClient, JellyfinError } from '../api/jellyfin/client';
import type { UserDto } from '../api/jellyfin/types';
import { normalizeServerUrl } from '../api/jellyfin/url';
import { APP_VERSION, CLIENT_NAME, deviceDisplayName } from '../config';
import { monitor } from '../native/monitor';
import { resolveBaseUrl, type Route } from '../services/connection';
import { clearToken, loadToken, saveToken } from '../services/secureStore';
import {
  getOrCreateDeviceId,
  loadServerConfig,
  saveServerConfig,
  type ServerConfig,
} from '../services/settings';

export interface SignInForm {
  displayName: string;
  externalUrl: string;
  localUrl: string;
  username: string;
  password: string;
}

/** Erreur de connexion présentée à l'utilisateur (clé i18n sous « errors. »). */
export type SignInErrorCode =
  | 'urlEmpty'
  | 'urlInvalid'
  | 'urlInsecure'
  | 'localUrlInvalid'
  | 'usernameEmpty'
  | 'network'
  | 'timeout'
  | 'unauthorized'
  | 'notAdmin'
  | 'notJellyfin'
  | 'differentServers'
  | 'server'
  | 'storage'
  | 'unknown';

export class SignInError extends Error {
  constructor(readonly code: SignInErrorCode) {
    super(code);
  }
}

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  config: ServerConfig | null;
  deviceId: string | null;
  client: JellyfinClient | null; // client authentifié sur l'adresse active
  token: string | null;
  route: Route | null;
  user: UserDto | null;
  /** Raison du retour à l'écran de connexion (jeton révoqué…). */
  signedOutReason: 'expired' | 'notAdmin' | null;
  bootstrap: () => Promise<void>;
  signIn: (form: SignInForm) => Promise<void>;
  signOut: () => Promise<void>;
  /** Ré-évalue local/externe (retour au premier plan, changement de réseau). */
  refreshRoute: () => Promise<void>;
}

async function baseClient(): Promise<{
  client: JellyfinClient;
  deviceId: string;
}> {
  const deviceId = await getOrCreateDeviceId();
  const client = new JellyfinClient({
    baseUrl: 'http://invalid', // remplacée par withBaseUrl
    identity: {
      client: CLIENT_NAME,
      device: deviceDisplayName(),
      deviceId,
      version: APP_VERSION,
    },
  });
  return { client, deviceId };
}

/** Transmet le serveur et le jeton au service natif de surveillance (et le démarre). */
function startMonitor(
  config: ServerConfig,
  deviceId: string,
  token: string,
): void {
  // Jellyfin renvoie toujours un identifiant de serveur ; le journal est indexé par celui-ci.
  if (!config.serverId) {
    return;
  }
  monitor
    .configure({
      serverId: config.serverId,
      externalUrl: config.externalUrl,
      localUrl: config.localUrl,
      userId: config.userId,
      deviceId,
      deviceName: deviceDisplayName(),
      appVersion: APP_VERSION,
      token,
    })
    .catch(() => undefined);
}

function stopMonitor(): Promise<unknown> {
  return monitor.clear().catch(() => undefined);
}

function mapError(e: unknown): SignInError {
  if (e instanceof SignInError) {
    return e;
  }
  if (e instanceof JellyfinError) {
    switch (e.kind) {
      case 'network':
        return new SignInError('network');
      case 'timeout':
        return new SignInError('timeout');
      case 'unauthorized':
        return new SignInError('unauthorized');
      case 'forbidden':
        return new SignInError('notAdmin');
      case 'notFound':
      case 'invalidResponse':
        return new SignInError('notJellyfin');
      default:
        return new SignInError('server');
    }
  }
  return new SignInError('unknown');
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'loading',
  config: null,
  deviceId: null,
  client: null,
  token: null,
  route: null,
  user: null,
  signedOutReason: null,

  bootstrap: async () => {
    const [config, stored, base] = await Promise.all([
      loadServerConfig(),
      loadToken().catch(() => null),
      baseClient(),
    ]);
    if (!config || !stored || stored.userId !== config.userId) {
      set({ status: 'signedOut', config, deviceId: base.deviceId });
      return;
    }
    const { baseUrl, route } = await resolveBaseUrl(
      base.client,
      config.externalUrl,
      config.localUrl,
      config.serverId,
    );
    const client = base.client.withBaseUrl(baseUrl).withToken(stored.token);
    try {
      const user = await client.getCurrentUser();
      if (user.Policy?.IsAdministrator !== true) {
        await clearToken();
        await stopMonitor();
        set({
          status: 'signedOut',
          config,
          deviceId: base.deviceId,
          signedOutReason: 'notAdmin',
        });
        return;
      }
      set({
        status: 'signedIn',
        config,
        deviceId: base.deviceId,
        client,
        token: stored.token,
        route,
        user,
      });
      startMonitor(config, base.deviceId, stored.token);
    } catch (e) {
      if (e instanceof JellyfinError && e.kind === 'unauthorized') {
        // Jeton révoqué côté Jellyfin (appareil supprimé, mot de passe changé…).
        await clearToken();
        await stopMonitor();
        set({
          status: 'signedOut',
          config,
          deviceId: base.deviceId,
          signedOutReason: 'expired',
        });
        return;
      }
      // Serveur injoignable : on reste connecté, les écrans afficheront l'erreur réseau.
      set({
        status: 'signedIn',
        config,
        deviceId: base.deviceId,
        client,
        token: stored.token,
        route,
        user: null,
      });
      startMonitor(config, base.deviceId, stored.token);
    }
  },

  signIn: async form => {
    try {
      const external = normalizeServerUrl(form.externalUrl);
      if (!external.ok) {
        throw new SignInError(
          external.reason === 'empty'
            ? 'urlEmpty'
            : external.reason === 'insecure'
            ? 'urlInsecure'
            : 'urlInvalid',
        );
      }
      let localUrl: string | null = null;
      if (form.localUrl.trim()) {
        const local = normalizeServerUrl(form.localUrl);
        if (!local.ok) {
          throw new SignInError('localUrlInvalid');
        }
        localUrl = local.url;
      }
      const username = form.username.trim();
      if (!username) {
        throw new SignInError('usernameEmpty');
      }

      const { client: base, deviceId } = await baseClient();
      const extClient = base.withBaseUrl(external.url);
      const info = await extClient.getPublicSystemInfo();
      if (!info.Id || !info.Version) {
        throw new SignInError('notJellyfin');
      }
      if (localUrl) {
        // L'adresse locale doit désigner le même serveur ; injoignable ici = accepté (hors LAN).
        try {
          const localInfo = await base
            .withBaseUrl(localUrl, 4000)
            .getPublicSystemInfo();
          if (localInfo.Id && localInfo.Id !== info.Id) {
            throw new SignInError('differentServers');
          }
        } catch (e) {
          if (e instanceof SignInError) {
            throw e;
          }
        }
      }

      const auth = await extClient.authenticateByName(username, form.password);
      const token = auth.AccessToken;
      const user = auth.User;
      if (!token || !user?.Id) {
        throw new SignInError('server');
      }
      const authed = extClient.withToken(token);
      if (user.Policy?.IsAdministrator !== true) {
        await authed.logout().catch(() => undefined);
        throw new SignInError('notAdmin');
      }

      const config: ServerConfig = {
        displayName: form.displayName.trim() || info.ServerName || 'Jellyfin',
        externalUrl: external.url,
        localUrl,
        serverId: info.Id,
        serverName: info.ServerName ?? null,
        username,
        userId: user.Id,
      };
      try {
        await saveToken(user.Id, token);
        await saveServerConfig(config);
      } catch {
        throw new SignInError('storage');
      }
      const { baseUrl, route } = await resolveBaseUrl(
        base,
        config.externalUrl,
        config.localUrl,
        config.serverId,
      );
      set({
        status: 'signedIn',
        config,
        deviceId,
        client: authed.withBaseUrl(baseUrl),
        token,
        route,
        user,
        signedOutReason: null,
      });
      startMonitor(config, deviceId, token);
    } catch (e) {
      throw mapError(e);
    }
  },

  signOut: async () => {
    const { client } = get();
    // Révoque le jeton côté Jellyfin (au mieux), puis l'efface localement.
    await client?.logout().catch(() => undefined);
    await clearToken().catch(() => undefined);
    await stopMonitor();
    set({
      status: 'signedOut',
      client: null,
      token: null,
      user: null,
      route: null,
      signedOutReason: null,
    });
  },

  refreshRoute: async () => {
    const { config, client, status } = get();
    if (status !== 'signedIn' || !config || !client) {
      return;
    }
    const { baseUrl, route } = await resolveBaseUrl(
      client,
      config.externalUrl,
      config.localUrl,
      config.serverId,
    );
    if (baseUrl !== client.baseUrl) {
      set({ client: client.withBaseUrl(baseUrl), route });
    }
  },
}));
