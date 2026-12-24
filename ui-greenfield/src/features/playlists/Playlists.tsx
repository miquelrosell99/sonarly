import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button, Card, ConfirmationModal, DelayedSkeleton, EmptyState, Icon, Link, ListRow, Modal, SearchInput, useToast,
} from '@/components/ui/kit';
import { formatDuration, formatDurationLong, formatTrackCount, normalizeSearch, type Track } from '@/domain/library';
import {
  playlistTracks, useAddTracksToPlaylist, useCatalog, useDeletePlaylist, usePlaylists, useRemovePlaylistEntry, useRestorePlaylistEntry,
} from '@/api/libraryQueries';
import { usePlayerStore } from '@/stores/playerStore';
import { useLibraryDialogs } from '@/app/LibraryDialogsContext';
import { TrackTable } from '@/components/library/CollectionViews';
import './Playlists.css';

function PlaylistMosaic({ covers, name }: { covers: readonly string[]; name: string }) {
  const unique = Array.from(new Set(covers)).slice(0, 4);
  if (unique.length < 4) {
    return (
      <div className="playlist-mosaic playlist-mosaic--placeholder" aria-hidden="true">
        <Icon name="listMusic" size={36} />
      </div>
    );
  }
  return (
    <div className="playlist-mosaic" role="img" aria-label={`${name} cover collage`}>
      {unique.map((url, i) => <img key={`${url}-${i}`} src={url} alt="" loading="lazy" />)}
    </div>
  );
}

