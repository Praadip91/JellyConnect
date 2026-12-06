import AsyncStorage from '@react-native-async-storage/async-storage';

/** Configuration du serveur (aucun secret ici : le jeton est dans le Keystore). */
export interface ServerConfig {
  displayName: string;
  externalUrl: string;
  localUrl: string | null;
  serverId: string | null;
  serverName: string | null;
  username: string;
  userId: string;
}

const KEY_SERVER = 'jellyconnect.server.v1';
const KEY_DEVICE_ID = 'jellyconnect.deviceId.v1';

export async function loadServerConfig(): Promise<ServerConfig | null> {
  const raw = await AsyncStorage.getItem(KEY_SERVER);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ServerConfig>;
    if (
      typeof parsed.externalUrl !== 'string' ||
      typeof parsed.userId !== 'string'
    ) {
      return null;
    }
    return {
      displayName: parsed.displayName ?? '',
      externalUrl: parsed.externalUrl,
      localUrl: parsed.localUrl ?? null,
      serverId: parsed.serverId ?? null,
      serverName: parsed.serverName ?? null,
      username: parsed.username ?? '',
      userId: parsed.userId,
    };
  } catch {
    return null;
  }
}

export async function saveServerConfig(config: ServerConfig): Promise<void> {
  await AsyncStorage.setItem(KEY_SERVER, JSON.stringify(config));
}

function randomId(): string {
  const bytes: string[] = [];
  for (let i = 0; i < 16; i++) {
    bytes.push(
      Math.floor(Math.random() * 256)
        .toString(16)
        .padStart(2, '0'),
    );
  }
  return `jellyconnect-${bytes.join('')}`;
}

/**
 * Identifiant stable de cette installation, envoyé à Jellyfin (DeviceId).
 * Il permet aussi d'exclure notre propre session de la liste des lectures.
 */
export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await AsyncStorage.getItem(KEY_DEVICE_ID);
  if (existing) {
    return existing;
  }
  const id = randomId();
  await AsyncStorage.setItem(KEY_DEVICE_ID, id);
  return id;
}
