import type { IconName } from '../components/ui/kit/Icon.js';
import type { Song } from '../types';
import { useLocation } from 'wouter';
import type { MenuActionSection } from '../components/ui/kit/Menu.js';
import { downloadTrackUrl, saveUrl } from '../lib/download.js';
import { getShareToken } from '../lib/shareToken.js';
import { usePlayActions } from './usePlayActions.js';
import { useAdminContextMenu } from './useAdminContextMenu.js';
import { useAddToPlaylistStore } from '../stores/addToPlaylistStore.js';

export interface SongContextMenuOptions {
  /** Destructive action (the view owns the confirm + invalidate flow). */
  onDelete?: () => void;
  /**
   * Whether the Download entry shows. Session surfaces default to true;
   * share-link guests default to false — the shared playlist's shareDownload
   * flag (the detail DTO carries it) must be passed in explicitly.
   */
  allowDownload?: boolean;
}

export function useSongContextMenu(
  song: Song,
  onEdit: () => void,
  isAdmin?: boolean,
  options?: SongContextMenuOptions,
): MenuActionSection[] {
  const { playSong, playNext, addToQueue } = usePlayActions();
  const [, navigate] = useLocation();
  const allowDownload = options?.allowDownload ?? getShareToken() === undefined;
  const openAddToPlaylist = useAddToPlaylistStore((s) => s.open);

  const sections: MenuActionSection[] = [
    {
      title: 'Playback',
      items: [
        { id: 'play', label: 'Play', icon: 'play', onAction: () => playSong(song) },
        { id: 'play-next', label: 'Play next', icon: 'playlist-plus', onAction: () => playNext(song) },
        { id: 'add-to-queue', label: 'Add to queue', icon: 'playlist-play', onAction: () => addToQueue([song]) },
      ],
    },
    {
      items: [
        ...(song.albumId
          ? [{ id: 'go-to-album', label: 'Go to album', icon: 'album' as IconName, onAction: () => navigate(`/albums/${song.albumId}`) }]
          : []),
        ...(song.artistId
          ? [{ id: 'go-to-artist', label: 'Go to artist', icon: 'account-music' as IconName, onAction: () => navigate(`/artists/${song.artistId}`) }]
          : []),
      ],
    },
  ];

  if (getShareToken() === undefined) {
    sections.push({
      items: [
        { id: 'add-to-playlist', label: 'Add to playlist', icon: 'playlist-music', onAction: () => openAddToPlaylist([song]) },
      ],
    });
  }

  if (allowDownload) {
    sections.push({
      items: [
        { id: 'download', label: 'Download', icon: 'download', onAction: () => saveUrl(downloadTrackUrl(song.id)) },
      ],
    });
  }

  if (options?.onDelete && (isAdmin ?? true)) {
    sections.push({
      items: [
        { id: 'delete', label: 'Delete', icon: 'delete', variant: 'danger', onAction: options.onDelete },
      ],
    });
  }

  sections.push({
    items: [{ id: 'edit', label: 'Edit', icon: 'pencil', onAction: onEdit }],
  });

  return useAdminContextMenu(sections, isAdmin ?? true);
}