export function PlaylistsView() {
  const { data: playlists = [], isPending } = usePlaylists();
  const { data: catalog } = useCatalog();
  const { openCreatePlaylist } = useLibraryDialogs();

  const coversFor = (trackIds: readonly string[]) =>
    trackIds.map((id) => catalog?.trackMap[id]?.coverUrl).filter((u): u is string => Boolean(u));

  return (
    <div className="catalog-page" aria-busy={isPending}>
      <div className="page-header">
        <h1 className="page-title">Playlists</h1>
        <Button variant="primary" onPress={() => openCreatePlaylist()}>
          <Icon name="plus" size={18} />
          Create playlist
        </Button>
      </div>

      {isPending ? (
        <DelayedSkeleton loading variant="cards" count={4} />
      ) : playlists.length === 0 ? (
        <EmptyState
          icon="listMusic"
          title="No playlists yet"
          description="Group tracks into playlists for moods, albums in progress, or everyday listening."
          actionLabel="Create playlist"
          onAction={() => openCreatePlaylist()}
        />
      ) : (
        <ul className="playlist-grid">
          {playlists.map((playlist) => {
            const trackIds = playlist.entries.map((e) => e.trackId);
            return (
              <li key={playlist.id}>
                <Card className="playlist-card" padding="default">
                  <Link href={`/playlists/${playlist.id}`} variant="quiet" className="playlist-card__link">
                    <PlaylistMosaic covers={coversFor(trackIds)} name={playlist.name} />
                    <span className="playlist-card__body">
                      <span className="playlist-card__title" dir="auto">{playlist.name}</span>
                      <span className="playlist-card__meta">{formatTrackCount(playlist.entries.length)}</span>
                    </span>
                  </Link>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function PlaylistDetailView() {
  const { playlistId } = useParams<{ playlistId: string }>();
  const navigate = useNavigate();
  const { data: playlists = [], isPending } = usePlaylists();
  const { data: catalog } = useCatalog();
  const playTracks = usePlayerStore((s) => s.playTracks);
  const removeEntry = useRemovePlaylistEntry();
  const restoreEntry = useRestorePlaylistEntry();
  const deletePlaylist = useDeletePlaylist();
  const { pushToast } = useToast();

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const playlist = playlists.find((p) => p.id === playlistId);
  const tracks = useMemo(() => playlistTracks(playlist, catalog?.tracks ?? []), [playlist, catalog]);

  if (isPending) return <div className="catalog-page" aria-busy="true"><DelayedSkeleton loading variant="detail" count={6} /></div>;

  if (!playlist) {
    return (
      <div className="catalog-page">
        <EmptyState icon="listMusic" title="Playlist not found" description="It may have been deleted from another session." actionLabel="All playlists" onAction={() => navigate('/playlists')} />
      </div>
    );
  }

  const duration = tracks.reduce((sum, t) => sum + t.durationSec, 0);
  const covers = tracks.map((t) => t.coverUrl);

  const onRemoveRow = (track: Track) => {
    const entryIndex = playlist.entries.findIndex((e) => e.trackId === track.id);
    const entry = playlist.entries[entryIndex];
    if (!entry) return;
    removeEntry.mutate({ playlistId: playlist.id, entryId: entry.entryId });
    pushToast({
      title: `Removed “${track.title}” from ${playlist.name}`,
      actionLabel: 'Undo',
      onAction: () => restoreEntry.mutate({ playlistId: playlist.id, entry, index: entryIndex }),
    });
  };

  return (
    <div className="catalog-page">
      <nav aria-label="Breadcrumb" className="detail-back">
        <Link href="/playlists" variant="quiet" className="back-link">
          <Icon name="arrowLeft" size={16} />
          <span>Playlists</span>
        </Link>
      </nav>

      <header className="detail-hero">
        <PlaylistMosaic covers={covers} name={playlist.name} />
        <div className="detail-hero__body">
          <h1 className="detail-hero__title" dir="auto">{playlist.name}</h1>
          {playlist.description ? <p className="playlist-detail__desc">{playlist.description}</p> : null}
          <p className="detail-hero__meta">{formatTrackCount(tracks.length)} · {formatDurationLong(duration)}</p>
          <div className="detail-actions">
            <Button variant="primary" size="lg" isDisabled={tracks.length === 0} onPress={() => playTracks(tracks, 0)}>
              <Icon name="play" size={18} filled />
              Play playlist
            </Button>
            <Button variant="outline" onPress={() => setPickerOpen(true)}>
              <Icon name="plus" size={18} />
              Add tracks
            </Button>
            <Button variant="ghost" onPress={() => setConfirmDelete(true)}>Delete playlist</Button>
          </div>
        </div>
      </header>

      <section className="catalog-section" aria-label="Playlist tracks">
        <TrackTable
          tracks={tracks}
          showArtist
          contextTracks={tracks}
          onRemoveRow={onRemoveRow}
          emptyTitle="This playlist is empty"
          emptyDescription="Add tracks from your library to build out this playlist."
          emptyActionLabel="Add tracks"
          onEmptyAction={() => setPickerOpen(true)}
        />
      </section>

      <ConfirmationModal
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${playlist.name}`}
        description={`This permanently deletes “${playlist.name}” and its track list. Your audio files on disk are not touched.`}
        confirmLabel="Delete playlist"
        isDestructive
        isLoading={deletePlaylist.isPending}
        onConfirm={() => {
          deletePlaylist.mutate(playlist.id);
          navigate('/playlists');
          pushToast({ title: `Deleted “${playlist.name}”` });
        }}
      />

      <PlaylistTrackPicker
        isOpen={pickerOpen}
        onOpenChange={setPickerOpen}
        playlistId={playlist.id}
        playlistName={playlist.name}
        existingTrackIds={playlist.entries.map((e) => e.trackId)}
      />
    </div>
  );
}

function PlaylistTrackPicker({
  isOpen, onOpenChange, playlistId, playlistName, existingTrackIds,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  playlistId: string;
  playlistName: string;
  existingTrackIds: readonly string[];
}) {
  const { data: catalog } = useCatalog();
  const addTracks = useAddTracksToPlaylist();
  const { pushToast } = useToast();
  const [query, setQuery] = useState('');

  const matches = useMemo(() => {
    if (!catalog) return [];
    const needle = normalizeSearch(query.trim());
    return catalog.tracks.filter((t) => !needle || normalizeSearch(`${t.title} ${t.artistName}`).includes(needle)).slice(0, 25);
  }, [catalog, query]);

  const existingSet = new Set(existingTrackIds);

  const handleAdd = async (track: Track) => {
    try {
      await addTracks.mutateAsync({ playlistId, tracks: [track] });
      pushToast({ id: 'playlist-picker-feedback', title: `Added “${track.title}” to ${playlistName}` });
    } catch {
      pushToast({ id: 'playlist-picker-error', tone: 'error', title: 'Could not add that track', description: 'Please try again.' });
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={`Add tracks to ${playlistName}`}
      size="lg"
      footer={<Button variant="outline" onPress={() => onOpenChange(false)}>Done</Button>}
    >
      <SearchInput label="Find tracks to add" placeholder="Filter by title or artist…" value={query} onChange={setQuery} name="playlist-picker-q" />
      <ul className="picker-list">
        {matches.map((track) => {
          const already = existingSet.has(track.id);
          return (
            <li key={track.id} className="picker-list__item">
              <ListRow
                title={track.title}
                metadata={`${track.artistName} · ${track.albumTitle}`}
                trailing={(
                  <span className="picker-list__actions">
                    <span className="playerbar__time picker-duration">{formatDuration(track.durationSec)}</span>
                    <Button
                      variant={already ? 'ghost' : 'outline'}
                      size="sm"
                      isDisabled={already || addTracks.isPending}
                      onPress={() => void handleAdd(track)}
                    >
                      {already ? 'In playlist' : 'Add'}
                    </Button>
                  </span>
                )}
              />
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
