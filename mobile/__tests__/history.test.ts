import {
  parseEnhancedActivity,
  progressKey,
} from '../src/api/jellyfin/enhanced';
import {
  buildPlayCountsQuery,
  buildPlaysQuery,
  normalizeGuid,
  parseQueryResponse,
  PlaybackReportingError,
  rowToPlay,
  type PrPlay,
  type PrPlayCount,
} from '../src/api/jellyfin/playbackReporting';
import {
  collapseHistory,
  computePercent,
  filterHistory,
  itemMetaFromDto,
  journalStatus,
  mergeHistory,
  parsePrItemName,
  type HistoryEntry,
  type ItemMeta,
  type MergeInput,
} from '../src/domain/history';
import type { JournalPlayback } from '../src/native/monitor';

const U1 = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const U2 = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const I1 = '11111111111111111111111111111111';
const I2 = '22222222222222222222222222222222';
const T0 = Date.UTC(2026, 11, 1, 20, 0, 0);

function play(over: Partial<PrPlay> = {}): PrPlay {
  return {
    ts: T0,
    userId: U1,
    itemId: I1,
    itemType: 'Movie',
    itemName: 'Le Film',
    playbackMethod: 'DirectPlay',
    clientName: 'Jellyfin Web',
    deviceName: 'Chrome',
    playDuration: 3600,
    ...over,
  };
}

function journal(over: Partial<JournalPlayback> = {}): JournalPlayback {
  return {
    uid: 'j1',
    serverId: 's',
    userId: U1,
    userName: 'Alice',
    deviceId: 'd',
    deviceName: 'Chrome',
    client: 'Jellyfin Web',
    itemId: I1,
    itemType: 'Movie',
    title: 'Le Film',
    seriesName: null,
    episodeCode: null,
    year: 2020,
    posterItemId: I1,
    posterTag: null,
    runtimeMs: 7_200_000,
    startedAt: T0,
    startObserved: true,
    endedAt: T0 + 3_600_000,
    isPaused: false,
    lastPositionMs: null,
    maxPositionMs: null,
    maxPercent: 42,
    lastSeenAt: T0,
    playMethod: 'DirectPlay',
    status: 'stopped',
    closeReason: 'ended',
    ...over,
  } as JournalPlayback;
}

function meta(over: Partial<ItemMeta> = {}): ItemMeta {
  return {
    itemId: I1,
    itemType: 'Movie',
    name: 'Le Film',
    seriesName: null,
    seriesId: null,
    episodeCode: null,
    year: 2020,
    runtimeMs: 7_200_000,
    posterItemId: I1,
    posterTag: null,
    played: false,
    playedPercentage: null,
    ...over,
  };
}

function input(over: Partial<MergeInput> = {}): MergeInput {
  return {
    plays: [],
    journal: [],
    counts: null,
    enhanced: null,
    items: new Map(),
    users: new Map([[U1, 'Alice']]),
    lowerBound: 0,
    upperBound: Number.MAX_SAFE_INTEGER,
    ...over,
  };
}

describe('Playback Reporting : requêtes SQL', () => {
  it('construit une requête bornée et filtrée', () => {
    const sql = buildPlaysQuery({
      from: 1_700_000_000_000,
      to: 1_700_086_400_000,
      userId: 'AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA',
      types: ['Movie'],
      limit: 50,
      offset: 100,
    });
    expect(sql).toContain("datetime(1700000000, 'unixepoch', 'localtime')");
    expect(sql).toContain(`UserId = '${U1}'`);
    expect(sql).toContain("ItemType IN ('Movie')");
    expect(sql).toContain('LIMIT 50 OFFSET 100');
  });

  it('refuse tout paramètre non validé', () => {
    const base = { from: 0, to: 1000, limit: 10 };
    expect(() => buildPlaysQuery({ ...base, userId: "x' OR 1=1 --" })).toThrow(
      PlaybackReportingError,
    );
    expect(() =>
      buildPlaysQuery({ ...base, types: ["Movie'); DROP TABLE x; --"] }),
    ).toThrow(PlaybackReportingError);
    expect(() => buildPlaysQuery({ ...base, limit: 1.5 })).toThrow();
    expect(() => buildPlaysQuery({ ...base, from: Number.NaN })).toThrow();
    expect(() => buildPlayCountsQuery([])).toThrow();
    expect(() => normalizeGuid('1234')).toThrow();
  });

  it('dédoublonne les médias des comptes', () => {
    const sql = buildPlayCountsQuery([I1, I1.toUpperCase(), I2]);
    expect(sql).toContain(`ItemId IN ('${I1}', '${I2}')`);
    expect(sql).toContain('GROUP BY UserId, ItemId');
  });
});

