import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from './api';

export type MarketRun = {
  state: string;
  startedAt?: string;
  finishedAt?: string;
  updated?: number;
  failed?: number;
  message?: string;
};

export function pollDelay(state?: string) {
  return state === 'running' ? 2500 : 45_000;
}

const refreshed = new WeakMap<QueryClient, string>();
export function refreshValuations(client: QueryClient, finishedAt?: string) {
  if (finishedAt && refreshed.get(client) === finishedAt) return;
  if (finishedAt) refreshed.set(client, finishedAt);
  for (const key of ['dashboard', 'assets', 'accounts', 'attention', 'meta']) {
    // Cancel pre-completion requests before triggering the new valuation.
    // A previously visited tab must not briefly repaint old amounts.
    void client.cancelQueries({ queryKey: [key] });
    client.removeQueries({ queryKey: [key], type: 'inactive' });
    void client.invalidateQueries({ queryKey: [key] });
  }
}

// This observer survives page changes. The status page shares its query.
export function useMarketTracking(onStatus: boolean) {
  const client = useQueryClient();
  const lastFinish = useRef<string | null>(null);
  const seenRunning = useRef(false);
  const { data } = useQuery({
    queryKey: ['market-status'],
    queryFn: () => api.get<MarketRun>('/market/status'),
    enabled: q => onStatus || q.state.data?.state === 'running',
    refetchInterval: q => pollDelay(q.state.data?.state),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    staleTime: 0,
  });
  useEffect(() => {
    if (data?.state === 'running') {
      seenRunning.current = true;
      return;
    }
    if (!data?.finishedAt || lastFinish.current === data.finishedAt) return;
    if (data.state === 'success' && data.failed === 0) {
      client.setQueryData(['last-market-success'], data.finishedAt);
    }
    // The first status read establishes a baseline, unless a refresh just ran.
    if (seenRunning.current || lastFinish.current) refreshValuations(client, data.finishedAt);
    lastFinish.current = data.finishedAt;
    seenRunning.current = false;
  }, [client, data]);
}
