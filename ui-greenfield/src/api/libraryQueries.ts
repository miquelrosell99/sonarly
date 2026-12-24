import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { baseLibrary } from '@/domain/catalogData';
import { buildWorstCaseCatalog } from '@/domain/worstCase';
import type { CatalogData, Playlist, PlaylistEntry, Profile, Track } from '@/domain/library';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
let playlistSeq = 1000;
let entrySeq = 1000;

const state = {
  playlists: structuredClone(baseLibrary.initialPlaylists),
  favorites: ['velvet-circuit-t1', 'sal-de-mar-t1', 'amber-hours-t2', 'neon-atlas-t1', 'orchard-ghosts-t4'] as string[],
  profile: { name: 'Alex Rivera', email: 'alex.rivera@example.com' } as Profile,
};

export const queryKeys = {
  catalog: ['catalog'] as const,
  playlists: ['playlists'] as const,
  favorites: ['favorites'] as const,
  profile: ['profile'] as const,
};

function isWorstCaseMode(): boolean {
  return import.meta.env.DEV && typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('demo') === 'worst-case';
}

async function fetchCatalog(): Promise<CatalogData> {
  await delay(650);
  return isWorstCaseMode() ? buildWorstCaseCatalog() : baseLibrary.catalog;
}

async function fetchPlaylists(): Promise<Playlist[]> {
  await delay(80);
  return state.playlists.map((p) => ({ ...p, entries: [...p.entries] }));
}

export function useCatalog() {
  return useQuery({ queryKey: queryKeys.catalog, queryFn: fetchCatalog, staleTime: Infinity });
}

export function usePlaylists() {
  return useQuery({ queryKey: queryKeys.playlists, queryFn: fetchPlaylists, staleTime: Infinity });
}

export function useFavorites() {
  const query = useQuery({
    queryKey: queryKeys.favorites,
    queryFn: async () => { await delay(40); return [...state.favorites]; },
    staleTime: Infinity,
  });
  return { favorites: query.data ?? [], isLoading: query.isPending };
}

export function useToggleFavorite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (trackId: string) => {
      await delay(160);
      state.favorites = state.favorites.includes(trackId)
        ? state.favorites.filter((id) => id !== trackId)
        : [...state.favorites, trackId];
      return trackId;
    },
    onMutate: async (trackId) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.favorites });
      const previous = queryClient.getQueryData<string[]>(queryKeys.favorites) ?? [];
      const next = previous.includes(trackId) ? previous.filter((id) => id !== trackId) : [...previous, trackId];
      queryClient.setQueryData<string[]>(queryKeys.favorites, next);
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context) queryClient.setQueryData(queryKeys.favorites, context.previous);
    },
  });
}

export function useCreatePlaylist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; description: string; trackIds?: string[] }): Promise<Playlist> => {
      await delay(450);
      const playlist: Playlist = {
        id: `playlist-${++playlistSeq}`,
        name: input.name.trim(),
        description: input.description.trim() || 'Custom playlist',
        createdAt: new Date().toISOString().slice(0, 10),
        entries: (input.trackIds ?? []).map((trackId) => ({ entryId: `entry-${++entrySeq}`, trackId })),
      };
      state.playlists = [playlist, ...state.playlists];
      return playlist;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.playlists });
    },
  });
}

export function useAddTracksToPlaylist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { playlistId: string; tracks: readonly Track[] }) => {
      await delay(280);
      const added = input.tracks.map((track) => ({ entryId: `entry-${++entrySeq}`, trackId: track.id }));
      state.playlists = state.playlists.map((p) => p.id === input.playlistId ? { ...p, entries: [...p.entries, ...added] } : p);
      return added;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.playlists });
    },
  });
}

export function useRemovePlaylistEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { playlistId: string; entryId: string }) => {
      await delay(220);
      let removedIndex = -1;
      let removed: PlaylistEntry | undefined;
      state.playlists = state.playlists.map((p) => {
        if (p.id !== input.playlistId) return p;
        removedIndex = p.entries.findIndex((e) => e.entryId === input.entryId);
        removed = p.entries[removedIndex];
        return { ...p, entries: p.entries.filter((e) => e.entryId !== input.entryId) };
      });
      return { removed, removedIndex };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.playlists });
    },
  });
}

export function useRestorePlaylistEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { playlistId: string; entry: PlaylistEntry; index: number }) => {
      await delay(120);
      state.playlists = state.playlists.map((p) => {
        if (p.id !== input.playlistId) return p;
        const next = [...p.entries];
        next.splice(Math.max(0, Math.min(input.index, next.length)), 0, input.entry);
        return { ...p, entries: next };
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.playlists });
    },
  });
}

export function useDeletePlaylist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (playlistId: string) => {
      await delay(300);
      state.playlists = state.playlists.filter((p) => p.id !== playlistId);
      return playlistId;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.playlists });
    },
  });
}

export function useProfile() {
  return useQuery({
    queryKey: queryKeys.profile,
    queryFn: async () => { await delay(60); return { ...state.profile }; },
    staleTime: Infinity,
  });
}

export function useSaveProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (next: Profile) => {
      await delay(550);
      state.profile = { name: next.name.trim(), email: next.email.trim() };
      return { ...state.profile };
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.profile, saved);
    },
  });
}

export function playlistTracks(playlist: Playlist | undefined, tracks: readonly Track[]): Track[] {
  if (!playlist) return [];
  const map = new Map(tracks.map((t) => [t.id, t]));
  return playlist.entries.map((e) => map.get(e.trackId)).filter((t): t is Track => Boolean(t));
}