describe('Playback Reporting : réponse', () => {
  it('lit « colums » et convertit les lignes', () => {
    const rows = parseQueryResponse({
      colums: [
        'ts',
        'UserId',
        'ItemId',
        'ItemType',
        'ItemName',
        'PlayDuration',
      ],
      results: [['1700000000', U1, I1, 'Movie', 'Film', '120']],
      message: '',
    });
    const p = rowToPlay(rows[0]!);
    expect(p).toMatchObject({
      ts: 1_700_000_000_000,
      userId: U1,
      itemId: I1,
      playDuration: 120,
      playbackMethod: null,
    });
  });

  it('signale une erreur renvoyée en HTTP 200', () => {
    expect(() =>
      parseQueryResponse({ colums: [], results: [], message: 'Error: near x' }),
    ).toThrow(PlaybackReportingError);
    expect(() => parseQueryResponse('oops')).toThrow(PlaybackReportingError);
  });

  it('ignore les lignes incomplètes', () => {
    expect(rowToPlay({ ts: null, userid: U1, itemid: I1 })).toBeNull();
  });
});

describe('Jellyfin Enhanced', () => {
  it('garde les entrées « Watched » et fusionne au maximum', () => {
    const map = parseEnhancedActivity({
      items: [
        {
          activityType: 'Watched',
          userId: U1,
          item: { id: I1 },
          progress: 0.4,
        },
        {
          activityType: 'Watched',
          userId: U1,
          item: { id: I1 },
          progress: 0.7,
          completed: false,
        },
        {
          activityType: 'Requested',
          userId: U1,
          item: { id: I2 },
          progress: 1,
        },
        {
          ActivityType: 'Watched',
          UserId: U2,
          Item: { Id: I2 },
          Completed: true,
        },
      ],
    });
    expect(map.get(progressKey(U1, I1))).toMatchObject({
      progress: 70,
      completed: false,
    });
    expect(map.has(progressKey(U1, I2))).toBe(false);
    expect(map.get(progressKey(U2, I2))?.completed).toBe(true);
  });

  it('tolère une réponse vide ou invalide', () => {
    expect(parseEnhancedActivity(null).size).toBe(0);
    expect(parseEnhancedActivity({ items: 'x' }).size).toBe(0);
  });
});

describe('Historique : métadonnées', () => {
  it('découpe le nom d’épisode de Playback Reporting', () => {
    expect(parsePrItemName('Dark - s01e02 - Mensonges')).toEqual({
      seriesName: 'Dark',
      episodeCode: 'S1:E2',
      title: 'Mensonges',
    });
    expect(parsePrItemName('Le Film')).toEqual({
      seriesName: null,
      episodeCode: null,
      title: 'Le Film',
    });
  });

  it('utilise l’affiche de la série pour un épisode', () => {
    const m = itemMetaFromDto({
      Id: I1,
      Type: 'Episode',
      Name: 'Ep',
      SeriesId: I2,
      SeriesName: 'Dark',
      SeriesPrimaryImageTag: 'tag',
      ParentIndexNumber: 1,
      IndexNumber: 3,
      RunTimeTicks: 36_000_000_000,
      UserData: { Played: true },
    });
    expect(m).toMatchObject({
      posterItemId: I2,
      posterTag: 'tag',
      episodeCode: 'S1:E3',
      runtimeMs: 3_600_000,
      played: true,
    });
  });

  it('distingue arrêt, fin et interruption', () => {
    expect(journalStatus({ status: 'paused', closeReason: null })).toBe(
      'paused',
    );
    expect(journalStatus({ status: 'finished', closeReason: 'ended' })).toBe(
      'finished',
    );
    expect(journalStatus({ status: 'stopped', closeReason: 'ended' })).toBe(
      'stopped',
    );
    expect(
      journalStatus({ status: 'stopped', closeReason: 'disappeared' }),
    ).toBe('interrupted');
  });
});

