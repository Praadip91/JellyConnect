import { isPrivateUrl, resolveServerAddresses } from '../src/api/jellyfin/url';

describe('resolveServerAddresses', () => {
  it('exige au moins une adresse', () => {
    expect(resolveServerAddresses('  ', '')).toEqual({
      ok: false,
      error: 'urlEmpty',
    });
  });

  it('accepte une adresse locale seule, qui devient principale', () => {
    expect(resolveServerAddresses('', '192.168.1.50:8096')).toEqual({
      ok: true,
      primaryUrl: 'http://192.168.1.50:8096',
      localUrl: null,
    });
  });

  it('garde les deux adresses quand elles sont saisies', () => {
    expect(
      resolveServerAddresses(
        'https://jellyfin.example.com/',
        'http://192.168.1.50:8096',
      ),
    ).toEqual({
      ok: true,
      primaryUrl: 'https://jellyfin.example.com',
      localUrl: 'http://192.168.1.50:8096',
    });
  });

  it('ignore une adresse locale identique à la principale', () => {
    expect(
      resolveServerAddresses('http://192.168.1.50:8096', '192.168.1.50:8096'),
    ).toEqual({
      ok: true,
      primaryUrl: 'http://192.168.1.50:8096',
      localUrl: null,
    });
  });

  it('refuse le http public et les adresses invalides', () => {
    expect(resolveServerAddresses('http://jellyfin.example.com', '')).toEqual({
      ok: false,
      error: 'urlInsecure',
    });
    expect(resolveServerAddresses('pas une url', '')).toEqual({
      ok: false,
      error: 'urlInvalid',
    });
    expect(resolveServerAddresses('', 'http://jellyfin.example.com')).toEqual({
      ok: false,
      error: 'localUrlInvalid',
    });
  });
});

describe('isPrivateUrl', () => {
  it('reconnaît les adresses du réseau local', () => {
    expect(isPrivateUrl('http://192.168.1.50:8096')).toBe(true);
    expect(isPrivateUrl('http://nas.local:8096/jellyfin')).toBe(true);
    expect(isPrivateUrl('https://jellyfin.example.com')).toBe(false);
    expect(isPrivateUrl('')).toBe(false);
  });
});
