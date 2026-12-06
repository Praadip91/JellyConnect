import {
  buildAuthorizationHeader,
  JellyfinClient,
  JellyfinError,
} from '../src/api/jellyfin/client';

const identity = {
  client: 'Jellyconnect',
  device: 'SM-F731B',
  deviceId: 'abc',
  version: '0.2.0',
};

function mockFetch(status: number, body?: unknown) {
  return jest.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) {
        throw new Error('no json');
      }
      return body;
    },
  })) as unknown as jest.Mock & typeof fetch;
}

describe('buildAuthorizationHeader', () => {
  it('assainit les valeurs et ajoute le jeton', () => {
    const h = buildAuthorizationHeader(
      { ...identity, device: 'Mon "tel", perso' },
      'tok',
    );
    expect(h).toBe(
      'MediaBrowser Client="Jellyconnect", Device="Mon  tel   perso", DeviceId="abc", Version="0.2.0", Token="tok"',
    );
  });
  it('sans jeton', () => {
    expect(buildAuthorizationHeader(identity)).not.toContain('Token=');
  });
});

describe('JellyfinClient', () => {
  it('construit l’URL et envoie l’en-tête', async () => {
    const fetchImpl = mockFetch(200, []);
    const client = new JellyfinClient({
      baseUrl: 'https://a.fr/',
      identity,
      token: 't',
      fetchImpl,
    });
    await client.getSessions(60);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://a.fr/Sessions?activeWithinSeconds=60');
    expect((init.headers as Record<string, string>).Authorization).toContain(
      'Token="t"',
    );
  });

  it('envoie le corps JSON pour l’authentification', async () => {
    const fetchImpl = mockFetch(200, { AccessToken: 'x' });
    const client = new JellyfinClient({
      baseUrl: 'https://a.fr',
      identity,
      fetchImpl,
    });
    const res = await client.authenticateByName('admin', 'pw');
    expect(res.AccessToken).toBe('x');
    const init = fetchImpl.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      Username: 'admin',
      Pw: 'pw',
    });
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'notFound'],
    [502, 'server'],
    [418, 'http'],
  ])('statut %i → %s', async (status, kind) => {
    const client = new JellyfinClient({
      baseUrl: 'https://a.fr',
      identity,
      fetchImpl: mockFetch(status),
    });
    await expect(client.getUsers()).rejects.toMatchObject({ kind });
  });

  it('erreur réseau', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const client = new JellyfinClient({
      baseUrl: 'https://a.fr',
      identity,
      fetchImpl,
    });
    await expect(client.getUsers()).rejects.toBeInstanceOf(JellyfinError);
    await expect(client.getUsers()).rejects.toMatchObject({ kind: 'network' });
  });

  it('réponse non JSON', async () => {
    const client = new JellyfinClient({
      baseUrl: 'https://a.fr',
      identity,
      fetchImpl: mockFetch(200),
    });
    await expect(client.getUsers()).rejects.toMatchObject({
      kind: 'invalidResponse',
    });
  });

  it('logout n’attend pas de JSON', async () => {
    const client = new JellyfinClient({
      baseUrl: 'https://a.fr',
      identity,
      fetchImpl: mockFetch(204),
    });
    await expect(client.logout()).resolves.toBeUndefined();
  });

  it('URL d’image', () => {
    const client = new JellyfinClient({ baseUrl: 'https://a.fr', identity });
    expect(
      client.itemImageUrl('id1', 'Primary', { tag: 'tg', maxWidth: 180 }),
    ).toBe(
      'https://a.fr/Items/id1/Images/Primary?tag=tg&maxWidth=180&quality=85',
    );
  });
});
