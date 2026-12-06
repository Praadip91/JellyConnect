import * as Keychain from 'react-native-keychain';

/**
 * Jeton d'accès Jellyfin stocké dans le Keystore Android (chiffré matériellement).
 * Le mot de passe administrateur n'est jamais stocké.
 */
const SERVICE = 'fr.jellyconnect.app.jellyfin-token';

export async function saveToken(userId: string, token: string): Promise<void> {
  const ok = await Keychain.setGenericPassword(userId, token, {
    service: SERVICE,
    accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  if (!ok) {
    throw new Error(
      "Impossible d'enregistrer le jeton dans le stockage sécurisé",
    );
  }
}

export async function loadToken(): Promise<{
  userId: string;
  token: string;
} | null> {
  const creds = await Keychain.getGenericPassword({ service: SERVICE });
  if (!creds) {
    return null;
  }
  return { userId: creds.username, token: creds.password };
}

export async function clearToken(): Promise<void> {
  await Keychain.resetGenericPassword({ service: SERVICE });
}
