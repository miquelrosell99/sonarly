import { useEffect, useState, type ReactNode } from 'react';
import { useParams, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import type { Album, User } from '../../../types';
import { api } from '../../../lib/api.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Input } from '../../../components/ui/kit/Input.js';
import { Dialog } from '../../../components/ui/kit/Dialog.js';
import { ConfirmationModal } from '../../../components/ui/kit/ConfirmationModal.js';
import { EntityDetail } from '../../entities/EntityDetail.js';
import { ContextMenu } from '../../../components/ui/kit/ContextMenu.js';
import type { MenuActionSection } from '../../../components/ui/kit/Menu.js';
import { PlayButton } from '../../player/PlayButton.js';
import { usePlayActions } from '../../../hooks/usePlayActions.js';
import { usePlayShuffleMenuSections } from '../../../hooks/usePlayShuffleMenuSections.js';
import { useNotification } from '../../../contexts/NotificationContext.js';
import { useLibraryStore } from '../../../stores/libraryStore.js';
import { useAlbumsList, useGenresList, useSongsList } from '../../../hooks/useLibraryLists.js';
import { TrackList } from '../../songs/components/TrackList.js';
import { AlbumList } from '../../albums/components/AlbumList.js';
import type { SongWithNames, UnderlayParams } from '../../../lib/types.js';

interface AlbumWithArtist extends Album {
  artistName?: string;
}

function GenreHeaderContextMenu({
  tracks,
  isAdmin,
  onRename,
  onDelete,
  children,
}: {
  tracks: SongWithNames[];
  isAdmin: boolean;
  onRename: () => void;
  onDelete: () => void;
  children: ReactNode;
}) {
  const playSections = usePlayShuffleMenuSections(tracks);
  const sections: MenuActionSection[] = isAdmin
    ? [
        ...playSections,
        {
          items: [
            { id: 'rename', label: 'Rename', icon: 'pencil', onAction: onRename },
            { id: 'delete', label: 'Delete', icon: 'delete', variant: 'danger', onAction: onDelete },
          ],
        },
      ]
    : playSections;
  return <ContextMenu sections={sections}>{children}</ContextMenu>;
}

function RenameGenreModal({
  open,
  initialName,
  onClose,
  onSave,
}: {
  open: boolean;
  initialName: string;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setName(initialName);
  }, [open, initialName]);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSave(trimmed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      
      
      title="Rename genre"
      className="max-w-md"
      footer={
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onPress={onClose} isDisabled={saving}>
            Cancel
          </Button>
          <Button onPress={() => void submit()} isDisabled={saving || !name.trim()}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      } isOpen={open} onOpenChange={(nextOpen) => { if (!nextOpen) { (onClose)(); } }} >
      <Input
        aria-label="Genre name"
        variant="boxed"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit();
        }}
      />
    </Dialog>
  );
}

export function Genre({ user, underlay }: { user: User | null; underlay?: UnderlayParams }) {
  const { genre: paramGenre } = useParams<{ genre: string }>();
  const encodedGenre = underlay?.id ?? paramGenre;
  const genre = encodedGenre ? decodeURIComponent(encodedGenre) : '';
  const covered = underlay !== undefined && !underlay.fetchEnabled;

  const { playSongs, shufflePlay } = usePlayActions();
  const { notify } = useNotification();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const selectedLibraryId = useLibraryStore((state) => state.selectedLibraryId);
  const songsQuery = useSongsList({ libraryId: selectedLibraryId, genre: genre || undefined }, Boolean(genre) && !covered);
  const albumsQuery = useAlbumsList({ libraryId: selectedLibraryId, genre: genre || undefined }, Boolean(genre) && !covered);
  // Rename/delete address the genre by id; resolve it from the list (cached
  // under the same key the Genres page uses).
  const genresQuery = useGenresList({ libraryId: selectedLibraryId });
  const genreEntry = (genresQuery.data?.genres ?? []).find((g) => g.name === genre);
  const tracks: SongWithNames[] = songsQuery.data?.songs ?? [];
  const albums: AlbumWithArtist[] = albumsQuery.data?.albums ?? [];
  const isLoading = songsQuery.isLoading || albumsQuery.isLoading || covered;
  const error = songsQuery.error ?? albumsQuery.error;
  const isAdmin = user?.isAdmin === true;

  const [renaming, setRenaming] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const invalidateGenreData = async () => {
    await Promise.all(
      (['genres', 'songs', 'albums', 'search'] as const).map((prefix) =>
        queryClient.invalidateQueries({ queryKey: [prefix] }),
      ),
    );
  };

  const handleRename = async (name: string) => {
    if (!genreEntry) return;
    try {
      await api(`/genres/${genreEntry.id}`, { method: 'PUT', body: JSON.stringify({ name }) });
      await invalidateGenreData();
      setRenaming(false);
      notify(`Renamed genre to "${name}"`, 'success');
      navigate(`/genres/${encodeURIComponent(name)}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to rename genre', 'error');
    }
  };

  const handleDelete = async () => {
    if (!genreEntry) return;
    setDeleting(true);
    try {
      await api(`/genres/${genreEntry.id}`, { method: 'DELETE' });
      await invalidateGenreData();
      setDeleteOpen(false);
      notify(`Deleted genre "${genre}"`, 'success');
      navigate('/genres');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete genre', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const actions = tracks.length > 0 && (
    <>
      <PlayButton variant="default" onPlay={() => playSongs(tracks)}>
        Play all
      </PlayButton>
      <Button variant="ghost" onPress={() => shufflePlay(tracks)}>
        Shuffle
      </Button>
    </>
  );

  return (
    <EntityDetail
      isLoading={isLoading}
      error={error?.message ?? null}
      notFound={!genre}
      notFoundMessage="Genre not found."
      documentTitle={genre || null}
      type="Genre"
      title={genre}
      actions={actions}
      className="space-y-8"
      renderHeaderContextMenu={(target) => (
        <GenreHeaderContextMenu
          tracks={tracks}
          isAdmin={isAdmin}
          onRename={() => setRenaming(true)}
          onDelete={() => setDeleteOpen(true)}
        >
          {target}
        </GenreHeaderContextMenu>
      )}
    >
      <div>
        <h2 className="mb-2 text-sm font-medium text-on-surface-variant">Tracks</h2>
        <TrackList
          tracks={tracks}
          empty={<p className="text-sm text-on-surface-variant">No tracks for this genre.</p>}
        />
      </div>

      <div>
        <h2 className="mb-2 text-sm font-medium text-on-surface-variant">Albums</h2>
        <AlbumList
          albums={albums}
          empty={<p className="text-sm text-on-surface-variant">No albums for this genre.</p>}
        />
      </div>

      {genreEntry && (
        <RenameGenreModal
          open={renaming}
          initialName={genre}
          onClose={() => setRenaming(false)}
          onSave={handleRename}
        />
      )}
      {genreEntry && (
        <ConfirmationModal
          
          
          title="Delete genre"
          message={`Delete genre "${genre}"? This cannot be undone.`}
          confirmLabel={deleting ? 'Deleting…' : 'Delete'}
          danger
          onConfirm={() => void handleDelete()} isOpen={deleteOpen} onOpenChange={(nextOpen) => { if (!nextOpen) { (() => setDeleteOpen(false))(); } }} />
      )}
    </EntityDetail>
  );
}