describe('Historique : pourcentage (§5.2)', () => {
  const count = (n: number, lastTs = T0): PrPlayCount => ({
    userId: U1,
    itemId: I1,
    count: n,
    lastTs,
  });

  it('priorité 1 : le journal', () => {
    expect(
      computePercent(
        play(),
        journal({ maxPercent: 42.4 }),
        count(1),
        null,
        meta(),
      ),
    ).toEqual({ percent: 42, source: 'journal' });
  });

  it('priorité 2 : Jellyfin Enhanced pour une lecture unique', () => {
    const enh = { progress: 63, completed: false, at: null };
    expect(computePercent(play(), null, count(1), enh, meta())).toEqual({
      percent: 63,
      source: 'enhanced',
    });
    expect(
      computePercent(
        play(),
        null,
        count(1),
        { ...enh, completed: true },
        meta(),
      ),
    ).toEqual({ percent: 100, source: 'enhanced' });
  });

  it('priorité 3 : UserData seulement pour la dernière lecture', () => {
    const enh = { progress: 63, completed: false, at: null };
    expect(
      computePercent(play(), null, count(2), enh, meta({ played: true })),
    ).toEqual({ percent: 100, source: 'userdata' });
    expect(
      computePercent(
        play(),
        null,
        count(2),
        null,
        meta({ playedPercentage: 55.2 }),
      ),
    ).toEqual({ percent: 55, source: 'userdata' });
    // Lecture plus ancienne : UserData ne la concerne pas → estimation.
    expect(
      computePercent(
        play(),
        null,
        count(2, T0 + 86_400_000),
        null,
        meta({ played: true }),
      ),
    ).toEqual({ percent: 50, source: 'estimated' });
  });

  it('priorité 4 : estimation par la durée regardée', () => {
    expect(
      computePercent(play({ playDuration: 9000 }), null, null, null, meta()),
    ).toEqual({ percent: 100, source: 'estimated' });
    expect(
      computePercent(play(), null, null, null, meta({ runtimeMs: null })),
    ).toEqual({ percent: null, source: null });
  });
});

describe('Historique : fusion', () => {
  it('rapproche une ligne PR du journal à ±2 min sans doublon', () => {
    const entries = mergeHistory(
      input({
        plays: [play({ ts: T0 + 90_000 })],
        journal: [journal()],
      }),
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      journalUid: 'j1',
      inPlaybackReporting: true,
      percent: 42,
      percentSource: 'journal',
      status: 'stopped',
      startedAt: T0,
      watchedSec: 3600,
    });
  });

  it('ne rapproche pas au-delà de la tolérance', () => {
    const entries = mergeHistory(
      input({ plays: [play({ ts: T0 + 3 * 60_000 })], journal: [journal()] }),
    );
    expect(entries).toHaveLength(2);
    expect(entries.map(e => e.key)).toEqual([
      `pr:${T0 + 180_000}:${U1}|${I1}`,
      'j:j1',
    ]);
  });

  it('accepte un début non observé jusqu’à 6 h plus tôt', () => {
    const entries = mergeHistory(
      input({
        plays: [play({ ts: T0 - 2 * 3600_000 })],
        journal: [journal({ startObserved: false })],
      }),
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]?.journalUid).toBe('j1');
  });

  it('associe chaque lecture du journal une seule fois, à la plus proche', () => {
    const entries = mergeHistory(
      input({
        plays: [play({ ts: T0 + 60_000 }), play({ ts: T0 + 10_000 })],
        journal: [
          journal({ uid: 'a', startedAt: T0 }),
          journal({ uid: 'b', startedAt: T0 + 70_000 }),
        ],
      }),
    );
    expect(entries).toHaveLength(2);
    const uids = entries.map(e => e.journalUid).sort();
    expect(uids).toEqual(['a', 'b']);
  });

  it('filtre les lectures du journal seul par bornes, utilisateur et type', () => {
    const j = [
      journal({ uid: 'in' }),
      journal({ uid: 'old', startedAt: T0 - 86_400_000 }),
      journal({ uid: 'other', userId: U2 }),
      journal({ uid: 'ep', itemType: 'Episode' }),
    ];
    const entries = mergeHistory(
      input({
        journal: j,
        lowerBound: T0 - 3600_000,
        upperBound: T0 + 3600_000,
        userId: U1,
        types: ['Movie'],
      }),
    );
    expect(entries.map(e => e.journalUid)).toEqual(['in']);
    expect(entries[0]?.inPlaybackReporting).toBe(false);
  });

  it('PR seul : « terminé » uniquement si 100 % non estimé', () => {
    const key = progressKey(U1, I1);
    const finished = mergeHistory(
      input({
        plays: [play()],
        counts: new Map([
          [key, { userId: U1, itemId: I1, count: 1, lastTs: T0 }],
        ]),
        items: new Map([[key, meta({ played: true })]]),
      }),
    );
    expect(finished[0]).toMatchObject({ status: 'finished', percent: 100 });
    const estimated = mergeHistory(
      input({
        plays: [play({ playDuration: 9000 })],
        items: new Map([[key, meta()]]),
      }),
    );
    expect(estimated[0]).toMatchObject({
      status: 'unknown',
      percent: 100,
      percentSource: 'estimated',
    });
  });

  it('trie de la plus récente à la plus ancienne', () => {
    const entries = mergeHistory(
      input({
        plays: [
          play({ ts: T0 - 10_000_000, itemId: I2 }),
          play({ ts: T0 + 10_000_000 }),
        ],
      }),
    );
    expect(entries[0]!.startedAt).toBeGreaterThan(entries[1]!.startedAt);
  });
});

