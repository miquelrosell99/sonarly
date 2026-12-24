import { useState } from 'react';
import { useLocation } from 'wouter';
import type { Song, User } from '../../../types';
import { LibraryView } from '../../library-view/LibraryView.js';
import { EditEntityModal } from '../../edit-entity/EditEntityModal.js';
import { SyncedLyricsEditor } from '../../songs/components/SyncedLyricsEditor.js';
import { api } from '../../../lib/api.js';
import { useLibraryMutation } from '../../../hooks/useLibraryMutation.js';
import { patchToPlayerSong } from '../../../lib/songPatch.js';
import { type LibraryViewCardField } from '../../library-view/types.js';
import { ExplicitTitle } from '../../entities/ExplicitTitle.js';
import { SongContextMenu } from '../../search/pages/search-results/contextMenus.js';
import { TrackActionsMenu } from '../../entities/TrackActionsMenu.js';
import { usePlayActions } from '../../../hooks/usePlayActions.js';
import { useFavoriteActions } from '../../../hooks/useFavoriteActions.js';
import { useFilterParams } from '../../../hooks/useFilterParams.js';
import { usePlayer } from '../../../stores/playerStore.js';
import { useLibraryStore } from '../../../stores/libraryStore.js';
import { useSongsList } from '../../../hooks/useLibraryLists.js';
import { createSongColumns } from '../../songs/components/songColumns.js';
import { SONG_COLUMN_CONFIG_KEY } from '../../songs/components/SongTable.js';

interface TracksProps {
  user: User;
}

interface Track extends Song {
  artistName?: string;
  albumName?: string;
}

