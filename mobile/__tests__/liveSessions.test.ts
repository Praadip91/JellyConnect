import type { SessionInfoDto } from '../src/api/jellyfin/types';
import {
  countSessions,
  extrapolatePositionMs,
  formatEpisodeCode,
  progressPercent,
  toLiveSessions,
} from '../src/domain/liveSessions';

const MIN = 60_000 * 10_000; // 1 min en ticks

const episode: SessionInfoDto = {
  Id: 's1',
  UserId: 'u1',
  UserName: 'Alice',
  DeviceName: 'TV salon',
  DeviceId: 'tv-1',
  Client: 'Jellyfin Android TV',
  NowPlayingItem: {
    Id: 'ep1',
    Name: 'Episode 27',
    Type: 'Episode',
    SeriesName: 'Brothers and Sisters',
    SeriesId: 'series1',
    SeriesPrimaryImageTag: 'stag',
    ParentIndexNumber: 1,
    IndexNumber: 27,
    RunTimeTicks: 40 * MIN,
    ImageTags: { Primary: 'eptag' },
  },
  PlayState: {
    PositionTicks: 10 * MIN,
    IsPaused: false,
    PlayMethod: 'Transcode',
  },
  TranscodingInfo: {
    VideoCodec: 'h264',
    AudioCodec: 'aac',
    HardwareAccelerationType: 'qsv',
    TranscodeReasons: ['VideoCodecNotSupported'],
  },
};

const movie: SessionInfoDto = {
  Id: 's2',
  UserName: 'Daniel',
  DeviceId: 'phone-1',
  NowPlayingItem: {
    Id: 'm1',
    Name: 'Inception',
    Type: 'Movie',
    ProductionYear: 2010,
    RunTimeTicks: 148 * MIN,
    ImageTags: { Primary: 'mtag' },
  },
  PlayState: {
    PositionTicks: 74 * MIN,
    IsPaused: true,
    PlayMethod: 'DirectPlay',
  },
};

const idle: SessionInfoDto = { Id: 's3', UserName: 'Idle', DeviceId: 'x' };
const own: SessionInfoDto = { ...movie, Id: 's4', DeviceId: 'jellyconnect-me' };

describe('toLiveSessions', () => {
  const list = toLiveSessions([movie, idle, episode, own], {
    ownDeviceId: 'jellyconnect-me',
    now: 1000,
  });

  it('ignore les sessions sans média et notre propre appareil', () => {
    expect(list.map(s => s.sessionId)).toEqual(['s1', 's2']); // lecture avant pause
  });

  it('utilise l’affiche de la série et le code d’épisode', () => {
    const ep = list[0]!;
    expect(ep.posterItemId).toBe('series1');
    expect(ep.posterTag).toBe('stag');
    expect(ep.subtitle).toBe('Brothers and Sisters — S1:E27');
    expect(ep.transcode?.hardware).toBe('qsv');
    expect(ep.positionMs).toBe(10 * 60_000);
  });

  it('film : affiche propre, pas de transcodage, pause', () => {
    const m = list[1]!;
    expect(m.posterItemId).toBe('m1');
    expect(m.isPaused).toBe(true);
    expect(m.transcode).toBeNull();
    expect(m.year).toBe(2010);
  });

  it('pause ≠ arrêt : une session en pause reste listée', () => {
    expect(list.some(s => s.sessionId === 's2' && s.isPaused)).toBe(true);
  });
});

describe('extrapolation', () => {
  const base = { positionMs: 60_000, durationMs: 120_000, observedAt: 0 };
  it('avance en lecture', () =>
    expect(extrapolatePositionMs({ ...base, isPaused: false }, 30_000)).toBe(
      90_000,
    ));
  it('reste fixe en pause', () =>
    expect(extrapolatePositionMs({ ...base, isPaused: true }, 30_000)).toBe(
      60_000,
    ));
  it('ne dépasse pas la durée', () =>
    expect(extrapolatePositionMs({ ...base, isPaused: false }, 999_999)).toBe(
      120_000,
    ));
  it('pourcentage', () =>
    expect(progressPercent({ ...base, isPaused: true }, 0)).toBe(50));
});

it('countSessions', () => {
  const c = countSessions(toLiveSessions([episode, movie]));
  expect(c).toEqual({
    total: 2,
    playing: 1,
    paused: 1,
    transcode: 1,
    directStream: 0,
    directPlay: 1,
  });
});

it('formatEpisodeCode', () => {
  expect(formatEpisodeCode(1, 27)).toBe('S1:E27');
  expect(formatEpisodeCode(null, 3)).toBe('E3');
  expect(formatEpisodeCode(null, null)).toBeNull();
});