describe('Historique : filtres', () => {
  it('filtre par état et recherche sans accents', () => {
    const entries = mergeHistory(
      input({
        plays: [
          play({ itemName: 'Amélie', itemId: I1 }),
          play({ itemName: 'Dark - s01e01 - Secrets', itemId: I2, ts: T0 + 1 }),
        ],
      }),
    );
    expect(filterHistory(entries, { search: 'amelie' })).toHaveLength(1);
    expect(filterHistory(entries, { search: 'DARK' })).toHaveLength(1);
    expect(filterHistory(entries, { statuses: ['finished'] })).toHaveLength(0);
    expect(filterHistory(entries, { statuses: [] })).toHaveLength(2);
  });
});

describe('Historique : regroupement utilisateur + média', () => {
  const h = (over: Partial<HistoryEntry>): HistoryEntry => ({
    key: `k${over.startedAt ?? 0}`,
    startedAt: T0,
    userId: U1,
    userName: 'Alice',
    itemId: I1,
    itemType: 'Movie',
    title: 'Film',
    seriesName: null,
    seriesId: null,
    episodeCode: null,
    year: 2020,
    posterItemId: I1,
    posterTag: null,
    runtimeMs: 6_000_000,
    watchedSec: null,
    client: 'Web',
    deviceName: 'PC',
    playMethod: null,
    percent: null,
    percentSource: null,
    status: 'stopped',
    journalUid: null,
    inPlaybackReporting: true,
    enhanced: null,
    playCount: null,
    ...over,
  });

  it('une seule ligne par utilisateur et média : date récente, % maximal, durée cumulée', () => {
    const out = collapseHistory([
      h({
        startedAt: T0 + 3000,
        percent: 40,
        percentSource: 'journal',
        watchedSec: 600,
        deviceName: 'TV',
        status: 'stopped',
      }),
      h({
        startedAt: T0 + 2000,
        percent: 75,
        percentSource: 'journal',
        watchedSec: 1200,
      }),
      h({ startedAt: T0 + 1000, percent: 20, percentSource: 'journal' }),
      h({ startedAt: T0 + 500, userId: U2, userName: 'Bob' }),
      h({ startedAt: T0 + 400, itemId: I2 }),
    ]);
    expect(out).toHaveLength(3);
    const g = out[0]!;
    expect(g.startedAt).toBe(T0 + 3000);
    expect(g.deviceName).toBe('TV');
    expect(g.percent).toBe(75);
    expect(g.watchedSec).toBe(1800);
    expect(g.sessions).toHaveLength(3);
    expect(g.sessions!.map(s => s.startedAt)).toEqual([
      T0 + 3000,
      T0 + 2000,
      T0 + 1000,
    ]);
    expect(out[1]!.sessions).toHaveLength(1);
  });

  it('un % exact l’emporte sur une estimation plus haute', () => {
    const [g] = collapseHistory([
      h({ startedAt: T0 + 2, percent: 30, percentSource: 'journal' }),
      h({ startedAt: T0 + 1, percent: 90, percentSource: 'estimated' }),
    ]);
    expect(g!.percent).toBe(30);
    expect(g!.percentSource).toBe('journal');
  });

  it('état : en cours si la dernière séance l’est, sinon terminé si une séance l’a été', () => {
    const [finished] = collapseHistory([
      h({ startedAt: T0 + 2, status: 'stopped' }),
      h({ startedAt: T0 + 1, status: 'finished' }),
    ]);
    expect(finished!.status).toBe('finished');
    const [playing] = collapseHistory([
      h({ startedAt: T0 + 2, status: 'paused' }),
      h({ startedAt: T0 + 1, status: 'finished' }),
    ]);
    expect(playing!.status).toBe('paused');
  });

  it('clés uniques après regroupement', () => {
    const out = collapseHistory([
      h({ startedAt: T0 + 1 }),
      h({ startedAt: T0 + 2, itemId: I2 }),
    ]);
    expect(new Set(out.map(e => e.key)).size).toBe(2);
  });
});
