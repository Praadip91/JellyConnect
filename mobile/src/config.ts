import { Platform } from 'react-native';

/** Version de l'application envoyée à Jellyfin dans l'en-tête d'authentification. */
export const APP_VERSION = '1.0.3';
export const CLIENT_NAME = 'JellyConnect';

/** Nom de l'appareil (ex. « SM-F731B ») tel qu'affiché dans Jellyfin → Appareils. */
export function deviceDisplayName(): string {
  const constants = Platform.constants as
    | { Model?: string; Brand?: string }
    | undefined;
  return constants?.Model || `Android ${String(Platform.Version)}`;
}

/** Délai d'essai de l'adresse locale avant de basculer sur l'adresse externe. */
export const LOCAL_PROBE_TIMEOUT_MS = 2_500;
/** Intervalle d'interrogation de secours quand le WebSocket est fermé. */
export const SESSIONS_POLL_MS = 5_000;
