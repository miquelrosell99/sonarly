import { useCallback, useState } from 'react';
import { useLocation } from 'wouter';
import type { Album, Song } from '../types';
import type { MenuActionSection } from '../components/ui/kit/Menu.js';
import { api } from '../lib/api.js';
import { downloadSongs } from '../lib/download.js';
import { getShareToken } from '../lib/shareToken.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { usePlayActions } from './usePlayActions.js';
import { useAddToPlaylistStore } from '../stores/addToPlaylistStore.js';

interface AlbumDetail {
  album: Album;
  songs: Song[];
}

/**
 * The subset of the album shape the context menu actually reads. Full Albums
 * (album lists/cards) carry `shownSongCount` for the empty-album disable
 * check; search hits don't, and the menu stays enabled for them — matching
 * the long-standing runtime behavior for subset DTOs.
 */
export type AlbumMenuTarget = Pick<Album, 'id'> & Partial<Pick<Album, 'artistId' | 'shownSongCount'>>;

export interface AlbumContextMenuOptions {
  /** Destructive action (the view owns the confirm + invalidate flow). */
  onDelete?: () => void;
  isAdmin?: boolean;
  /**
   * Whether the Download entry shows. Session surfaces default to true;
   * share-link guests default to false — pass the shared playlist's
   * shareDownload flag explicitly for guest surfaces.
   */
  allowDownload?: boolean;
}

type LoadingId = 'play' | 'shuffle-play' | 'play-next' | 'add-to-queue' | 'add-to-playlist' | 'download' | null;

export function useAlbumContextMenu(album: AlbumMenuTarget, options?: AlbumContextMenuOptions): MenuActionSection[] {
  const { playSongs, shufflePlay, playNext, addToQueue } = usePlayActions();
  const { notify } = useNotification();
  const [, navigate] = useLocation();
  const openAddToPlaylist = useAddToPlaylistStore((s) => s.open);
  const [loadingId, setLoadingId] = useState<LoadingId>(null);
  const disabled = album.shownSongCount === 0;
  const allowDownload = options?.allowDownload ?? getShareToken() === undefined;

  const withAlbumSongs = useCallback(
    async (id: LoadingId, action: (songs: Song[]) => void | Promise<void>) => {
      setLoadingId(id);
      try {
        const detail = await api<AlbumDetail>(`/albums/${album.id}`);
        await action(detail.songs);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to load album', 'error');
      } finally {
        setLoadingId(null);
      }
    },
    [album.id, notify],
  );

  const handlePlay = useCallback(async () => {
    await withAlbumSongs('play', (songs) => {
      playSongs(songs);
    });
  }, [withAlbumSongs, playSongs]);

  const handleShufflePlay = useCallback(async () => {
    await withAlbumSongs('shuffle-play', (songs) => {
      shufflePlay(songs);
    });
  }, [withAlbumSongs, shufflePlay]);

  const handlePlayNext = useCallback(async () => {
    await withAlbumSongs('play-next', (songs) => {
      playNext(songs);
    });
  }, [withAlbumSongs, playNext]);

  const handleAddToQueue = useCallback(async () => {
    await withAlbumSongs('add-to-queue', (songs) => {
      addToQueue(songs);
    });
  }, [withAlbumSongs, addToQueue]);

  // One resolution: the detail fetch embeds the songs; the ids then drive a
  // single ZIP pack request.
  const handleDownload = useCallback(async () => {
    await withAlbumSongs('download', (songs) => downloadSongs(songs.map((song) => song.id)));
  }, [withAlbumSongs]);

  const handleAddToPlaylist = useCallback(async () => {
    await withAlbumSongs('add-to-playlist', (songs) => {
      openAddToPlaylist(songs);
    });
  }, [withAlbumSongs, openAddToPlaylist]);

  const sections: MenuActionSection[] = [
    {
      title: 'Playback',
      items: [
        { id: 'play', label: 'Play', icon: 'play', isDisabled: disabled, isPending: loadingId === 'play', onAction: handlePlay },
        { id: 'shuffle-play', label: 'Shuffle play', icon: 'shuffle', isDisabled: disabled, isPending: loadingId === 'shuffle-play', onAction: handleShufflePlay },
        { id: 'play-next', label: 'Play next', icon: 'playlist-plus', isDisabled: disabled, isPending: loadingId === 'play-next', onAction: handlePlayNext },
        { id: 'add-to-queue', label: 'Add to queue', icon: 'playlist-play', isDisabled: disabled, isPending: loadingId === 'add-to-queue', onAction: handleAddToQueue },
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
          isDisabled: disabled,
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
          isDisabled: disabled,
          isPending: loadingId === 'download',
          onAction: handleDownload,
        },
      ],
    });
  }

  if (album.artistId) {
    sections.push({
      items: [
        { id: 'go-to-artist', label: 'Go to artist', icon: 'account-music', onAction: () => navigate(`/artists/${album.artistId}`) },
      ],
    });
  }

  if (options?.onDelete && (options.isAdmin ?? true)) {
    sections.push({
      items: [
        { id: 'delete', label: 'Delete', icon: 'delete', variant: 'danger', onAction: options.onDelete },
      ],
    });
  }

  return sections;
}
