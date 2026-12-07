import { JellyfinClient } from '../api/jellyfin/client';
import { isPrivateUrl } from '../api/jellyfin/url';
import { LOCAL_PROBE_TIMEOUT_MS } from '../config';

export type Route = 'local' | 'external';

/**
 * Choisit l'adresse à utiliser : l'adresse locale si elle répond vite et qu'il
 * s'agit bien du même serveur (même Id), sinon l'adresse externe.
 */
export async function resolveBaseUrl(
  client: JellyfinClient,
  externalUrl: string,
  localUrl: string | null,
  expectedServerId: string | null,
): Promise<{ baseUrl: string; route: Route }> {
  if (localUrl) {
    try {
      const info = await client
        .withBaseUrl(localUrl, LOCAL_PROBE_TIMEOUT_MS)
        .getPublicSystemInfo();
      if (!expectedServerId || info.Id === expectedServerId) {
        return { baseUrl: localUrl, route: 'local' };
      }
    } catch {
      // hors du réseau local : on passe à l'adresse externe
    }
  }
  // Adresse principale locale (aucune adresse externe saisie) : connexion locale.
  return {
    baseUrl: externalUrl,
    route: isPrivateUrl(externalUrl) ? 'local' : 'external',
  };
}
