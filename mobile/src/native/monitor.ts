import {
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';

/**
 * Pont vers le service de surveillance natif (Kotlin, module « JellyconnectMonitor »).
 * Hors Android (tests Jest), le module est absent : les appels deviennent sans effet
 * et les lectures renvoient des listes vides — jamais de données inventées.
 */

export type EventTypeCode =
  | 'start'
  | 'pause'
  | 'resume'
  | 'finish'
  | 'stop'
  | 'unknown';
export type NotifiableEvent = Exclude<EventTypeCode, 'unknown'>;
export const NOTIFIABLE_EVENTS: NotifiableEvent[] = [
  'start',
  'pause',
  'resume',
  'finish',
  'stop',
];

export type PlaybackStatus =
  | 'playing'
  | 'paused'
  | 'finished'
  | 'stopped'
  | 'unknown';
export type CloseReason = 'ended' | 'chained' | 'disappeared' | 'gap';

export interface JournalPlayback {
  uid: string;
  serverId: string;
  userId: string;
  userName: string;
  deviceId: string;
  deviceName: string;
  client: string;
  itemId: string;
  itemType: string;
  title: string;
  seriesName: string | null;
  episodeCode: string | null;
  year: number | null;
  posterItemId: string;
  posterTag: string | null;
  runtimeMs: number | null;
  startedAt: number;
  /** false : lecture déjà en cours au démarrage de la surveillance (début estimé). */
  startObserved: boolean;
  endedAt: number | null;
  isPaused: boolean;
  lastPositionMs: number | null;
  maxPositionMs: number | null;
  maxPercent: number | null;
  lastSeenAt: number;
  playMethod: string | null;
  status: PlaybackStatus;
  closeReason: CloseReason | null;
}

export interface JournalEvent {
  seq: number;
  type: EventTypeCode;
  at: number;
  positionMs: number | null;
  notified: boolean;
}

export interface JournalPlaybackDetail extends JournalPlayback {
  events: JournalEvent[];
}

export type MonitorConnection =
  | 'websocket'
  | 'polling'
  | 'offline'
  | 'unauthorized'
  | 'stopped';

export interface MonitorStatus {
  running: boolean;
  connection: MonitorConnection;
  route: 'local' | 'external' | null;
  activePlays: number;
  lastDataAt: number | null;
  lastError: string | null;
  notificationsAllowed?: boolean;
  ignoringBatteryOptimizations?: boolean;
  manufacturer?: string;
}

/** Compteurs réels du service depuis son dernier démarrage (phase 5). */
export interface MonitorDiagnostics {
  running: boolean;
  startedAt: number;
  startReason: string;
  elapsedMs: number;
  cpuMs: number;
  rxBytes: number;
  txBytes: number;
  socketMessages: number;
  socketBytes: number;
  httpRequests: number;
  httpFailures: number;
  socketConnects: number;
  socketLosses: number;
  networkChanges: number;
  eventsRecorded: number;
  notificationsPosted: number;
  wakeLockMs: number;
  wakeLockHeld: boolean;
}

export type ServiceLogType =
  | 'service_start'
  | 'service_stop'
  | 'online'
  | 'offline'
  | 'unauthorized'
  | 'socket_open'
  | 'socket_lost'
  | 'network_change';

export interface ServiceLogEntry {
  at: number;
  type: ServiceLogType | string;
  detail: string | null;
}

export type UserFilterMode = 'all' | 'only' | 'except';

export interface NotificationPrefs {
  enabled: boolean;
  types: Record<NotifiableEvent, boolean>;
  userFilter: UserFilterMode;
  userIds: string[];
}

export interface MonitorConfigInput {
  serverId: string;
  externalUrl: string;
  localUrl: string | null;
  userId: string;
  deviceId: string;
  deviceName: string;
  appVersion: string;
  token: string;
}

/** Importance Android effective d'un canal (NotificationManager.IMPORTANCE_*). */
export interface NotificationChannelState {
  id: string;
  name: string;
  importance: number;
}

export interface NotificationState {
  enabled: boolean;
  /** Autorisation spéciale « Apparaître au premier plan » (inutile aux bannières Android). */
  overlay: boolean;
  channels: NotificationChannelState[];
}

interface NativeMonitor {
  configure(options: MonitorConfigInput): Promise<boolean>;
  clear(): Promise<null>;
  setUiVisible(visible: boolean): void;
  getStatus(): Promise<MonitorStatus>;
  getDiagnostics(): Promise<MonitorDiagnostics>;
  getServiceLog(limit: number): Promise<ServiceLogEntry[]>;
  getNotificationPrefs(): Promise<NotificationPrefs>;
  setNotificationPrefs(prefs: Partial<NotificationPrefs>): Promise<null>;
  listPlaybacks(
    serverId: string,
    limit: number,
    beforeStartedAt: number,
  ): Promise<JournalPlayback[]>;
  listPlaybacksBetween(
    serverId: string,
    from: number,
    to: number,
    limit: number,
  ): Promise<JournalPlayback[]>;
  getPlayback(uid: string): Promise<JournalPlaybackDetail | null>;
  requestIgnoreBatteryOptimizations(): Promise<boolean>;
  openAppSettings(): Promise<boolean>;
  openNotificationSettings(): Promise<boolean>;
  getNotificationState(): Promise<NotificationState>;
  openChannelSettings(channelId: string): Promise<boolean>;
  getAppLanguage(): Promise<AppLanguage>;
  setAppLanguage(choice: LanguageChoice): Promise<AppLanguage>;
  getConstants?: () => Partial<AppLanguage>;
  appLocale?: string;
  languageChoice?: LanguageChoice;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

const native: NativeMonitor | undefined =
  Platform.OS === 'android' ? NativeModules.JellyconnectMonitor : undefined;
const emitter = native
  ? new NativeEventEmitter(NativeModules.JellyconnectMonitor)
  : null;

export const monitorAvailable = native != null;

/** "" = langue du téléphone. */
export type LanguageChoice = '' | 'fr' | 'en';

export interface AppLanguage {
  /** Langue effective de l'application côté Android, ex. « fr-FR », « en-GB ». */
  appLocale: string;
  languageChoice: LanguageChoice;
}

/** Langue au lancement (constantes du module natif, lues sans attendre). */
export function initialAppLanguage(): AppLanguage | null {
  if (!native) {
    return null;
  }
  const c = native.getConstants?.() ?? {};
  const appLocale = c.appLocale ?? native.appLocale;
  if (!appLocale) {
    return null;
  }
  return {
    appLocale,
    languageChoice: c.languageChoice ?? native.languageChoice ?? '',
  };
}

export const monitor = {
  configure: (options: MonitorConfigInput) =>
    native?.configure(options) ?? Promise.resolve(false),
  clear: () => native?.clear() ?? Promise.resolve(null),
  getAppLanguage: (): Promise<AppLanguage | null> =>
    native?.getAppLanguage() ?? Promise.resolve(null),
  setAppLanguage: (choice: LanguageChoice): Promise<AppLanguage | null> =>
    native?.setAppLanguage(choice) ?? Promise.resolve(null),
  setUiVisible: (visible: boolean) => native?.setUiVisible(visible),
  getStatus: (): Promise<MonitorStatus | null> =>
    native?.getStatus() ?? Promise.resolve(null),
  getDiagnostics: (): Promise<MonitorDiagnostics | null> =>
    native?.getDiagnostics() ?? Promise.resolve(null),
  getServiceLog: (limit = 100): Promise<ServiceLogEntry[]> =>
    native?.getServiceLog(limit) ?? Promise.resolve([]),
  getNotificationPrefs: (): Promise<NotificationPrefs | null> =>
    native?.getNotificationPrefs() ?? Promise.resolve(null),
  setNotificationPrefs: (prefs: Partial<NotificationPrefs>) =>
    native?.setNotificationPrefs(prefs) ?? Promise.resolve(null),
  listPlaybacks: (
    serverId: string,
    limit: number,
    beforeStartedAt?: number,
  ): Promise<JournalPlayback[]> =>
    native?.listPlaybacks(serverId, limit, beforeStartedAt ?? 0) ??
    Promise.resolve([]),
  /** Lectures commencées dans [from, to[ (ms epoch). */
  listPlaybacksBetween: (
    serverId: string,
    from: number,
    to: number,
    limit = 2000,
  ): Promise<JournalPlayback[]> =>
    native?.listPlaybacksBetween(serverId, from, to, limit) ??
    Promise.resolve([]),
  getPlayback: (uid: string): Promise<JournalPlaybackDetail | null> =>
    native?.getPlayback(uid) ?? Promise.resolve(null),
  requestIgnoreBatteryOptimizations: () =>
    native?.requestIgnoreBatteryOptimizations() ?? Promise.resolve(false),
  openAppSettings: () => native?.openAppSettings() ?? Promise.resolve(false),
  openNotificationSettings: () =>
    native?.openNotificationSettings() ?? Promise.resolve(false),
  getNotificationState: (): Promise<NotificationState | null> =>
    native?.getNotificationState() ?? Promise.resolve(null),
  openChannelSettings: (channelId: string) =>
    native?.openChannelSettings(channelId) ?? Promise.resolve(false),

  onJournalChanged(listener: () => void): () => void {
    const sub = emitter?.addListener('JellyconnectJournalChanged', listener);
    return () => sub?.remove();
  },
  onStatusChanged(listener: (status: MonitorStatus) => void): () => void {
    const sub = emitter?.addListener(
      'JellyconnectStatusChanged',
      (...args: readonly unknown[]) => listener(args[0] as MonitorStatus),
    );
    return () => sub?.remove();
  },
};

/** Android 13+ : permission d'afficher des notifications. Avant Android 13, accordée d'office. */
export async function notificationPermissionGranted(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) {
    return true;
  }
  return PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );
}

export type PermissionResult = 'granted' | 'denied' | 'blocked';

export async function requestNotificationPermission(): Promise<PermissionResult> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) {
    return 'granted';
  }
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );
  if (result === PermissionsAndroid.RESULTS.GRANTED) {
    return 'granted';
  }
  return result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
    ? 'blocked'
    : 'denied';
}
