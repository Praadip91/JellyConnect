import type { MonitorDiagnostics, ServiceLogEntry } from '../native/monitor';

/** « 0 o », « 912 Ko », « 3,4 Mo », « 1,2 Go » (base 1024, virgule française). */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) {
    return '—';
  }
  const units = ['o', 'Ko', 'Mo', 'Go'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${value.toFixed(digits).replace('.', ',')} ${units[unit]}`;
}

/** Quantité ramenée à l'heure ; null tant que la mesure est trop courte (moins d'une minute). */
export function perHour(value: number, elapsedMs: number): number | null {
  if (!Number.isFinite(value) || elapsedMs < 60_000) {
    return null;
  }
  return (value * 3_600_000) / elapsedMs;
}

/** Part du temps, en pourcentage avec une décimale (« 0,8 % ») ; null si la durée est inconnue. */
export function formatShare(partMs: number, elapsedMs: number): string | null {
  if (elapsedMs <= 0 || !Number.isFinite(partMs) || partMs < 0) {
    return null;
  }
  const pct = Math.min(100, (partMs * 100) / elapsedMs);
  return `${pct.toFixed(1).replace('.', ',')} %`;
}

export interface DiagnosticsSummary {
  cpuShare: string | null;
  wakeLockShare: string | null;
  rxPerHour: number | null;
  txPerHour: number | null;
  socketMessagesPerHour: number | null;
}

export function summarizeDiagnostics(
  d: MonitorDiagnostics,
): DiagnosticsSummary {
  return {
    cpuShare: formatShare(d.cpuMs, d.elapsedMs),
    wakeLockShare: formatShare(d.wakeLockMs, d.elapsedMs),
    rxPerHour: perHour(d.rxBytes, d.elapsedMs),
    txPerHour: perHour(d.txBytes, d.elapsedMs),
    socketMessagesPerHour: perHour(d.socketMessages, d.elapsedMs),
  };
}

/** Gravité d'un incident du service, pour la couleur de la pastille. */
export function logSeverity(
  entry: ServiceLogEntry,
): 'ok' | 'warning' | 'error' | 'info' {
  switch (entry.type) {
    case 'online':
    case 'socket_open':
    case 'service_start':
      return 'ok';
    case 'offline':
    case 'socket_lost':
      return 'warning';
    case 'unauthorized':
    case 'service_stop':
      return 'error';
    default:
      return 'info';
  }
}

/** Comportement d'un canal selon son importance Android : bannière, son seul, silencieux, désactivé. */
export type ChannelAlert = 'banner' | 'sound' | 'silent' | 'off';

export function channelAlert(importance: number): ChannelAlert {
  if (importance >= 4) {
    return 'banner';
  }
  if (importance === 3) {
    return 'sound';
  }
  if (importance >= 1) {
    return 'silent';
  }
  return 'off';
}
