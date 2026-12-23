import type { IconName } from '../components/ui/kit/Icon.js';
import { useState, type ReactNode } from 'react';
import type { Song } from '../types';
import { useLocation } from 'wouter';
import type { MenuActionSection } from '../components/ui/kit/Menu.js';
import { ConfirmationModal } from '../components/ui/kit/ConfirmationModal.js';
import { api } from '../lib/api.js';
import { downloadSongs } from '../lib/download.js';
import { getShareToken } from '../lib/shareToken.js';
import { useNotification } from '../contexts/NotificationContext.js';
import { usePlayActions } from './usePlayActions.js';
import { useLibraryMutation } from './useLibraryMutation.js';
import { useAddToPlaylistStore } from '../stores/addToPlaylistStore.js';

export interface SongsContextMenuOptions {
  /**
   * Whether the Download entry shows. Session surfaces default to true;
   * share-link guests default to false — the shared playlist's shareDownload
   * flag (the detail DTO carries it) must be passed in explicitly.
   */
  allowDownload?: boolean;
  /**
   * When set (playlist track lists only), a "Remove from playlist" entry
   * renders right below "Add to playlist". The host owns the membership
   * rewrite; the entry is membership-only and never touches files.
   */
  onRemoveFromPlaylist?: () => void;
  /**
   * Whether the file-delete entry shows for admins. Views whose rows are
   * playlist membership (not library files) pass false — removal there is
   * membership-only and "Delete tracks" would destroy user files.
   */
  allowDelete?: boolean;
}

export interface SongsContextMenu {
  sections: MenuActionSection[];
  /**
   * The pending-delete ConfirmModal (null when nothing is pending). Hosts
   * render it next to the menu trigger; the hook owns the delete flow.
   */
  deleteConfirm: ReactNode;
}

export function useSongsContextMenu(
  songs: Song[],
  onEdit: () => void,
  isAdmin?: boolean,
  options?: SongsContextMenuOptions,
): SongsContextMenu {
  const { playSong, playSongs, playNext, addToQueue } = usePlayActions();
  const { notify } = useNotification();
  const songMutation = useLibraryMutation('song');
  const [, navigate] = useLocation();
  const allowDownload = options?.allowDownload ?? getShareToken() === undefined;
  const openAddToPlaylist = useAddToPlaylistStore((s) => s.open);
  const [pendingDelete, setPendingDelete] = useState<{ count: number; trackLabel: string } | null>(null);

  const count = songs.length;
  const trackLabel = count === 1 ? 'track' : 'tracks';

  const sections: MenuActionSection[] = [];

  if (count > 0) {
    if (count === 1) {
      const song = songs[0];
      sections.push({
        title: 'Playback',
        items: [
          { id: 'play', label: 'Play', icon: 'play' as IconName, onAction: () => playSong(song) },
          { id: 'play-next', label: 'Play next', icon: 'playlist-plus' as IconName, onAction: () => playNext(song) },
          { id: 'add-to-queue', label: 'Add to queue', icon: 'playlist-play' as IconName, onAction: () => addToQueue([song]) },
        ],
      });
      const navigateItems = [
        ...(song.albumId
          ? [{ id: 'go-to-album', label: 'Go to album', icon: 'album' as IconName, onAction: () => navigate(`/albums/${song.albumId}`) }]
          : []),
        ...(song.artistId
          ? [{ id: 'go-to-artist', label: 'Go to artist', icon: 'account-music' as IconName, onAction: () => navigate(`/artists/${song.artistId}`) }]
          : []),
      ];
      if (navigateItems.length > 0) {
        sections.push({ items: navigateItems });
      }
    } else {
      sections.push({
        title: 'Playback',
        items: [
          { id: 'play', label: 'Play', icon: 'play' as IconName, onAction: () => playSongs(songs) },
          { id: 'play-next', label: 'Play next', icon: 'playlist-plus' as IconName, onAction: () => playNext(songs) },
          { id: 'add-to-queue', label: 'Add to queue', icon: 'playlist-play' as IconName, onAction: () => addToQueue(songs) },
        ],
      });
    }

    if (getShareToken() === undefined) {
      sections.push({
        items: [
          {
            id: 'add-to-playlist',
            label: count === 1 ? 'Add to playlist' : `Add ${count} tracks to playlist`,
            icon: 'playlist-music' as IconName,
            onAction: () => openAddToPlaylist(songs),
          },
          ...(options?.onRemoveFromPlaylist
            ? [{
                id: 'remove-from-playlist',
                label: count === 1 ? 'Remove from playlist' : `Remove ${count} tracks from playlist`,
                icon: 'playlist-remove' as IconName,
                onAction: options.onRemoveFromPlaylist,
              }]
            : []),
        ],
      });
    }

    if (allowDownload) {
      sections.push({
        items: [
          {
            id: 'download',
            label: count === 1 ? 'Download' : `Download ${count} tracks`,
            icon: 'download',
            onAction: () => void downloadSongs(songs.map((song) => song.id)),
          },
        ],
      });
    }

    if ((isAdmin ?? true) && (options?.allowDelete ?? true)) {
      const label = count === 1 ? 'Edit' : `Edit ${count} songs`;
      sections.push({
        items: [{ id: 'edit', label, icon: 'pencil', onAction: onEdit }],
      });

      // The album-view gap: row selections had no delete. The hook owns the
      // whole flow — ConfirmModal gate, per-id DELETE inside ONE mutation
      // (one shared invalidation), success toast.
      sections.push({
        items: [
          {
            id: 'delete',
            label: `Delete ${count} ${trackLabel}`,
            icon: 'delete',
            variant: 'danger',
            onAction: () => setPendingDelete({ count, trackLabel }),
          },
        ],
      });
    }
  }

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const { count: deleteCount, trackLabel: deleteLabel } = pendingDelete;
    setPendingDelete(null);
    const ok = await songMutation.run(async () => {
      for (const song of songs) {
        await api(`/songs/${song.id}`, { method: 'DELETE' });
      }
    });
    if (ok) notify(`Deleted ${deleteCount} ${deleteLabel}`, 'success');
  };

  const deleteConfirm = pendingDelete ? (
    <ConfirmationModal
      
      
      title={`Delete ${pendingDelete.count} ${pendingDelete.trackLabel}?`}
      message="This cannot be undone."
      confirmLabel="Delete"
      danger
      onConfirm={() => void confirmDelete()} isOpen={true} onOpenChange={(nextOpen) => { if (!nextOpen) { (() => setPendingDelete(null))(); } }} />
  ) : null;

  return { sections, deleteConfirm };
}
