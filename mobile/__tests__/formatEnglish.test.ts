import { resolveLang, setFormatLocale } from '../src/i18n/locale';
import {
  formatBitrate,
  formatDurationHuman,
  formatRelative,
} from '../src/utils/format';

describe('formats en anglais', () => {
  beforeAll(() => setFormatLocale('en', 'en-US'));
  afterAll(() => setFormatLocale('fr', 'fr-FR'));

  it('formatDurationHuman', () => {
    expect(formatDurationHuman(134 * 60_000)).toBe('2h 14m');
    expect(formatDurationHuman(120 * 60_000)).toBe('2h');
  });

  it('formatRelative', () => {
    const now = new Date('2026-12-03T12:00:00Z');
    expect(formatRelative(new Date('2026-12-03T11:59:30Z'), now)).toBe(
      'just now',
    );
    expect(formatRelative(new Date('2026-12-03T11:55:00Z'), now)).toBe(
      '5 min ago',
    );
    expect(formatRelative(new Date('2026-12-03T09:00:00Z'), now)).toBe(
      '3h ago',
    );
  });

  it('formatBitrate utilise le point décimal', () => {
    expect(formatBitrate(12_500_000)).toContain('.');
  });
});

it('resolveLang : français si la langue effective est le français, anglais sinon', () => {
  expect(resolveLang('fr-FR')).toBe('fr');
  expect(resolveLang('fr-CA')).toBe('fr');
  expect(resolveLang('en-GB')).toBe('en');
  expect(resolveLang('de-DE')).toBe('en');
  expect(resolveLang(null)).toBe('en');
});
