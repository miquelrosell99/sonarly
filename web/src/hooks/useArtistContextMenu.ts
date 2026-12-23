import { useCallback, useState } from 'react';
import type { Artist, Song } from '../types';
import type { MenuActionSection } from '../components/ui/kit/Menu.js';
import { api } from '../lib/api.js';
import { downloadSongs } from '../lib/download.js';
import { getShareToken } from '../lib/shareToken.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { usePlayActions } from './usePlayActions.js';
import { useAddToPlaylistStore } from '../stores/addToPlaylistStore.js';

type LoadingId = 'play' | 'shuffle-play' | 'play-next' | 'add-to-queue' | 'add-to-playlist' | 'download' | null;

export function useArtistContextMenu(artist: Artist, onEdit: () => void): MenuActionSection[] {
  const { playSongs, shufflePlay, playNext, addToQueue } = usePlayActions();
  const { notify } = useNotification();
  const openAddToPlaylist = useAddToPlaylistStore((s) => s.open);
  const [loadingId, setLoadingId] = useState<LoadingId>(null);
  const allowDownload = getShareToken() === undefined;

  const withSongs = useCallback(
    async (id: LoadingId, action: (songs: Song[]) => void | Promise<void>) => {
      setLoadingId(id);
      try {
        const { songs } = await api<{ songs: Song[] }>(`/artists/${artist.id}/songs`);
        await action(songs);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to load artist songs', 'error');
      } finally {
        setLoadingId(null);
      }
    },
    [artist.id, notify],
  );

  const handlePlay = useCallback(async () => {
    await withSongs('play', (songs) => {
      playSongs(songs);
    });
  }, [withSongs, playSongs]);

  const handleShufflePlay = useCallback(async () => {
    await withSongs('shuffle-play', (songs) => {
      shufflePlay(songs);
    });
  }, [withSongs, shufflePlay]);

  const handlePlayNext = useCallback(async () => {
    await withSongs('play-next', (songs) => {
      playNext(songs);
    });
  }, [withSongs, playNext]);

  const handleAddToQueue = useCallback(async () => {
    await withSongs('add-to-queue', (songs) => {
      addToQueue(songs);
    });
  }, [withSongs, addToQueue]);

  const handleDownload = useCallback(async () => {
    await withSongs('download', (songs) => downloadSongs(songs.map((song) => song.id)));
  }, [withSongs]);

  const handleAddToPlaylist = useCallback(async () => {
    await withSongs('add-to-playlist', (songs) => {
      openAddToPlaylist(songs);
    });
  }, [withSongs, openAddToPlaylist]);

  const sections: MenuActionSection[] = [
    {
      title: 'Playback',
      items: [
        { id: 'play', label: 'Play', icon: 'play', isPending: loadingId === 'play', onAction: handlePlay },
        { id: 'shuffle-play', label: 'Shuffle play', icon: 'shuffle', isPending: loadingId === 'shuffle-play', onAction: handleShufflePlay },
        { id: 'play-next', label: 'Play next', icon: 'playlist-plus', isPending: loadingId === 'play-next', onAction: handlePlayNext },
        { id: 'add-to-queue', label: 'Add to queue', icon: 'playlist-play', isPending: loadingId === 'add-to-queue', onAction: handleAddToQueue },
      ],
    },
  ];

  if (getShareToken() === undefined) {
    sections.push({
      items: [
        {
          id: 'add-to-playlist',
          label: 'Add to playlist',
          icon: 'playlist-music',
          isPending: loadingId === 'add-to-playlist',
          onAction: handleAddToPlaylist,
        },
      ],
    });
  }

  if (allowDownload) {
    sections.push({
      items: [
        {
          id: 'download',
          label: 'Download',
          icon: 'download',
          isPending: loadingId === 'download',
          onAction: handleDownload,
        },
      ],
    });
  }

  sections.push({
    items: [{ id: 'edit', label: 'Edit', icon: 'pencil', onAction: onEdit }],
  });

  return sections;
}