export function Tracks({ user }: TracksProps) {
  const blurExplicitTitles = user.blurExplicitTitles === true;
  const [, setLocation] = useLocation();
  const { playSong, playSongs, shufflePlay } = usePlayActions();
  const { setFavorite, setRating } = useFavoriteActions();
  const { get } = useFilterParams();
  const playingId = usePlayer((state) => state.currentSong?.id);
  const selectedLibraryId = useLibraryStore((state) => state.selectedLibraryId);
  const { data, isLoading, error, refetch, patchItem } = useSongsList({ libraryId: selectedLibraryId });
  const tracks: Track[] = data?.songs ?? [];
  const [songEditing, setSongEditing] = useState<Track[] | null>(null);
  const [syncEditing, setSyncEditing] = useState<Track | null>(null);
  const songMutation = useLibraryMutation('song');

  const artist = get('artist');
  const album = get('album');
  const genre = get('genre');
  const favorites = get('favorites');
  const rating = get('rating');
  const unrated = get('unrated') === 'true';
  const hasActiveFilters = Boolean(
    artist || album || genre || favorites || unrated || (rating !== null && rating !== ''),
  );

  const filteredTracks = tracks.filter((track) => {
    if (artist && track.artistName !== artist) return false;
    if (album && track.albumName !== album) return false;
    if (genre && track.genre !== genre) return false;
    if (favorites === 'true' && !track.starred) return false;
    if (unrated) return track.rating === undefined || track.rating === null;
    if (rating !== null && rating !== '') {
      const r = Number(rating);
      if (!Number.isNaN(r) && track.rating !== r) return false;
    }
    return true;
  });

  const handlePlay = (track: Track) => {
    playSong(track);
  };

  const handlePlaySelection = (tracks: Track[], startIndex: number) => {
    playSongs(tracks, startIndex);
  };

  const handleShufflePlay = (tracks: Track[]) => {
    shufflePlay(tracks);
  };

  const handleSongSave = async (patched: Record<string, unknown>) => {
    if (!songEditing || songEditing.length !== 1) return;
    if (await songMutation.run(() => api(`/songs/${songEditing[0].id}/tags`, { method: 'PUT', body: JSON.stringify(patched) }))) {
      if (songEditing[0].id === usePlayer.getState().currentSong?.id) {
        usePlayer.getState().updateCurrentSong(patchToPlayerSong(patched));
      }
      setSongEditing(null);
      refetch();
    }
  };

  const handleSongSaveMany = async (patched: Record<string, unknown>) => {
    if (!songEditing || songEditing.length < 2) return;
    if (
      await songMutation.run(() =>
        api('/songs/tags', {
          method: 'PUT',
          body: JSON.stringify({ ids: songEditing.map((t) => t.id), tags: patched }),
        }),
      )
    ) {
      const currentId = usePlayer.getState().currentSong?.id;
      if (currentId && songEditing.some((t) => t.id === currentId)) {
        usePlayer.getState().updateCurrentSong(patchToPlayerSong(patched));
      }
      setSongEditing(null);
      refetch();
    }
  };

  const handleSongDelete = async () => {
    if (!songEditing || songEditing.length !== 1) return;
    if (await songMutation.run(() => api(`/songs/${songEditing[0].id}`, { method: 'DELETE' }))) {
      setSongEditing(null);
      refetch();
    }
  };

  const handleFavorite = async (track: Track, starred: boolean) => {
    try {
      await setFavorite('song', track.id, starred);
      patchItem(track.id, { starred });
    } catch {
      // Favorite toggle failed server-side; keep the previous state.
    }
  };

  const handleRate = async (track: Track, rating?: number) => {
    try {
      await setRating('song', track.id, rating);
      patchItem(track.id, { rating });
    } catch {
      // Rating change failed server-side; keep the previous state.
    }
  };

  const columns = createSongColumns<Track>({
    blurExplicitTitles,
    defaultVisible: ['title', 'artist', 'album', 'duration'],
  });

  const cardFields: LibraryViewCardField<Track>[] = [
    {
      key: 'title',
      render: (track) => (
        <ExplicitTitle explicit={track.explicit} blur={blurExplicitTitles}>
          {track.title}
        </ExplicitTitle>
      ),
    },
    {
      key: 'artist',
      render: (track) => track.artistName ?? '-',
      getHref: (track) => (track.artistId ? `/artists/${track.artistId}` : undefined),
    },
    {
      key: 'album',
      render: (track) => track.albumName ?? '-',
      getHref: (track) => (track.albumId ? `/albums/${track.albumId}` : undefined),
    },
  ];

  return (
    <>
    <LibraryView
      title="Tracks"
      viewModeKey="tracks"
      columnConfigKey={SONG_COLUMN_CONFIG_KEY}
      data={filteredTracks}
      isLoading={isLoading}
      error={error?.message ?? null}
      columns={columns}
      cardFields={cardFields}
      getId={(track) => track.id}
      getHref={(track) => `/tracks/${track.id}`}
      onPlay={handlePlay}
      onPlaySelection={handlePlaySelection}
      onShufflePlay={handleShufflePlay}
      getDragSongIds={(track, selectedItems) =>
        selectedItems.some((selected) => selected.id === track.id)
          ? selectedItems.map((selected) => selected.id)
          : [track.id]
      }
      disableRowShuffle
      playingId={playingId}
      renderContextMenu={(_track, children, selectedItems) => (
        <SongContextMenu songs={selectedItems} onEdit={() => setSongEditing(selectedItems)} isAdmin={user.isAdmin}>
          {children}
        </SongContextMenu>
      )}
      renderRowActions={(track) => <TrackActionsMenu song={track} />}
      onFavorite={handleFavorite}
      onRate={handleRate}
      getFavorite={(track) => track.starred}
      getRating={(track) => track.rating}
      emptyMessage={
        hasActiveFilters
          ? 'No tracks match the current filters.'
          : 'Your library has no tracks yet.'
      }
      emptyDescription={!hasActiveFilters && tracks.length === 0 && user.isAdmin ? 'Upload music from the top bar to get started.' : undefined}
      emptyAction={hasActiveFilters ? { label: 'Clear filters', onClick: () => setLocation('/tracks') } : undefined}
      onRetry={() => void refetch()}
    />
    {songEditing && songEditing.length > 0 && (
      <EditEntityModal
        open
        entityType="song"
        entities={songEditing.map((song) => ({ ...song, artist: song.artistName, album: song.albumName }))}
        entity={songEditing.length === 1 ? { ...songEditing[0], artist: songEditing[0].artistName, album: songEditing[0].albumName } : undefined}
        onClose={() => setSongEditing(null)}
        onSave={handleSongSave}
        onSaveMany={handleSongSaveMany}
        onDelete={songEditing.length === 1 ? handleSongDelete : undefined}
        onEditSyncedLyrics={songEditing.length === 1 ? () => setSyncEditing(songEditing[0]) : undefined}
        saving={songMutation.isPending}
        deleting={songMutation.isPending}
      />
    )}
    {syncEditing && (
      <SyncedLyricsEditor
        songId={syncEditing.id}
        title={syncEditing.title}
        artistName={syncEditing.artistName}
        duration={syncEditing.duration}
        onClose={() => setSyncEditing(null)}
        onSaved={() => {
          setSyncEditing(null);
          void refetch();
        }}
      />
    )}
    </>
  );
}
