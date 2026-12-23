import type { IconName } from '../components/ui/kit/Icon.js';
import { useCallback, useState } from 'react';
import type { Playlist, Song } from '../types';
import type { components } from '../contract/schema.js';
import type { MenuActionSection } from '../components/ui/kit/Menu.js';
import { api } from '../lib/api.js';
import { downloadSongs } from '../lib/download.js';
import { songFromPlaylistEntry } from '../lib/entityMappers.js';
import { getShareToken } from '../lib/shareToken.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { usePlayActions } from './usePlayActions.js';

type PlaylistDetailResponse = components['schemas']['PlaylistDetail'];

type LoadingId = 'play' | 'shuffle-play' | 'play-next' | 'add-to-queue' | 'download' | 'convert' | null;

interface PlaylistContextMenuOptions {
  onShare?: () => void;
  onDelete?: () => void;
  /**
   * Whether the Download entry shows. Session surfaces default to true;
   * share-link guests default to false — pass the shared playlist's
   * shareDownload flag explicitly for guest surfaces.
   */
  allowDownload?: boolean;
}

export function usePlaylistContextMenu(
  playlist: Playlist,
  onEdit: () => void,
  onConvert: () => void,
  options?: PlaylistContextMenuOptions,
): MenuActionSection[] {
  const { playSongs, shufflePlay, playNext, addToQueue } = usePlayActions();
  const { notify } = useNotification();
  const [loadingId, setLoadingId] = useState<LoadingId>(null);
  const allowDownload = options?.allowDownload ?? getShareToken() === undefined;

  const withEntries = useCallback(
    async (id: Exclude<LoadingId, 'convert'>, action: (songs: Song[]) => void | Promise<void>) => {
      setLoadingId(id);
      try {
        const { playlist: detail } = await api<{ playlist: PlaylistDetailResponse }>(`/playlists/${playlist.id}`);
        // Wire entries are row-level PlaylistEntry shapes; widen via the shared mapper.
        await action(detail.entries.map(songFromPlaylistEntry));
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to load playlist', 'error');
      } finally {
        setLoadingId(null);
      }
    },
    [playlist.id, notify],
  );
  const handlePlay = useCallback(async () => {
    await withEntries('play', (songs) => {
      playSongs(songs);
    });
  }, [withEntries, playSongs]);

  const handleShufflePlay = useCallback(async () => {
    await withEntries('shuffle-play', (songs) => {
      shufflePlay(songs);
    });
  }, [withEntries, shufflePlay]);

  const handlePlayNext = useCallback(async () => {
    await withEntries('play-next', (songs) => {
      playNext(songs);
    });
  }, [withEntries, playNext]);

  const handleAddToQueue = useCallback(async () => {
    await withEntries('add-to-queue', (songs) => {
      addToQueue(songs);
    });
  }, [withEntries, addToQueue]);

  // One resolution: the detail fetch carries the entries; their ids drive a
  // single ZIP pack request (the share token rides the URL when present).
  const handleDownload = useCallback(async () => {
    await withEntries('download', (songs) => downloadSongs(songs.map((song) => song.id)));
  }, [withEntries]);

  const handleConvert = useCallback(async () => {
    setLoadingId('convert');
    try {
      await api(`/playlists/${playlist.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isSmart: false }),
      });
      onConvert();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to convert playlist', 'error');
    } finally {
      setLoadingId(null);
    }
  }, [playlist.id, onConvert, notify]);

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
    {
      items: [
        { id: 'edit', label: 'Edit', icon: 'pencil' as IconName, onAction: onEdit },
        ...(options?.onShare
          ? [{ id: 'share', label: 'Share…', icon: 'share-variant' as IconName, onAction: options.onShare }]
          : []),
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
          isPending: loadingId === 'download',
          onAction: handleDownload,
        },
      ],
    });
  }

  if (playlist.isSmart) {
    sections.push({
      items: [
        {
          id: 'convert',
          label: 'Convert to normal playlist',
          icon: 'playlist-music',
          isPending: loadingId === 'convert',
          onAction: handleConvert,
        },
      ],
    });
  }

  if (options?.onDelete) {
    sections.push({
      items: [
        {
          id: 'delete',
          label: 'Delete',
          icon: 'delete',
          variant: 'danger',
          onAction: options.onDelete,
        },
      ],
    });
  }

  return sections;
}
