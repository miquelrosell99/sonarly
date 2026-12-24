import type { ReactNode } from 'react';
import {
  Button, Checkbox, DataTable, EmptyState, Icon, Link, Menu, ToggleButton, type DataColumn, type MenuActionItem, type DataRow, type SortDescriptor,
} from '@/components/ui/kit';
import { formatDuration, type Album, type Track } from '@/domain/library';
import { useFavorites, useToggleFavorite } from '@/api/libraryQueries';
import { useLibraryDialogs } from '@/app/LibraryDialogsContext';
import { selectCurrentTrack, usePlayerStore } from '@/stores/playerStore';
import './CollectionViews.css';
import './PageLayout.css';

export function SectionHeader({ title, actionHref, actionLabel }: { title: string; actionHref?: string; actionLabel?: string }) {
  return (
    <div className="catalog-section-header">
      <h2 className="catalog-section-header__title">{title}</h2>
      {actionHref && actionLabel ? <Link href={actionHref} variant="inline">{actionLabel}</Link> : null}
    </div>
  );
}

export function AlbumGrid({ albums }: { albums: readonly Album[] }) {
  const playTracks = usePlayerStore((s) => s.playTracks);
  return (
    <ul className="album-grid">
      {albums.map((album) => (
        <li key={album.id} className="album-card">
          <div className="album-card__art">
            <Link href={`/albums/${album.id}`} variant="quiet" className="album-card__cover-link">
              <img src={album.coverUrl} alt={`${album.title} by ${album.artistName}`} loading="lazy" className="album-card__img" />
            </Link>
            <Button
              variant="primary"
              size="icon"
              className="album-card__play"
              aria-label={`Play ${album.title}`}
              onPress={() => playTracks(album.tracks, 0)}
            >
              <Icon name="play" size={20} filled />
            </Button>
          </div>
          <div className="album-card__text">
            <div className="album-card__title" title={album.title} dir="auto">{album.title}</div>
            <div className="album-card__meta" dir="auto">{album.artistName} · {album.year}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

type TrackTableProps = {
  tracks: readonly Track[];
  numbered?: boolean;
  showAlbum?: boolean;
  showArtist?: boolean;
  contextTracks?: readonly Track[];
  sortDescriptor?: SortDescriptor;
  onSortChange?: (sort: SortDescriptor) => void;
  selectedIds?: readonly string[];
  onSelectionChange?: (ids: string[]) => void;
  onRemoveRow?: (track: Track, index: number) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  footer?: ReactNode;
};

export function TrackTable({
  tracks, numbered = false, showAlbum = true, showArtist = true, contextTracks, sortDescriptor, onSortChange,
  selectedIds, onSelectionChange, onRemoveRow, emptyTitle, emptyDescription, emptyActionLabel, onEmptyAction,
}: TrackTableProps) {
  const playTracks = usePlayerStore((s) => s.playTracks);
  const currentTrack = usePlayerStore(selectCurrentTrack);
  const { favorites } = useFavorites();
  const toggleFavorite = useToggleFavorite();
  const { openAddToPlaylist } = useLibraryDialogs();

  if (tracks.length === 0) {
    return (
      <EmptyState
        icon="music"
        title={emptyTitle ?? 'No tracks found'}
        description={emptyDescription ?? 'Try another search or filter.'}
        actionLabel={emptyActionLabel}
        onAction={onEmptyAction}
      />
    );
  }

  const context = contextTracks ?? tracks;
  const selectable = Boolean(selectedIds && onSelectionChange);
  const selectedSet = new Set(selectedIds ?? []);

  const toggleOne = (id: string, next: boolean) => {
    if (!onSelectionChange || !selectedIds) return;
    onSelectionChange(next ? [...selectedIds, id] : selectedIds.filter((x) => x !== id));
  };

  const columns: DataColumn[] = [
    { id: 'title', label: numbered ? 'Track' : 'Title', allowsSorting: Boolean(onSortChange), isRowHeader: true },
  ];
  if (showArtist) columns.push({ id: 'artist', label: 'Artist', allowsSorting: Boolean(onSortChange), className: 'track-col-optional' });
  if (showAlbum) columns.push({ id: 'album', label: 'Album', allowsSorting: Boolean(onSortChange), className: 'track-col-optional' });
  columns.push({ id: 'duration', label: 'Duration', allowsSorting: Boolean(onSortChange), align: 'end' });
  columns.push({ id: 'actions', label: '' });

  const rows: DataRow[] = tracks.map((track, index) => {
    const isCurrent = currentTrack?.id === track.id;
    const isFav = favorites.includes(track.id);
    const menuItems: MenuActionItem[] = [
      { id: 'fav', label: isFav ? 'Remove from favorites' : 'Add to favorites', icon: 'heart', onAction: () => toggleFavorite.mutate(track.id) },
      { id: 'play-next', label: 'Play next', icon: 'listEnd' as const, onAction: () => usePlayerStore.getState().playNext([track]) },
      { id: 'queue', label: 'Add to queue', icon: 'listPlus' as const, onAction: () => usePlayerStore.getState().addToQueue([track]) },
      { id: 'playlist', label: 'Add to playlist', icon: 'listMusic' as const, onAction: () => openAddToPlaylist([track]) },
    ];
    if (onRemoveRow) {
      menuItems.push({ id: 'remove', label: 'Remove from playlist', icon: 'trash' as const, isDestructive: true, onAction: () => onRemoveRow(track, index) });
    }

    return {
      id: track.id,
      title: (
        <div className="track-cell">
          {selectable ? (
            <Checkbox
              aria-label={`Select ${track.title}`}
              isSelected={selectedSet.has(track.id)}
              onChange={(next) => toggleOne(track.id, next)}
            />
          ) : null}
          {(numbered || isCurrent) ? (
            <span className="track-cell__index" aria-hidden="true">
              {isCurrent ? <Icon name="music" size={14} /> : String(track.trackNumber).padStart(2, '0')}
            </span>
          ) : null}
          {!numbered ? <img src={track.coverUrl} alt="" className="track-cell__thumb" loading="lazy" /> : null}
          <Button
            variant="ghost"
            size="sm"
            className="track-cell__play"
            onPress={() => playTracks(context, context.findIndex((t) => t.id === track.id) < 0 ? index : context.findIndex((t) => t.id === track.id))}
            aria-label={`Play ${track.title}`}
          >
            <span className="track-cell__label" dir="auto">{track.title}</span>
          </Button>
          {isCurrent ? <span className="track-cell__sr" role="status">Now playing</span> : null}
        </div>
      ),
      artist: <Link href={`/artists/${track.artistId}`} className="track-link" variant="quiet">{track.artistName}</Link>,
      album: <Link href={`/albums/${track.albumId}`} className="track-link track-link--muted" variant="quiet">{track.albumTitle}</Link>,
      duration: formatDuration(track.durationSec),
      actions: (
        <div className="track-actions">
          <ToggleButton
            variant="ghost"
            size="icon"
            className="track-actions__fav"
            isSelected={isFav}
            aria-label={isFav ? `Remove ${track.title} from favorites` : `Add ${track.title} to favorites`}
            onChange={() => toggleFavorite.mutate(track.id)}
          >
            <Icon name="heart" size={16} />
          </ToggleButton>
          <Menu
            label={`Actions for ${track.title}`}
            trigger={<Button variant="ghost" size="icon" aria-label={`Options for ${track.title}`}><Icon name="more" size={18} /></Button>}
            items={menuItems}
          />
        </div>
      ),
    };
  });

  return (
    <DataTable
      label="Tracks"
      columns={columns}
      rows={rows}
      sortDescriptor={sortDescriptor}
      onSortChange={onSortChange}
    />
  );
}
