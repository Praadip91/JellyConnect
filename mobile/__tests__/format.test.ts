import {
  formatBitrate,
  formatClock,
  formatDurationHuman,
  formatRelative,
  percent,
  ticksToMs,
} from '../src/utils/format';

it('ticksToMs', () => {
  expect(ticksToMs(10_000)).toBe(1);
  expect(ticksToMs(null)).toBeNull();
  expect(ticksToMs(-5)).toBeNull();
});

it('formatClock', () => {
  expect(formatClock(0)).toBe('0:00');
  expect(formatClock(69_000)).toBe('1:09');
  expect(formatClock(3_909_000)).toBe('1:05:09');
  expect(formatClock(null)).toBe('--:--');
});

it('formatDurationHuman', () => {
  expect(formatDurationHuman(30_000)).toBe('30 s');
  expect(formatDurationHuman(45 * 60_000)).toBe('45 min');
  expect(formatDurationHuman(134 * 60_000)).toBe('2 h 14 min');
  expect(formatDurationHuman(120 * 60_000)).toBe('2 h');
});

it('percent', () => {
  expect(percent(50, 200)).toBe(25);
  expect(percent(300, 200)).toBe(100);
  expect(percent(10, 0)).toBeNull();
  expect(percent(null, 100)).toBeNull();
});

it('formatRelative', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  expect(formatRelative(new Date('2026-12-03T11:59:30Z'), now)).toBe(
    "à l'instant",
  );
  expect(formatRelative(new Date('2026-12-03T11:55:00Z'), now)).toBe(
    'il y a 5 min',
  );
  expect(formatRelative(new Date('2026-12-03T09:00:00Z'), now)).toBe(
    'il y a 3 h',
  );
  expect(formatRelative(new Date('2026-11-30T12:00:00Z'), now)).toBe(
    'il y a 3 j',
  );
});

it('formatBitrate', () => {
  expect(formatBitrate(8_500_000)).toBe('8,5 Mb/s');
  expect(formatBitrate(320_000)).toBe('320 kb/s');
  expect(formatBitrate(0)).toBeNull();
});

describe('formatDayLabel', () => {
  const { formatDayLabel } =
    require('../src/utils/format') as typeof import('../src/utils/format');
  const labels = { today: "Aujourd'hui", yesterday: 'Hier' };
  const now = new Date(2026, 11, 3, 15);
  it('aujourd’hui, hier, puis la date', () => {
    expect(
      formatDayLabel(new Date(2026, 11, 3, 0, 5).getTime(), labels, now),
    ).toBe("Aujourd'hui");
    expect(
      formatDayLabel(new Date(2026, 11, 2, 23).getTime(), labels, now),
    ).toBe('Hier');
    expect(
      formatDayLabel(new Date(2026, 11, 1, 12).getTime(), labels, now),
    ).toMatch(/^Mardi 1 décembre$/);
  });
});
