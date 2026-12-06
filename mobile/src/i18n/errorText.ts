import type { TFunction } from 'i18next';
import { JellyfinError } from '../api/jellyfin/client';

/** Message d'erreur affichable dans la langue de l'interface (les messages techniques restent en interne). */
export function errorText(t: TFunction, error: unknown): string {
  if (error instanceof JellyfinError) {
    switch (error.kind) {
      case 'network':
        return t('errors.network');
      case 'timeout':
        return t('errors.timeout');
      case 'unauthorized':
        return t('setup.expired');
      case 'server':
        return error.status
          ? `${t('errors.server')} (HTTP ${error.status})`
          : t('errors.server');
      case 'http':
        return error.status
          ? `${t('errors.unknown')} (HTTP ${error.status})`
          : t('errors.unknown');
      default:
        return t('errors.unknown');
    }
  }
  return t('errors.unknown');
}
