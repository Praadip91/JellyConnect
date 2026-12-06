import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../stores/authStore';

export function useSystemInfo() {
  const client = useAuthStore(s => s.client);
  return useQuery({
    queryKey: ['systemInfo', client?.baseUrl],
    enabled: !!client,
    queryFn: () => client!.getSystemInfo(),
    staleTime: 5 * 60_000,
  });
}

export function usePlugins() {
  const client = useAuthStore(s => s.client);
  return useQuery({
    queryKey: ['plugins', client?.baseUrl],
    enabled: !!client,
    queryFn: () => client!.getPlugins(),
    staleTime: 5 * 60_000,
  });
}

export function useActivityLog(limit = 15) {
  const client = useAuthStore(s => s.client);
  return useQuery({
    queryKey: ['activityLog', client?.baseUrl, limit],
    enabled: !!client,
    queryFn: () => client!.getActivityLog(limit),
    refetchInterval: 30_000,
  });
}

export function useUsers() {
  const client = useAuthStore(s => s.client);
  return useQuery({
    queryKey: ['users', client?.baseUrl],
    enabled: !!client,
    queryFn: () => client!.getUsers(),
    staleTime: 5 * 60_000,
  });
}
