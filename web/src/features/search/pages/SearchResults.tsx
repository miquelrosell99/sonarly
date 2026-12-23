import { PageState } from '../../shell/PageState.js';
import { SearchBox } from '../../shell/SearchBox.js';
import { TabNav } from '../../settings/components/TabNav.js';
import { EditEntityModal } from '../../edit-entity/EditEntityModal.js';
import { SyncedLyricsEditor } from '../../songs/index.js';
import { invalidateLibraryEntity } from '../../../hooks/useLibraryMutation.js';
import { songFromSearchSong, playlistFromSearchPlaylist } from '../../../lib/entityMappers.js';
import type { User } from '../../../types';
import { useSearchPage } from './search-results/useSearchPage.js';
import { SongsSection } from './search-results/SongsSection.js';
import { AlbumsSection } from './search-results/AlbumsSection.js';
import { ArtistsSection } from './search-results/ArtistsSection.js';
import { PlaylistsSection } from './search-results/PlaylistsSection.js';

export function SearchResults({ user }: { user: User }) {
  const page = useSearchPage(user);
  const { query, type, data, isLoading, error, refetch } = page;

  const songEditEntities = page.songEditing?.map((song) => ({
    ...song,
    artist: song.artistName,
    album: song.albumName,
  }));

  // The results page owns its own search field too: TopBar hides its input
  // below 640px, so this is the only way to type a new query on phones.
  const searchField = (
    <div className="mx-auto mb-4 w-full max-w-2xl">
      <SearchBox autoFocus={!query.trim()} showShortcutHint={false} resultsPage />
    </div>
  );

  if (!query.trim()) {
    return (
      <>
        {searchField}
        <PageState isEmpty emptyMessage="Type to search" emptyIcon="mdi-magnify">
          {null}
        </PageState>
      </>
    );
  }

  const typeTabs = (['songs', 'albums', 'artists', 'playlists'] as const).map((key) => {
    const labels = { songs: 'Songs', albums: 'Albums', artists: 'Artists', playlists: 'Playlists' } as const;
    const count = data ? data[key].length : undefined;
    return {
      key,
      label: `${labels[key]}${count === undefined ? '' : ` (${count}${count >= 50 ? '+' : ''})`}`,
    };
  });
  const typeNav = (
    <TabNav
      items={typeTabs}
      activeKey={type}
      onSelect={(nextType) => page.setLocation(`/search?q=${encodeURIComponent(query)}&type=${nextType}`)}
      className="justify-center"
    />
  );

  if (error) {
    return (
      <>
        {searchField}
        {typeNav}
        <PageState error={error.message} onRetry={() => void refetch()}>
          {null}
        </PageState>
      </>
    );
  }

  if (!data || isLoading) {
    return (
      <>
        {searchField}
        {typeNav}
        <PageState loading>{null}</PageState>
      </>
    );
  }

  // Search hits are display subsets; songs/playlists widen to full entities
  // through the shared mappers before they reach the player/editors (F17).
  const result = (() => {
    switch (type) {
      case 'songs':
        return <SongsSection page={page} songs={data.songs.map(songFromSearchSong)} />;
      case 'albums':
        return <AlbumsSection page={page} albums={data.albums} />;
      case 'artists':
        return <ArtistsSection page={page} artists={data.artists} />;
      case 'playlists':
        return <PlaylistsSection page={page} playlists={data.playlists.map(playlistFromSearchPlaylist)} />;
      default:
        return <SongsSection page={page} songs={data.songs.map(songFromSearchSong)} />;
    }
  })();

  return (
    <>
      {searchField}
      {typeNav}
      {result}
      {songEditEntities && songEditEntities.length > 0 && (
        <EditEntityModal
          open
          entityType="song"
          entities={songEditEntities}
          entity={songEditEntities.length === 1 ? songEditEntities[0] : undefined}
          onClose={() => page.setSongEditing(null)}
          onSave={page.handleSongSave}
          onSaveMany={page.handleSongSaveMany}
          onDelete={songEditEntities.length === 1 ? page.handleSongDelete : undefined}
          onEditSyncedLyrics={
            songEditEntities.length === 1 && page.songEditing
              ? () => page.songEditing && page.setSyncEditing(page.songEditing[0])
              : undefined
          }
          saving={page.songMutationPending}
          deleting={page.songMutationPending}
        />
      )}
      {page.syncEditing && (
        <SyncedLyricsEditor
          songId={page.syncEditing.id}
          title={page.syncEditing.title}
          artistName={page.syncEditing.artistName}
          duration={page.syncEditing.duration}
          onClose={() => page.setSyncEditing(null)}
          onSaved={() => {
            page.setSyncEditing(null);
            void invalidateLibraryEntity(page.queryClient, 'song');
          }}
        />
      )}
    </>
  );
}
