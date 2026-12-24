import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { libraryCatalog } from '../domain/catalogData';
import { buildWorstCaseCatalog } from '../domain/worstCase';
import type { CatalogData } from '../domain/types';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const favoriteState = {
  ids: ['velvet-circuit-t1', 'sal-de-mar-t1', 'amber-hours-t2', 'neon-atlas-t1', 'orchard-ghosts-t4'] as string[],
};

export const catalogQueryKeys = {
  catalog: ['library-catalog'] as const,
  favorites: ['library-favorites'] as const,
};

function isWorstCaseMode(): boolean {
  return import.meta.env.DEV && typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('demo') === 'worst-case';
}

async function fetchCatalog(): Promise<CatalogData> {
  await delay(650);
  return isWorstCaseMode() ? buildWorstCaseCatalog() : libraryCatalog;
}

export function useCatalog() {
  return useQuery({ queryKey: catalogQueryKeys.catalog, queryFn: fetchCatalog, staleTime: Infinity });
}

export function useFavorites() {
  const query = useQuery({
    queryKey: catalogQueryKeys.favorites,
    queryFn: async () => { await delay(40); return [...favoriteState.ids]; },
    staleTime: Infinity,
  });
  return { favorites: query.data ?? [], isLoading: query.isPending };
}

export function useToggleFavorite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (trackId: string) => {
      await delay(160);
      favoriteState.ids = favoriteState.ids.includes(trackId)
        ? favoriteState.ids.filter((id) => id !== trackId)
        : [...favoriteState.ids, trackId];
      return trackId;
    },
    onMutate: async (trackId) => {
      await queryClient.cancelQueries({ queryKey: catalogQueryKeys.favorites });
      const previous = queryClient.getQueryData<string[]>(catalogQueryKeys.favorites) ?? [];
      const next = previous.includes(trackId) ? previous.filter((id) => id !== trackId) : [...previous, trackId];
      queryClient.setQueryData<string[]>(catalogQueryKeys.favorites, next);
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context) queryClient.setQueryData(catalogQueryKeys.favorites, context.previous);
    },
  });
}
