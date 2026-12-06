import { detectPlugins } from '../src/domain/plugins';

it('détecte Playback Reporting et Jellyfin Enhanced', () => {
  const r = detectPlugins([
    { Name: 'Playback Reporting', Status: 'Active', Version: '19.0.0.0' },
    { Name: 'Jellyfin Enhanced', Status: 'Restart' },
    { Name: 'TMDb', Status: 'Active' },
  ]);
  expect(r.known.map(k => [k.plugin.key, !!k.installed, k.active])).toEqual([
    ['playbackReporting', true, true],
    ['jellyfinEnhanced', true, false],
  ]);
  expect(r.others).toHaveLength(1);
});

it('extension absente', () => {
  const r = detectPlugins([]);
  expect(r.known.every(k => k.installed === null)).toBe(true);
});
