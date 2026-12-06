import type { PrPlay } from '../src/api/jellyfin/playbackReporting';
import {
  allowedGranularities,
  bucketStart,
  customPeriod,
  defaultGranularity,
  groupSeries,
  methodOf,
  parseFrenchDate,
  presetPeriod,
  summarize,
  timeline,
  type EpisodeSeries,
} from '../src/domain/stats';

const U1 = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const U2 = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const M1 = '11111111111111111111111111111111';
const E1 = '22222222222222222222222222222222';
const E2 = '33333333333333333333333333333333';
const E3 = '44444444444444444444444444444444';
const S1 = '99999999999999999999999999999999';

const at = (y: number, m: number, d: number, h = 12) =>
  new Date(y, m - 1, d, h).getTime();

function play(over: Partial<PrPlay>): PrPlay {
  return {
    ts: at(2026, 12, 1, 21),
    userId: U1,
    itemId: M1,
    itemType: 'Movie',
    itemName: 'Le Film',
    playbackMethod: 'DirectPlay',
    clientName: 'Jellyfin Android',
    deviceName: 'Z Flip 5',
    playDuration: 600,
    ...over,
  };
}

describe('Périodes', () => {
  const now = new Date(2026, 11, 3, 15, 30);

  it('les préréglages incluent la journée en cours', () => {
    const p7 = presetPeriod('7d', now);
    expect(p7.from).toBe(new Date(2026, 10, 27).getTime());
    expect(p7.to).toBe(new Date(2026, 11, 4).getTime());
    expect(presetPeriod('12m', now).from).toBe(new Date(2025, 11, 4).getTime());
  });

  it('valide les dates JJ/MM/AAAA', () => {
    expect(parseFrenchDate('29/02/2026')).toBeNull();
    expect(parseFrenchDate('1/3/2026')?.getTime()).toBe(
      new Date(2026, 2, 1).getTime(),
    );
    expect(parseFrenchDate('2026-03-01')).toBeNull();
  });

  it('contrôle la période personnalisée', () => {
    expect(customPeriod('x', '01/12/2026', now)).toBe('invalidFrom');
    expect(customPeriod('01/12/2026', '31/02/2026', now)).toBe('invalidTo');
    expect(customPeriod('02/12/2026', '01/12/2026', now)).toBe('order');
    expect(customPeriod('10/12/2026', '20/12/2026', now)).toBe('future');
    expect(customPeriod('01/12/2026', '01/12/2026', now)).toEqual({
      from: new Date(2026, 11, 1).getTime(),
      to: new Date(2026, 11, 2).getTime(),
    });
  });

  it('choisit une granularité adaptée', () => {
    expect(defaultGranularity(presetPeriod('7d', now))).toBe('day');
    expect(defaultGranularity(presetPeriod('90d', now))).toBe('week');
    expect(defaultGranularity(presetPeriod('12m', now))).toBe('month');
    expect(allowedGranularities(presetPeriod('7d', now))).toEqual(['day']);
    expect(allowedGranularities(presetPeriod('12m', now))).toEqual([
      'week',
      'month',
    ]);
  });

  it('les semaines commencent le lundi', () => {
    // 03/12/2026 est un jeudi → lundi 30/11/2026.
    expect(bucketStart(at(2026, 12, 3), 'week')).toBe(
      new Date(2026, 10, 30).getTime(),
    );
    expect(bucketStart(at(2026, 12, 3), 'month')).toBe(
      new Date(2026, 11, 1).getTime(),
    );
  });
});

describe('Statistiques', () => {
  const plays: PrPlay[] = [
    play({ playDuration: 5400 }),
    play({
      userId: U2,
      playDuration: 1800,
      playbackMethod: 'Transcode (v:h264)',
    }),
    play({
      itemId: E1,
      itemType: 'Episode',
      itemName: 'Dark - s01e01 - Secrets',
      playDuration: 3000,
      ts: at(2026, 12, 2, 8),
      playbackMethod: 'DirectStream',
    }),
    play({
      itemId: E2,
      itemType: 'Episode',
      itemName: 'Dark - s01e02 - Mensonges',
      playDuration: 3000,
      userId: U2,
    }),
    play({
      itemId: E3,
      itemType: 'Episode',
      itemName: 'Lupin - s01e01 - Chapitre 1',
      playDuration: 100,
      playbackMethod: null,
    }),
  ];

  it('agrège sans rien inventer', () => {
    const s = summarize(plays);
    expect(s.plays).toBe(5);
    expect(s.seconds).toBe(13_300);
    expect(s.users).toBe(2);
    expect(s.items).toBe(4);
    expect(s.movies).toEqual({ count: 2, seconds: 7200 });
    expect(s.episodes).toEqual({ count: 3, seconds: 6100 });
    expect(s.byUser[0]).toMatchObject({ userId: U1, count: 3, seconds: 8500 });
    expect(s.topMovies[0]).toMatchObject({ itemId: M1, count: 2, users: 2 });
    expect(s.methods).toEqual({
      DirectPlay: 2,
      DirectStream: 1,
      Transcode: 1,
      Other: 1,
    });
    expect(s.hours[21]).toBe(4);
    expect(s.hours[8]).toBe(1);
    expect(s.clients[0]?.name).toBe('Jellyfin Android · Z Flip 5');
  });

  it('reconnaît les méthodes de lecture', () => {
    expect(methodOf('Transcode (v:direct a:aac)')).toBe('Transcode');
    expect(methodOf('DirectPlay')).toBe('DirectPlay');
    expect(methodOf(null)).toBe('Other');
  });

  it('regroupe les épisodes par série, par nom si l’épisode a disparu', () => {
    const s = summarize(plays);
    const seriesOf = new Map<string, EpisodeSeries>([
      [
        E1,
        { seriesId: S1, seriesName: 'Dark', posterItemId: S1, posterTag: 't' },
      ],
    ]);
    const top = groupSeries(s.episodeItems, plays, seriesOf);
    // E2 n'est plus dans la bibliothèque : groupé sous le nom « Dark » (clé distincte).
    expect(top.map(t => [t.name, t.count, t.seconds])).toEqual([
      ['Dark', 1, 3000],
      ['Dark', 1, 3000],
      ['Lupin', 1, 100],
    ]);
    expect(top.find(t => t.key === `id:${S1}`)?.posterTag).toBe('t');
  });

  it('chronologie : tous les intervalles, zéro compris', () => {
    const period = {
      from: new Date(2026, 10, 30).getTime(),
      to: new Date(2026, 11, 4).getTime(),
    };
    const buckets = timeline(plays, period, 'day');
    expect(buckets).toHaveLength(4);
    expect(buckets.map(b => b.count)).toEqual([0, 4, 1, 0]);
    expect(buckets[2]?.seconds).toBe(3000);
  });
});
