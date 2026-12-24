import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Track } from '@/features/library/domain/types';
import { initialPlaylists } from '../domain/initialPlaylists';
import type { Playlist, PlaylistEntry } from '../domain/types';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
let playlistSeq = 1000;
let entrySeq = 1000;

const state = {
  playlists: structuredClone(initialPlaylists),
};

const playlistKeys = { all: ['playlists'] as const };

async function fetchPlaylists(): Promise<Playlist[]> {
  await delay(80);
  return state.playlists.map((p) => ({ ...p, entries: [...p.entries] }));
}

export function usePlaylists() {
  return useQuery({ queryKey: playlistKeys.all, queryFn: fetchPlaylists, staleTime: Infinity });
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
      void queryClient.invalidateQueries({ queryKey: playlistKeys.all });
    },
  });
}

export function useAddTracksToPlaylist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { playlistId: string; tracks: readonly Track[] }) => {
      await delay(280);
      const added = input.tracks.map((track) => ({ entryId: `entry-${++entrySeq}`, trackId: track.id }));
      state.playlists = state.playlists.map((pl) => pl.id === input.playlistId ? { ...pl, entries: [...pl.entries, ...added] } : pl);
      return added;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: playlistKeys.all });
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
      state.playlists = state.playlists.map((pl) => {
        if (pl.id !== input.playlistId) return pl;
        removedIndex = pl.entries.findIndex((e) => e.entryId === input.entryId);
        removed = pl.entries[removedIndex];
        return { ...pl, entries: pl.entries.filter((e) => e.entryId !== input.entryId) };
      });
      return { removed, removedIndex };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: playlistKeys.all });
    },
  });
}

export function useRestorePlaylistEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { playlistId: string; entry: PlaylistEntry; index: number }) => {
      await delay(120);
      state.playlists = state.playlists.map((pl) => {
        if (pl.id !== input.playlistId) return pl;
        const next = [...pl.entries];
        next.splice(Math.max(0, Math.min(input.index, next.length)), 0, input.entry);
        return { ...pl, entries: next };
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: playlistKeys.all });
    },
  });
}

export function useDeletePlaylist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (playlistId: string) => {
      await delay(300);
      state.playlists = state.playlists.filter((pl) => pl.id !== playlistId);
      return playlistId;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: playlistKeys.all });
    },
  });
}

export function playlistTracks(playlist: Playlist | undefined, tracks: readonly Track[]): Track[] {
  if (!playlist) return [];
  const map = new Map(tracks.map((t) => [t.id, t]));
  return playlist.entries.map((e) => map.get(e.trackId)).filter((t): t is Track => Boolean(t));
}
