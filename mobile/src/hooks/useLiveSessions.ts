import { buildAuthorizationHeader } from '../api/jellyfin/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  SessionsSocket,
  type SocketStatus,
} from '../api/jellyfin/sessionsSocket';
import type { SessionInfoDto } from '../api/jellyfin/types';
import { SESSIONS_POLL_MS } from '../config';
import { toLiveSessions, type LiveSession } from '../domain/liveSessions';
import { useAuthStore } from '../stores/authStore';
import { useAppActive } from './useAppActive';

interface SessionsSnapshot {
  sessions: SessionInfoDto[];
  receivedAt: number;
}

/**
 * Lectures en cours : WebSocket Jellyfin quand l'application est visible,
 * interrogation de /Sessions toutes les 5 s en secours si la socket est fermée.
 * Rien ne tourne en arrière-plan (ce sera le rôle du service Android, phase 3).
 */
export function useLiveSessions() {
  const client = useAuthStore(s => s.client);
  const token = useAuthStore(s => s.token);
  const deviceId = useAuthStore(s => s.deviceId);
  const active = useAppActive();
  const queryClient = useQueryClient();
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('closed');
  const queryKey = useMemo(
    () => ['sessions', client?.baseUrl] as const,
    [client?.baseUrl],
  );

  useEffect(() => {
    if (!client || !token || !deviceId || !active) {
      return;
    }
    const socket = new SessionsSocket({
      baseUrl: client.baseUrl,
      authorization: buildAuthorizationHeader(client.identity, token),
      deviceId,
      onStatus: setSocketStatus,
      onSessions: sessions => {
        queryClient.setQueryData<SessionsSnapshot>(queryKey, {
          sessions,
          receivedAt: Date.now(),
        });
      },
    });
    socket.start();
    return () => socket.stop();
  }, [client, token, deviceId, active, queryClient, queryKey]);

  const query = useQuery({
    queryKey,
    enabled: !!client && active,
    queryFn: async (): Promise<SessionsSnapshot> => ({
      sessions: await client!.getSessions(),
      receivedAt: Date.now(),
    }),
    refetchInterval: socketStatus === 'open' ? false : SESSIONS_POLL_MS,
  });

  const live: LiveSession[] = useMemo(
    () =>
      toLiveSessions(query.data?.sessions, {
        ownDeviceId: deviceId ?? undefined,
        now: query.data?.receivedAt,
      }),
    [query.data, deviceId],
  );

  return {
    live,
    socketStatus,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    isRefetching: query.isRefetching,
  };
}
