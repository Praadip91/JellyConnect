import {
  channelAlert,
  formatBytes,
  formatShare,
  logSeverity,
  perHour,
  summarizeDiagnostics,
} from '../src/domain/diagnostics';
import type { MonitorDiagnostics } from '../src/native/monitor';

describe('Diagnostic du service', () => {
  it('formate les volumes en unités françaises', () => {
    expect(formatBytes(0)).toBe('0 o');
    expect(formatBytes(900)).toBe('900 o');
    expect(formatBytes(933_700)).toBe('912 Ko');
    expect(formatBytes(3.4 * 1024 * 1024)).toBe('3,4 Mo');
    expect(formatBytes(-1)).toBe('—');
    expect(formatBytes(null)).toBe('—');
  });

  it("ramène à l'heure seulement après une minute de mesure", () => {
    expect(perHour(10, 30_000)).toBeNull();
    expect(perHour(10, 600_000)).toBe(60);
  });

  it('calcule une part du temps bornée', () => {
    expect(formatShare(7_000, 300_000)).toBe('2,3 %');
    expect(formatShare(400, 300)).toBe('100,0 %');
    expect(formatShare(1, 0)).toBeNull();
  });

  it('résume les compteurs réels', () => {
    const d: MonitorDiagnostics = {
      running: true,
      startedAt: 1,
      startReason: 'boot',
      elapsedMs: 3_600_000,
      cpuMs: 36_000,
      rxBytes: 1024 * 1024,
      txBytes: 2048,
      socketMessages: 120,
      socketBytes: 900_000,
      httpRequests: 4,
      httpFailures: 0,
      socketConnects: 1,
      socketLosses: 0,
      networkChanges: 0,
      eventsRecorded: 3,
      notificationsPosted: 2,
      wakeLockMs: 18_000,
      wakeLockHeld: false,
    };
    const s = summarizeDiagnostics(d);
    expect(s.cpuShare).toBe('1,0 %');
    expect(s.wakeLockShare).toBe('0,5 %');
    expect(s.rxPerHour).toBe(1024 * 1024);
    expect(s.socketMessagesPerHour).toBe(120);
  });

  it('classe les incidents', () => {
    expect(logSeverity({ at: 0, type: 'socket_lost', detail: null })).toBe(
      'warning',
    );
    expect(logSeverity({ at: 0, type: 'unauthorized', detail: null })).toBe(
      'error',
    );
    expect(logSeverity({ at: 0, type: 'online', detail: 'local' })).toBe('ok');
    expect(logSeverity({ at: 0, type: 'network_change', detail: null })).toBe(
      'info',
    );
  });
});

describe('channelAlert', () => {
  it('traduit l’importance Android', () => {
    expect(channelAlert(5)).toBe('banner');
    expect(channelAlert(4)).toBe('banner');
    expect(channelAlert(3)).toBe('sound');
    expect(channelAlert(2)).toBe('silent');
    expect(channelAlert(1)).toBe('silent');
    expect(channelAlert(0)).toBe('off');
    expect(channelAlert(-1000)).toBe('off');
  });
});
