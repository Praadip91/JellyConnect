/**
 * Normalisation et validation des adresses de serveur Jellyfin.
 *
 * Règle de sécurité : http:// (en clair) n'est accepté que pour des adresses
 * privées (LAN). Toute adresse publique doit être en https://, pour que le jeton
 * administrateur ne circule jamais en clair sur Internet.
 */

export type UrlValidation =
  | { ok: true; url: string }
  | { ok: false; reason: 'empty' | 'invalid' | 'insecure' };

const PRIVATE_IPV4 = [
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^192\.168\.\d{1,3}\.\d{1,3}$/,
  /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/,
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
];

export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase();
  if (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.lan') ||
    h.endsWith('.home.arpa')
  ) {
    return true;
  }
  return PRIVATE_IPV4.some(re => re.test(h));
}

/**
 * Accepte « jellyfin.exemple.fr », « https://jellyfin.exemple.fr/ », « 192.168.1.50:8096 »…
 * Sans schéma : https pour un nom public, http pour une adresse privée.
 * Retire le « / » final et ne conserve que schéma + hôte + port + chemin de base.
 */
export function normalizeServerUrl(input: string): UrlValidation {
  const raw = input.trim();
  if (raw.length === 0) {
    return { ok: false, reason: 'empty' };
  }

  const match =
    /^(?:(https?):\/\/)?([^/:?#\s]+)(?::(\d{1,5}))?(\/[^?#\s]*)?$/i.exec(raw);
  if (!match) {
    return { ok: false, reason: 'invalid' };
  }
  const [, schemeRaw, host = '', port, pathRaw] = match;
  if (
    !/^[a-z0-9.-]+$/i.test(host) ||
    host.startsWith('.') ||
    host.endsWith('.')
  ) {
    return { ok: false, reason: 'invalid' };
  }
  if (port && (Number(port) < 1 || Number(port) > 65535)) {
    return { ok: false, reason: 'invalid' };
  }

  const isPrivate = isPrivateHost(host);
  const scheme = (schemeRaw ?? (isPrivate ? 'http' : 'https')).toLowerCase();
  if (scheme === 'http' && !isPrivate) {
    return { ok: false, reason: 'insecure' };
  }

  const path = (pathRaw ?? '').replace(/\/+$/, '');
  return {
    ok: true,
    url: `${scheme}://${host.toLowerCase()}${port ? `:${port}` : ''}${path}`,
  };
}

/** http(s)://hôte → ws(s)://hôte */
export function toWebSocketUrl(baseUrl: string): string {
  return baseUrl.replace(/^http/i, 'ws');
}

/** Vrai si l'adresse (http(s)://hôte…) désigne le réseau local. */
export function isPrivateUrl(url: string): boolean {
  const m = /^https?:\/\/([^/:?#]+)/i.exec(url.trim());
  return m !== null && isPrivateHost(m[1] ?? '');
}

export type ServerAddresses =
  | { ok: true; primaryUrl: string; localUrl: string | null }
  | {
      ok: false;
      error: 'urlEmpty' | 'urlInvalid' | 'urlInsecure' | 'localUrlInvalid';
    };

/**
 * Valide le couple (adresse externe, adresse locale) saisi à la connexion.
 * Au moins une des deux est exigée. Sans adresse externe, l'adresse locale
 * devient l'adresse principale (le serveur n'est alors joignable qu'à la maison).
 */
export function resolveServerAddresses(
  externalInput: string,
  localInput: string,
): ServerAddresses {
  const hasExternal = externalInput.trim().length > 0;
  const hasLocal = localInput.trim().length > 0;
  if (!hasExternal && !hasLocal) {
    return { ok: false, error: 'urlEmpty' };
  }
  let localUrl: string | null = null;
  if (hasLocal) {
    const local = normalizeServerUrl(localInput);
    if (!local.ok) {
      return { ok: false, error: 'localUrlInvalid' };
    }
    localUrl = local.url;
  }
  if (!hasExternal) {
    return { ok: true, primaryUrl: localUrl as string, localUrl: null };
  }
  const external = normalizeServerUrl(externalInput);
  if (!external.ok) {
    return {
      ok: false,
      error: external.reason === 'insecure' ? 'urlInsecure' : 'urlInvalid',
    };
  }
  return {
    ok: true,
    primaryUrl: external.url,
    localUrl: localUrl === external.url ? null : localUrl,
  };
}
