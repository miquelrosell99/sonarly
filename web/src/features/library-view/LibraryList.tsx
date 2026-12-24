import type { ReactNode, MouseEvent as ReactMouseEvent } from 'react';
import { cn } from '../../lib/cn.js';
import { DataTable, type DataTableColumn } from '../../components/ui/kit/DataTable.js';
import { reorderItems } from '../../components/ui/kit/SortableCollection.js';
import { Button } from '../../components/ui/kit/Button.js';
import { Icon } from '../../components/ui/kit/Icon.js';
import { PlayButton } from '../player/PlayButton.js';
import { PlayingIndicator } from '../player/PlayingIndicator.js';
import { FavoriteButton, StarRating } from '../entities/ActionButtons.js';
import { getSongDragItems } from '../songs/songDragAdapter.js';
import type { LibrarySelection } from './useLibrarySelection.js';
import type { LibraryViewColumn } from './types.js';

export interface LibraryListProps<T> {
  data: T[];
  getId: (item: T) => string;
  getHref: (item: T) => string;
  columns: LibraryViewColumn<T>[];
  columnWidths?: Record<string, number>;
  onColumnWidthsChange?: (widths: Record<string, number>) => void;
  onPlay?: (item: T) => void;
  onShufflePlay?: (data: T[]) => void;
  disableRowShuffle?: boolean;
  onFavorite?: (item: T, starred: boolean) => void;
  onRate?: (item: T, rating?: number) => void;
  getFavorite?: (item: T) => boolean | undefined;
  getRating?: (item: T) => number | undefined;
  renderContextMenu?: (item: T, children: ReactNode, selectedItems: T[]) => ReactNode;
  renderRowActions?: (item: T) => ReactNode;
  getRowClassName?: (item: T) => string;
  getIndexLabel?: (item: T, index: number) => ReactNode;
  groupBy?: (item: T) => string | undefined;
  renderGroupHeader?: (key: string, items: T[]) => ReactNode;
  getDragSongIds?: (item: T, selectedItems: T[]) => string[] | undefined;
  playingId?: string;
  sortable?: boolean;
  onReorder?: (items: T[]) => void;
  scrollParent: HTMLElement | null;
  virtualizeThreshold: number;
  selection: LibrarySelection<T>;
}

