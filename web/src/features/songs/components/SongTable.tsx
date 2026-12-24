import type { ReactNode } from 'react';
import { Link } from 'wouter';
import type { SyncedLyricLine } from '../../../types';
import { DataTable, type DataTableColumn } from '../../../components/ui/kit/DataTable.js';
import { PlayButton } from '../../player/PlayButton.js';
import { PlayingIndicator } from '../../player/PlayingIndicator.js';
import { useLibrarySelection } from '../../library-view/useLibrarySelection.js';
import { getSongDragItems } from '../songDragAdapter.js';
import { ExplicitTitle } from '../../entities/ExplicitTitle.js';
import { TrackCover } from '../../entities/TrackCover.js';
import { ColumnConfigModal } from '../../library-view/ColumnConfigModal.js';
import {
  useColumnConfig,
  resolveColumns,
  DEFAULT_LOCKED_COLUMN_KEYS,
} from '../../../hooks/useColumnConfig.js';
import { formatDuration } from '../../../lib/format.js';

/**
 * Shared storage key for the standard song-column set (title/artist/album/
 * duration). Every SongTable consumer and LibraryView song list that reuses
 * these column definitions shares one configuration, so hiding or reordering
 * a column follows the user across tracks, search, album, and playlist
 * views. Views with their own column definitions pass their own key.
 */
export const SONG_COLUMN_CONFIG_KEY = 'songs';

/**
 * Row-specific song shape for the table. Hand-maintained on purpose (plan
 * 10d): the table only needs a subset, and the schema-derived Song stays
 * assignable to it. `syncedLyrics` keeps the wire union — rows can carry a
 * raw LRC string, same as the full DTO.
 */
export interface SongListItem {
  id: string;
  title: string;
  artistName?: string;
  albumName?: string;
  artistId?: string | null;
  albumId?: string | null;
  artistEntries?: { id: string; name: string }[];
  duration?: number;
  explicit?: boolean;
  trackNumber?: number;
  discNumber?: number;
  syncedLyrics?: SyncedLyricLine[] | string;
  coverArt?: string;
  albumCoverArt?: string;
}

interface SongTableProps<T extends SongListItem> {
  songs: T[];
  playingId?: string;
  blurExplicit?: boolean;
  showArtist?: boolean;
  showAlbum?: boolean;
  showCover?: boolean;
  onPlay?: (song: T) => void;
  onShufflePlay?: (song: T) => void;
  onPlaySelection?: (songs: T[], startIndex: number) => void;
  renderContextMenu?: (song: T, row: React.ReactNode, selectedRows: T[]) => React.ReactNode;
  getDragSongIds?: (song: T, selectedRows: T[]) => string[] | undefined;
  empty?: React.ReactNode;
  /** Override the # column label for a song. Returning undefined falls back to the 1-based row index. */
  getIndexLabel?: (song: T, index: number) => ReactNode;
  /** Group songs into sections by a shared key. Only contiguous songs with the same key are grouped together. */
  groupBy?: (song: T) => string | undefined;
  /** Render a custom header for a group. Receives the group key and the songs in the group. */
  renderGroupHeader?: (key: string, songs: T[]) => ReactNode;
  /**
   * Per-view key persisting column order/visibility (see useColumnConfig).
   * Defaults to SONG_COLUMN_CONFIG_KEY so every standard song table shares
   * one configuration; pass undefined to keep a fixed layout, or another
   * key when the caller defines unique columns.
   */
  columnConfigKey?: string;
}

