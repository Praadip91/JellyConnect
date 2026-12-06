import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  monitor,
  notificationPermissionGranted,
  type JournalPlayback,
  type NotificationPrefs,
} from '../native/monitor';
import { useAuthStore } from '../stores/authStore';
import { useAppActive } from './useAppActive';

const PAGE_SIZE = 50;

/** Rafraîchit les requêtes du journal dès que le service natif l'a modifié. */
export function useJournalSubscription(): void {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      monitor.onJournalChanged(() => {
        void queryClient.invalidateQueries({ queryKey: ['journal'] });
      }),
    [queryClient],
  );
}

/** Journal local paginé (le plus récent d'abord). */
export function useJournal() {
  const serverId = useAuthStore(s => s.config?.serverId);
  return useInfiniteQuery({
    queryKey: ['journal', 'list', serverId],
    enabled: !!serverId,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      monitor.listPlaybacks(
        serverId as string,
        PAGE_SIZE,
        pageParam || undefined,
      ),
    getNextPageParam: (last: JournalPlayback[]) =>
      last.length < PAGE_SIZE ? undefined : last[last.length - 1]?.startedAt,
    staleTime: 0,
  });
}

export function usePlaybackDetail(uid: string, enabled = true) {
  return useQuery({
    queryKey: ['journal', 'detail', uid],
    enabled: enabled && uid.length > 0,
    queryFn: () => monitor.getPlayback(uid),
    staleTime: 0,
  });
}

/** Compteurs du service et journal des incidents, rafraîchis toutes les 5 s pendant l'affichage. */
export function useMonitorDiagnostics() {
  const active = useAppActive();
  return useQuery({
    queryKey: ['monitor', 'diagnostics'],
    queryFn: async () => {
      const [diagnostics, log, notifications] = await Promise.all([
        monitor.getDiagnostics(),
        monitor.getServiceLog(100),
        monitor.getNotificationState(),
      ]);
      return { diagnostics, log, notifications };
    },
    refetchInterval: active ? 5_000 : false,
    staleTime: 0,
  });
}

/** État du service natif ; rafraîchi par événement et à chaque retour au premier plan. */
export function useMonitorStatus() {
  const queryClient = useQueryClient();
  const active = useAppActive();
  useEffect(
    () =>
      monitor.onStatusChanged(() => {
        void queryClient.invalidateQueries({ queryKey: ['monitor', 'status'] });
      }),
    [queryClient],
  );
  return useQuery({
    queryKey: ['monitor', 'status'],
    queryFn: () => monitor.getStatus(),
    refetchInterval: active ? 10_000 : false,
    staleTime: 0,
  });
}

export function useNotificationPermission() {
  const active = useAppActive();
  const query = useQuery({
    queryKey: ['monitor', 'permission'],
    queryFn: notificationPermissionGranted,
    staleTime: 0,
  });
  const { refetch } = query;
  // L'utilisateur a pu changer l'autorisation dans les réglages système.
  useEffect(() => {
    if (active) {
      void refetch();
    }
  }, [active, refetch]);
  return query;
}

export function useNotificationPrefs() {
  return useQuery({
    queryKey: ['monitor', 'prefs'],
    queryFn: () => monitor.getNotificationPrefs(),
    staleTime: Infinity,
  });
}

export function useSaveNotificationPrefs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (prefs: NotificationPrefs) => {
      await monitor.setNotificationPrefs(prefs);
      return prefs;
    },
    onMutate: prefs => {
      queryClient.setQueryData(['monitor', 'prefs'], prefs);
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['monitor', 'prefs'] });
    },
  });
}
