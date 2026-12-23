import { useCallback, useState } from 'react';
import type { Song } from '../types';
import type { MenuActionSection } from '../components/ui/kit/Menu.js';
import { api } from '../lib/api.js';
import { downloadSongs } from '../lib/download.js';
import { getShareToken } from '../lib/shareToken.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { usePlayActions } from './usePlayActions.js';

type LoadingId = 'play' | 'play-next' | 'add-to-queue' | 'download' | null;

export function useGenreContextMenu(genre: string, tracks?: Song[]): MenuActionSection[] {
  const { playSongs, playNext, addToQueue } = usePlayActions();
  const { notify } = useNotification();
  const [loadingId, setLoadingId] = useState<LoadingId>(null);
  const disabled = tracks !== undefined && tracks.length === 0;
  const allowDownload = getShareToken() === undefined;

  const withTracks = useCallback(
    async (id: LoadingId, action: (songs: Song[]) => void | Promise<void>) => {
      setLoadingId(id);
      try {
        const songs = tracks ?? (await api<{ songs: Song[] }>(`/songs?genre=${encodeURIComponent(genre)}`)).songs;
        await action(songs);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to load genre songs', 'error');
      } finally {
        setLoadingId(null);
      }
    },
    [tracks, genre, notify],
  );

  const handlePlay = useCallback(async () => {
    await withTracks('play', (songs) => {
      playSongs(songs);
    });
  }, [withTracks, playSongs]);

  const handlePlayNext = useCallback(async () => {
    await withTracks('play-next', (songs) => {
      playNext(songs);
    });
  }, [withTracks, playNext]);

  const handleAddToQueue = useCallback(async () => {
    await withTracks('add-to-queue', (songs) => {
      addToQueue(songs);
    });
  }, [withTracks, addToQueue]);

  const handleDownload = useCallback(async () => {
    await withTracks('download', (songs) => downloadSongs(songs.map((song) => song.id)));
  }, [withTracks]);

  const sections: MenuActionSection[] = [
    {
      title: 'Playback',
      items: [
        { id: 'play', label: 'Play', icon: 'play', isDisabled: disabled, isPending: loadingId === 'play', onAction: handlePlay },
        { id: 'play-next', label: 'Play next', icon: 'playlist-plus', isDisabled: disabled, isPending: loadingId === 'play-next', onAction: handlePlayNext },
        { id: 'add-to-queue', label: 'Add to queue', icon: 'playlist-play', isDisabled: disabled, isPending: loadingId === 'add-to-queue', onAction: handleAddToQueue },
      ],
    },
  ];

  if (allowDownload) {
    sections.push({
      items: [
        {
          id: 'download',
          label: 'Download',
          icon: 'download',
          isDisabled: disabled,
          isPending: loadingId === 'download',
          onAction: handleDownload,
        },
      ],
    });
  }

  return sections;
}