export function SongTable<T extends SongListItem>({
  songs,
  playingId,
  blurExplicit,
  showArtist = true,
  showAlbum = true,
  showCover = true,
  onPlay,
  onShufflePlay,
  onPlaySelection,
  renderContextMenu,
  getDragSongIds,
  empty,
  getIndexLabel,
  groupBy,
  renderGroupHeader,
  columnConfigKey = SONG_COLUMN_CONFIG_KEY,
}: SongTableProps<T>) {
  const columns: DataTableColumn<T>[] = [
    {
      id: 'title',
      header: 'Title',
      render: (s) => (
        <span className="flex min-w-0 items-center gap-3">
          {showCover && <TrackCover coverArt={s.coverArt} albumCoverArt={s.albumCoverArt} />}
          <ExplicitTitle
            title={s.title}
            explicit={s.explicit}
            blur={blurExplicit}
            className="block min-w-0 truncate"
          />
        </span>
      ),
    },
  ];

  if (showArtist) {
    columns.push({
      id: 'artist',
      header: 'Artist',
      render: (s) => {
        const entries =
          s.artistEntries && s.artistEntries.length > 0
            ? s.artistEntries
            : s.artistName
              ? [{ id: s.artistId ?? null, name: s.artistName }]
              : [];
        if (entries.length === 0) return '-';
        return (
          <span className="inline-flex flex-wrap gap-x-1">
            {entries.map((artist, index) => (
              <span key={artist.id ?? `artist-${index}`}>
                {artist.id ? (
                  <Link href={`/artists/${artist.id}`} className="hover:text-primary">
                    {artist.name}
                  </Link>
                ) : (
                  artist.name
                )}
                {index < entries.length - 1 && ','}
              </span>
            ))}
          </span>
        );
      },
    });
  }

  if (showAlbum) {
    columns.push({
      id: 'album',
      header: 'Album',
      render: (s) =>
        s.albumName ? (
          s.albumId ? (
            <Link href={`/albums/${s.albumId}`} className="hover:text-primary">
              {s.albumName}
            </Link>
          ) : (
            s.albumName
          )
        ) : (
          '-'
        ),
    });
  }

  columns.push({
    id: 'duration',
    header: 'Duration',
    className: 'w-24 text-right',
    render: (s) => (
      <span className="font-mono tabular-nums">{s.duration ? formatDuration(s.duration) : '-'}</span>
    ),
  });

  const selection = useLibrarySelection(songs, (s) => s.id, onPlaySelection);

  const columnConfig = useColumnConfig(
    columnConfigKey,
    columns.map((column) => ({
      key: column.id,
      label: typeof column.header === 'string' ? column.header : column.id,
    })),
    DEFAULT_LOCKED_COLUMN_KEYS,
  );
  const visibleColumns = resolveColumns(columns, columnConfig.visibleKeys);

  const allColumns: DataTableColumn<T>[] = [];
  if (onPlay) {
    allColumns.push({
      id: '__index',
      header: '#',
      ariaLabel: 'Track number',
      width: 48,
      minWidth: 40,
      maxWidth: 72,
      resizable: false,
      truncate: false,
      className: 'w-12 py-2 px-2 pr-1 text-center',
      render: (song, index) => {
        const isPlaying = playingId !== undefined && playingId === song.id;
        const indexLabel = getIndexLabel?.(song, index);
        return (
          <span className="group/play relative inline-flex h-5 w-6 items-center justify-center text-on-surface-variant">
            <span className="transition group-hover/play:opacity-0">
              {isPlaying ? <PlayingIndicator size={14} /> : indexLabel !== undefined && indexLabel !== null ? indexLabel : index + 1}
            </span>
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition group-hover/play:opacity-100">
              <span className="pointer-events-auto">
                <PlayButton
                  variant="inline"
                  onPlay={() => onPlay(song)}
                  onShufflePlay={onShufflePlay ? () => onShufflePlay(song) : undefined}
                />
              </span>
            </span>
          </span>
        );
      },
    });
  }
  for (const col of visibleColumns) {
    allColumns.push({
      ...col,
      width: columnConfig.widths[col.id] ?? col.width,
    });
  }

  return (
    <div>
      {columnConfigKey && songs.length > 0 && (
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-on-surface-variant">
            {songs.length} track{songs.length === 1 ? '' : 's'}
          </span>
          <ColumnConfigModal
            entries={columnConfig.entries}
            onSave={columnConfig.save}
          />
        </div>
      )}
      <DataTable<T>
        tableClassName="table-fixed"
        columns={allColumns}
        rows={songs}
        getRowId={(s) => s.id}
        empty={empty}
        playingId={playingId}
        selectable={selection.selectable}
        selectedKeys={selection.selectedIds}
        onSelectionChange={(_keys, row, event) => {
          if (row && event) selection.handleRowSelect(row, event as unknown as React.MouseEvent);
        }}
        onRowAction={(song) => selection.handleRowActivate(song)}
        onEscapeClear={selection.clearSelection}
        renderContextMenu={renderContextMenu}
        groupBy={groupBy}
        renderGroupHeader={renderGroupHeader}
        resizable={columnConfigKey !== undefined}
        onColumnWidthsChange={columnConfig.saveWidths}
        dragPointerSource="item"
        getDragItems={(keys) => {
          const firstId = [...keys][0];
          const anchor = songs.find((s) => s.id === firstId);
          if (!anchor) return [];
          const selectedRows = songs.filter((s) => keys.has(s.id));
          const ids = getDragSongIds
            ? getDragSongIds(anchor, selectedRows.length > 0 ? selectedRows : [anchor])
            : selectedRows.length > 0 ? selectedRows.map((s) => s.id) : [anchor.id];
          return ids && ids.length > 0 ? getSongDragItems(ids) : [];
        }}
      />
    </div>
  );
}