export function LibraryList<T>({
  data,
  getId,
  columns,
  columnWidths,
  onColumnWidthsChange,
  onPlay,
  onShufflePlay,
  disableRowShuffle,
  onFavorite,
  onRate,
  getFavorite,
  getRating,
  renderContextMenu,
  getRowClassName,
  getIndexLabel,
  groupBy,
  renderGroupHeader,
  getDragSongIds,
  playingId,
  sortable = false,
  onReorder,
  scrollParent,
  virtualizeThreshold,
  selection,
  renderRowActions,
}: LibraryListProps<T>) {
  const tableColumns: DataTableColumn<T>[] = [];

  if (sortable) {
    tableColumns.push({
      id: '__reorder',
      header: '',
      ariaLabel: 'Reorder',
      width: 40,
      minWidth: 36,
      maxWidth: 56,
      resizable: false,
      truncate: false,
      className: 'w-10 py-2 pl-2 pr-1',
      render: () => (
        <Button
          slot="drag"
          variant="ghost"
          size="icon"
          aria-label="Drag to reorder"
          className="h-6 w-6 cursor-grab items-center justify-center p-0 text-on-surface-variant hover:text-on-surface active:cursor-grabbing touch-48"
        >
          <Icon name="drag-vertical" size={18} />
        </Button>
      ),
    });
  }

  tableColumns.push({
    id: '__index',
    header: '#',
    ariaLabel: 'Track number',
    width: 48,
    minWidth: 40,
    maxWidth: 72,
    resizable: false,
    truncate: false,
    className: 'relative w-12 whitespace-nowrap px-2 pr-1 text-center',
    render: (item, index) => {
      const isPlaying = playingId !== undefined && playingId === getId(item);
      const indexLabel = getIndexLabel?.(item, index);
      return (
        <>
          {isPlaying && (
            <span className="absolute left-0 top-1/2 h-5 w-[2.5px] -translate-y-1/2 rounded-full bg-primary" />
          )}
          <span className="group/play relative inline-flex h-6 w-6 items-center justify-center text-on-surface-variant">
            <span className="transition group-hover/play:opacity-0">
              {isPlaying ? (
                <PlayingIndicator size={14} />
              ) : indexLabel !== undefined && indexLabel !== null ? (
                indexLabel
              ) : (
                index + 1
              )}
            </span>
            {onPlay && (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition group-focus-within/play:opacity-100 group-hover/play:opacity-100">
                <span className="pointer-events-auto">
                  <PlayButton
                    variant="inline"
                    onPlay={() => onPlay(item)}
                    onShufflePlay={onShufflePlay && !disableRowShuffle ? () => onShufflePlay(data) : undefined}
                  />
                </span>
              </span>
            )}
          </span>
        </>
      );
    },
  });

  for (const column of columns) {
    tableColumns.push({
      id: column.id,
      header: column.header,
      width: columnWidths?.[column.id] ?? column.width,
      minWidth: column.minWidth,
      maxWidth: column.maxWidth,
      isRowHeader: column.isRowHeader,
      className: column.className,
      render: (row, index) => column.render(row, index),
    });
  }

  if (onFavorite) {
    tableColumns.push({
      id: '__favorite',
      header: '',
      ariaLabel: 'Favorite',
      width: 40,
      minWidth: 36,
      maxWidth: 64,
      resizable: false,
      truncate: false,
      className: 'hidden w-10 py-2 pr-4 lg:table-cell',
      render: (item) => {
        const starred = getFavorite?.(item);
        return (
          <span
            className={cn(
              'inline-flex transition-opacity',
              !starred && 'opacity-0 hover-reveal group-hover:opacity-100 group-focus-within:opacity-100',
            )}
          >
            <FavoriteButton starred={starred} onClick={() => onFavorite(item, !starred)} />
          </span>
        );
      },
    });
  }

  if (onRate) {
    tableColumns.push({
      id: '__rating',
      header: '',
      ariaLabel: 'Rating',
      width: 128,
      minWidth: 96,
      maxWidth: 200,
      resizable: false,
      truncate: false,
      className: 'hidden w-32 py-2 pr-4 lg:table-cell',
      render: (item) => {
        const rating = getRating?.(item);
        return (
          <span
            className={cn(
              'inline-flex transition-opacity',
              !rating && 'opacity-0 hover-reveal group-hover:opacity-100 group-focus-within:opacity-100',
            )}
          >
            <StarRating rating={rating} onRate={(value) => onRate(item, value || undefined)} />
          </span>
        );
      },
    });
  }

  if (renderRowActions) {
    tableColumns.push({
      id: '__actions',
      header: '',
      ariaLabel: 'Actions',
      width: 48,
      minWidth: 44,
      maxWidth: 72,
      resizable: false,
      truncate: false,
      className: 'w-12 py-2 pr-2 text-right',
      render: (item) => renderRowActions(item),
    });
  }

  const getDragItems = getDragSongIds
    ? (keys: Set<string>) => {
        const firstKey = [...keys][0];
        const anchor = data.find((item) => getId(item) === firstKey);
        if (!anchor) return [];
        const selectedRows = data.filter((item) => keys.has(getId(item)));
        const dragIds = getDragSongIds(anchor, selectedRows.length > 0 ? selectedRows : [anchor]);
        return dragIds && dragIds.length > 0 ? getSongDragItems(dragIds) : [];
      }
    : undefined;

  return (
    <DataTable<T>
      rows={data}
      columns={tableColumns}
      getRowId={getId}
      ariaLabel="Library items"
      tableClassName="table-fixed"
      selectable={selection.selectable}
      selectedKeys={selection.selectedIds}
      onSelectionChange={(_keys, row, event) => {
        if (row && event) selection.handleRowSelect(row, event as unknown as ReactMouseEvent);
      }}
      onRowAction={(item) => selection.handleRowActivate(item)}
      onEscapeClear={selection.clearSelection}
      virtualize={!sortable && !groupBy && data.length > virtualizeThreshold}
      scrollElement={scrollParent}
      groupBy={groupBy}
      renderGroupHeader={renderGroupHeader}
      playingId={playingId}
      getRowClassName={getRowClassName}
      resizable={Boolean(onColumnWidthsChange)}
      onColumnWidthsChange={onColumnWidthsChange}
      renderContextMenu={renderContextMenu}
      onReorder={
        sortable && onReorder
          ? (keys, targetKey, dropPosition) => onReorder(reorderItems(data, keys, getId, targetKey, dropPosition))
          : undefined
      }
      getDragItems={getDragItems}
      dragPointerSource={sortable || !getDragSongIds ? 'handle' : 'item'}
    />
  );
}
