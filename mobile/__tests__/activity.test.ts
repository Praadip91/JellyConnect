import {
  groupByDay,
  isOpen,
  isResumedStart,
  parseActivityLink,
  playbackSubtitle,
  playbackTitle,
  sessionSpanMs,
  watchedMs,
} from '../src/domain/activity';
import type { JournalEvent } from '../src/native/monitor';
import { monitor, monitorAvailable } from '../src/native/monitor';

const ev = (
  seq: number,
  type: JournalEvent['type'],
  at: number,
): JournalEvent => ({ seq, type, at, positionMs: null, notified: false });

describe('titres', () => {
  it('épisode : série en titre, code et titre en sous-titre', () => {
    const p = {
      seriesName: 'Dark',
      episodeCode: 'S1:E3',
      title: 'Passé et présent',
      year: 2017,
    };
    expect(playbackTitle(p)).toBe('Dark');
    expect(playbackSubtitle(p)).toBe('S1:E3 · Passé et présent');
  });
  it('film : titre et année', () => {
    const p = {
      seriesName: null,
      episodeCode: null,
      title: 'Dune',
      year: 2021,
    };
    expect(playbackTitle(p)).toBe('Dune');
    expect(playbackSubtitle(p)).toBe('2021');
  });
});

describe('watchedMs', () => {
  it('exclut les pauses', () => {
    const events = [
      ev(1, 'start', 0),
      ev(2, 'pause', 10_000),
      ev(3, 'resume', 70_000),
      ev(4, 'stop', 100_000),
    ];
    expect(
      watchedMs({ startedAt: 0, endedAt: 100_000, status: 'stopped' }, events),
    ).toBe(40_000);
  });
  it('lecture ouverte comptée jusqu’à maintenant', () => {
    expect(
      watchedMs(
        { startedAt: 0, endedAt: null, status: 'playing' },
        [ev(1, 'start', 0)],
        30_000,
      ),
    ).toBe(30_000);
  });
  it('lecture en pause : rien après la pause', () => {
    const events = [ev(1, 'start', 0), ev(2, 'pause', 5_000)];
    expect(
      watchedMs(
        { startedAt: 0, endedAt: null, status: 'paused' },
        events,
        60_000,
      ),
    ).toBe(5_000);
  });
  it('début estimé : compte depuis startedAt', () => {
    expect(
      watchedMs({ startedAt: -20_000, endedAt: 10_000, status: 'finished' }, [
        ev(1, 'start', 0),
        ev(2, 'finish', 10_000),
      ]),
    ).toBe(30_000);
  });
  it('ordre des événements par numéro', () => {
    const events = [ev(2, 'stop', 50_000), ev(1, 'start', 0)];
    expect(
      watchedMs({ startedAt: 0, endedAt: 50_000, status: 'stopped' }, events),
    ).toBe(50_000);
  });
});

it('sessionSpanMs inclut les pauses', () => {
  expect(
    sessionSpanMs({
      startedAt: 0,
      endedAt: 90_000,
      lastSeenAt: 80_000,
      status: 'stopped',
    }),
  ).toBe(90_000);
  expect(
    sessionSpanMs({
      startedAt: 0,
      endedAt: null,
      lastSeenAt: 80_000,
      status: 'unknown',
    }),
  ).toBe(80_000);
  expect(
    sessionSpanMs(
      { startedAt: 0, endedAt: null, lastSeenAt: 80_000, status: 'playing' },
      120_000,
    ),
  ).toBe(120_000);
});

it('isOpen', () => {
  expect(isOpen('playing')).toBe(true);
  expect(isOpen('paused')).toBe(true);
  expect(isOpen('stopped')).toBe(false);
  expect(isOpen('finished')).toBe(false);
});

it('groupByDay regroupe les lectures consécutives du même jour', () => {
  const d1 = new Date(2026, 11, 3, 20).getTime();
  const d1b = new Date(2026, 11, 3, 9).getTime();
  const d2 = new Date(2026, 11, 2, 22).getTime();
  const sections = groupByDay([
    { startedAt: d1 },
    { startedAt: d1b },
    { startedAt: d2 },
  ]);
  expect(sections.map(s => [s.key, s.data.length])).toEqual([
    ['2026-12-03', 2],
    ['2026-12-02', 1],
  ]);
});

describe('parseActivityLink', () => {
  it('extrait l’identifiant', () => {
    expect(parseActivityLink('jellyconnect://activity/abc-123')).toBe(
      'abc-123',
    );
    expect(parseActivityLink('jellyconnect://activity/a%7Cb?x=1')).toBe('a|b');
  });
  it('rejette les autres liens', () => {
    expect(parseActivityLink(null)).toBeNull();
    expect(parseActivityLink('https://example.org/activity/1')).toBeNull();
    expect(parseActivityLink('jellyconnect://other/1')).toBeNull();
    expect(parseActivityLink('jellyconnect://activity/%E0%A4%A')).toBeNull();
  });
});

describe('pont natif absent (hors Android)', () => {
  it('ne renvoie aucune donnée inventée', async () => {
    expect(monitorAvailable).toBe(false);
    await expect(monitor.listPlaybacks('srv', 10)).resolves.toEqual([]);
    await expect(monitor.getPlayback('x')).resolves.toBeNull();
    await expect(monitor.getStatus()).resolves.toBeNull();
    expect(() => monitor.onJournalChanged(() => {})()).not.toThrow();
  });
});

describe('Reprise après arrêt', () => {
  it('un début à partir d’une position enregistrée est une reprise', () => {
    expect(isResumedStart({ type: 'start', positionMs: 30 * 60_000 })).toBe(
      true,
    );
    expect(isResumedStart({ type: 'start', positionMs: 2_000 })).toBe(false);
    expect(isResumedStart({ type: 'start', positionMs: null })).toBe(false);
    expect(isResumedStart({ type: 'resume', positionMs: 30 * 60_000 })).toBe(
      false,
    );
  });
});
