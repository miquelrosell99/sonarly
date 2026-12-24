import type { ReactNode } from 'react';
import { Button } from '@/components/ui/kit/Button';
import { Checkbox } from '@/components/ui/kit/Checkbox';
import { DataTable, type DataColumn, type DataRow, type SortDescriptor } from '@/components/ui/kit/DataTable';
import { EmptyState } from '@/components/ui/kit/EmptyState';
import { Icon } from '@/components/ui/kit/Icon';
import { Link } from '@/components/ui/kit/Link';
import { Menu, type MenuActionItem } from '@/components/ui/kit/Menu';
import { ToggleButton } from '@/components/ui/kit/ToggleButton';
import { formatDuration } from '@/features/library/domain/format';
import type { Track } from '../domain/types';
import { useFavorites, useToggleFavorite } from '../api/catalogQueries';
import { usePlaylistDialogs } from '@/features/playlists/components/PlaylistDialogs';
import { selectCurrentTrack, usePlayerStore } from '@/stores/playerStore';
import './TrackTable.css';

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
  const { openAddToPlaylist } = usePlaylistDialogs();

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
