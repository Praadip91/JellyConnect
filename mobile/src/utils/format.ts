import { currentLang, dateFormat, decimal } from '../i18n/locale';

/** Jellyfin exprime les durées en ticks : 1 tick = 100 ns, 10 000 ticks = 1 ms. */
export const TICKS_PER_MS = 10_000;

export function ticksToMs(ticks: number | null | undefined): number | null {
  if (ticks == null || !Number.isFinite(ticks) || ticks < 0) {
    return null;
  }
  return Math.floor(ticks / TICKS_PER_MS);
}

/** 1 h 05 min 09 s → « 1:05:09 » ; moins d'une heure → « 5:09 ». */
export function formatClock(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) {
    return '--:--';
  }
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  }
  return `${m}:${ss}`;
}

/** Durée lisible : « 2 h 14 min », « 45 min », « 30 s » (anglais : « 2h 14m », « 45 min », « 30 s »). */
export function formatDurationHuman(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) {
    return '—';
  }
  const totalMinutes = Math.floor(ms / 60_000);
  if (totalMinutes === 0) {
    return `${Math.floor(ms / 1000)} s`;
  }
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) {
    return `${m} min`;
  }
  if (currentLang() === 'en') {
    return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}m`;
  }
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')} min`;
}

/** Pourcentage entier borné à [0, 100], ou null si la durée est inconnue. */
export function percent(
  position: number | null | undefined,
  total: number | null | undefined,
): number | null {
  if (
    position == null ||
    total == null ||
    !Number.isFinite(position) ||
    !Number.isFinite(total) ||
    total <= 0
  ) {
    return null;
  }
  return Math.min(100, Math.max(0, Math.round((position / total) * 100)));
}

const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
const DATE_TIME: Intl.DateTimeFormatOptions = {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
};

export function formatTime(date: Date | null | undefined): string {
  return date && !Number.isNaN(date.getTime())
    ? dateFormat(TIME).format(date)
    : '—';
}

export function formatDateTime(date: Date | null | undefined): string {
  return date && !Number.isNaN(date.getTime())
    ? dateFormat(DATE_TIME).format(date)
    : '—';
}

/** « à l'instant », « il y a 5 min », « il y a 2 h », « il y a 3 j ». */
export function formatRelative(
  date: Date | null | undefined,
  now: Date = new Date(),
): string {
  if (!date || Number.isNaN(date.getTime())) {
    return '—';
  }
  const diffSec = Math.max(
    0,
    Math.round((now.getTime() - date.getTime()) / 1000),
  );
  const en = currentLang() === 'en';
  if (diffSec < 60) {
    return en ? 'just now' : "à l'instant";
  }
  const min = Math.floor(diffSec / 60);
  if (min < 60) {
    return en ? `${min} min ago` : `il y a ${min} min`;
  }
  const h = Math.floor(min / 60);
  if (h < 24) {
    return en ? `${h}h ago` : `il y a ${h} h`;
  }
  const d = Math.floor(h / 24);
  return en ? `${d}d ago` : `il y a ${d} j`;
}

/** Parse une date ISO Jellyfin ; renvoie null si absente ou invalide. */
export function parseDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatBitrate(bps: number | null | undefined): string | null {
  if (bps == null || !Number.isFinite(bps) || bps <= 0) {
    return null;
  }
  const mbps = bps / 1_000_000;
  return mbps >= 1
    ? `${decimal(mbps.toFixed(1))} Mb/s`
    : `${Math.round(bps / 1000)} kb/s`;
}

const DAY: Intl.DateTimeFormatOptions = {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
};

/** « Aujourd'hui », « Hier » ou « lundi 1 décembre » (libellés fournis par l'appelant pour la traduction). */
export function formatDayLabel(
  timestamp: number,
  labels: { today: string; yesterday: string },
  now: Date = new Date(),
): string {
  const d = new Date(timestamp);
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  if (timestamp >= startOfToday) {
    return labels.today;
  }
  if (timestamp >= startOfToday - 86_400_000) {
    return labels.yesterday;
  }
  const text = dateFormat(DAY).format(d);
  return text.charAt(0).toUpperCase() + text.slice(1);
}
