import { SessionsSocket } from '../src/api/jellyfin/sessionsSocket';

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(
    readonly url: string,
    _protocols?: unknown,
    readonly options?: { headers: Record<string, string> },
  ) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {}
}

beforeEach(() => {
  FakeWebSocket.instances = [];
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

it('s’abonne aux sessions, transmet les messages et se reconnecte', () => {
  const onSessions = jest.fn();
  const socket = new SessionsSocket({
    baseUrl: 'https://a.fr',
    authorization: 'MediaBrowser Token="tok"',
    deviceId: 'dev',
    onSessions,
    webSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
  });
  socket.start();
  const ws = FakeWebSocket.instances[0]!;
  // Jeton dans l'en-tête, jamais dans l'URL (api_key refusé par Jellyfin récent).
  expect(ws.url).toBe('wss://a.fr/socket?deviceId=dev');
  expect(ws.options?.headers.Authorization).toBe('MediaBrowser Token="tok"');
  ws.onopen!();
  expect(JSON.parse(ws.sent[0]!)).toEqual({
    MessageType: 'SessionsStart',
    Data: '0,2000',
  });

  ws.onmessage!({
    data: JSON.stringify({ MessageType: 'Sessions', Data: [{ Id: 'a' }] }),
  });
  expect(onSessions).toHaveBeenCalledWith([{ Id: 'a' }]);

  ws.onmessage!({
    data: JSON.stringify({ MessageType: 'ForceKeepAlive', Data: 60 }),
  });
  expect(ws.sent.some(s => JSON.parse(s).MessageType === 'KeepAlive')).toBe(
    true,
  );

  ws.onclose!();
  jest.advanceTimersByTime(1000);
  expect(FakeWebSocket.instances).toHaveLength(2);

  socket.stop();
  jest.advanceTimersByTime(60_000);
  expect(FakeWebSocket.instances).toHaveLength(2);
});
