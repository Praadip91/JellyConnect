import {
  isPrivateHost,
  normalizeServerUrl,
  toWebSocketUrl,
} from '../src/api/jellyfin/url';

describe('normalizeServerUrl', () => {
  it('ajoute https pour un nom public et retire le / final', () => {
    expect(normalizeServerUrl(' jellyfin.exemple.fr/ ')).toEqual({
      ok: true,
      url: 'https://jellyfin.exemple.fr',
    });
  });
  it('ajoute http pour une adresse privée avec port', () => {
    expect(normalizeServerUrl('192.168.1.50:8096')).toEqual({
      ok: true,
      url: 'http://192.168.1.50:8096',
    });
  });
  it('refuse http vers une adresse publique', () => {
    expect(normalizeServerUrl('http://jellyfin.exemple.fr')).toEqual({
      ok: false,
      reason: 'insecure',
    });
  });
  it('accepte https vers une adresse privée', () => {
    expect(normalizeServerUrl('https://192.168.1.50:8920')).toEqual({
      ok: true,
      url: 'https://192.168.1.50:8920',
    });
  });
  it('conserve un chemin de base', () => {
    expect(normalizeServerUrl('https://exemple.fr/jellyfin/')).toEqual({
      ok: true,
      url: 'https://exemple.fr/jellyfin',
    });
  });
  it('rejette les saisies vides ou invalides', () => {
    expect(normalizeServerUrl('   ')).toEqual({ ok: false, reason: 'empty' });
    expect(normalizeServerUrl('ftp://exemple.fr')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(normalizeServerUrl('exemple.fr:99999')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(normalizeServerUrl('exe mple.fr')).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });
  it('met l’hôte en minuscules', () => {
    expect(normalizeServerUrl('HTTPS://Jellyfin.Exemple.FR')).toEqual({
      ok: true,
      url: 'https://jellyfin.exemple.fr',
    });
  });
});

describe('isPrivateHost', () => {
  it.each([
    'localhost',
    '10.0.0.5',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.50',
    'nas.local',
    'serveur.lan',
  ])('%s est privé', h => expect(isPrivateHost(h)).toBe(true));
  it.each(['172.32.0.1', '8.8.8.8', 'jellyfin.example.com'])(
    '%s est public',
    h => expect(isPrivateHost(h)).toBe(false),
  );
});

it('toWebSocketUrl', () => {
  expect(toWebSocketUrl('https://a.fr')).toBe('wss://a.fr');
  expect(toWebSocketUrl('http://192.168.1.50:8096')).toBe(
    'ws://192.168.1.50:8096',
  );
});
