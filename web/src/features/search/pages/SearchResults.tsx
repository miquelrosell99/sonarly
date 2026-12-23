import { PageState } from '../../shell/PageState.js';
import { ListPageSkeleton } from '../../shell/Skeletons.js';
import { SearchBox } from '../../shell/SearchBox.js';
import { Link } from 'wouter';
import { EditEntityModal } from '../../edit-entity/EditEntityModal.js';
import { SyncedLyricsEditor } from '../../songs/components/SyncedLyricsEditor.js';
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
        <PageState isEmpty emptyMessage="Type to search" emptyIcon="magnify">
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
    <nav className="flex flex-wrap justify-center gap-2 border-b border-outline" aria-label="Search result types">
      {typeTabs.map((item) => {
        const active = item.key === type;
        const href = `/search?q=${encodeURIComponent(query)}&type=${item.key}`;
        return (
          <Link
            key={item.key}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={"relative px-3 py-2.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " + (active ? "font-medium text-on-surface after:absolute after:bottom-0 after:left-1/2 after:h-0.5 after:w-4 after:-translate-x-1/2 after:rounded-full after:bg-primary after:content-['']" : "text-on-surface-variant hover:text-on-surface")}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  if (error && !data) {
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

  if (!data || (isLoading && !data)) {
    return (
      <>
        {searchField}
        {typeNav}
        <PageState loading loadingSkeleton={<ListPageSkeleton />}>{null}</PageState>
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
      {error && data && (
        <p role="alert" className="my-2 text-center text-sm text-error">
          {error.message}
        </p>
      )}
      <div aria-busy={isLoading || undefined}>{result}</div>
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
