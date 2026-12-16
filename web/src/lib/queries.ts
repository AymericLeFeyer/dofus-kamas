// Données partagées entre les pages (mises en cache, rechargées après chaque modification).
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from './api';
import type { GearData, Listings, PetCandidates, PetData, Meta, Overview, PriceRow, Settings, ZoneDetail, ZoneSummary } from '@shared/types.ts';

export const useMeta = () => useQuery({
  queryKey: ['meta'], queryFn: () => api<Meta>('/api/meta'),
  // pendant la première synchro, on suit son avancement
  refetchInterval: (q) => (q.state.data?.sync.running || q.state.data?.sync.zones === 0 ? 2000 : false),
});
export const useZones = () => useQuery({ queryKey: ['zones'], queryFn: () => api<ZoneSummary[]>('/api/zones') });
export const useZone = (id: number) => useQuery({ queryKey: ['zone', id], queryFn: () => api<ZoneDetail>(`/api/zones/${id}`), staleTime: 5_000 });
export const useOverview = () => useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('/api/overview') });
export interface DoobData { at: string | null; error: string | null; zones: Record<number, { kph: number; kpi: number; date: string | null; name: string; url: string }>; unmatched: string[] }
export const useDoob = () => useQuery({ queryKey: ['doob'], queryFn: () => api<DoobData>('/api/doob'), staleTime: 10 * 60_000,
  // première lecture du site de Doob : on relit tant qu'il n'y a pas de données
  refetchInterval: (q) => (q.state.data && !q.state.data.at && !q.state.data.error ? 3000 : false) });
export const usePets = () => useQuery({ queryKey: ['pets'], queryFn: () => api<PetData>('/api/pets'),
  // premier chargement du tableau d'XP : on relit tant qu'il tourne
  refetchInterval: (q) => (q.state.data?.state.running ? 3000 : false) });
export const usePetCandidates = () => useQuery({ queryKey: ['pet-candidates'], queryFn: () => api<PetCandidates>('/api/pets/candidates') });
export const useGear = () => useQuery({ queryKey: ['gear'], queryFn: () => api<GearData>('/api/gear') });
export const useListings = (status: 'open' | 'sold') => useQuery({ queryKey: ['listings', status], queryFn: () => api<Listings>(`/api/listings?status=${status}`) });
export const usePrices = () => useQuery({ queryKey: ['prices'], queryFn: () => api<PriceRow[]>('/api/prices') });

export const useRefresh = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries();
};

/** Action envoyée au serveur : message de réussite ou d'erreur, puis rechargement. */
export function useAction<A = void, R = unknown>(fn: (a: A) => Promise<R>, success?: string | ((r: R) => string)) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => { if (success) toast.success(typeof success === 'function' ? success(r) : success); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: Partial<Settings>) => api<Settings>('/api/settings', 'PUT', s),
    onSuccess: (settings) => { qc.setQueryData(['meta'], (m: Meta | undefined) => (m ? { ...m, settings } : m)); },
    onError: (e: Error) => toast.error(e.message),
  });
}
