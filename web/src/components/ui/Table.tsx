import { Fragment, useState, type MouseEvent, type KeyboardEvent, type ReactNode, cloneElement, isValidElement } from 'react';
import { cn } from '../../lib/cn.js';
import { startSongsDrag } from '../../lib/dragSongs.js';
import { PlayButton } from '../../features/player/PlayButton.js';
import { PlayingIndicator } from '../../features/player/PlayingIndicator.js';

export interface TableColumn<T> {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  className?: string;
}

interface TableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
  onPlay?: (row: T) => void;
  onShufflePlay?: (row: T) => void;
  onPlaySelection?: (rows: T[], startIndex: number) => void;
  playingId?: string;
  renderRow?: (row: T, element: ReactNode, selectedRows: T[]) => ReactNode;
  indexPad?: number;
  className?: string;
  /** Override the displayed index label for a row. Returning undefined falls back to the 1-based row index. */
  getIndexLabel?: (row: T, index: number) => ReactNode;
  /** Group rows into sections by a shared key. Only contiguous rows with the same key are grouped together. */
  groupBy?: (row: T) => string | undefined;
  /** Render a custom header for a group. Receives the group key and the rows in the group. */
  renderGroupHeader?: (key: string, rows: T[]) => ReactNode;
  /**
   * Song-list opt-in for drag-and-drop: return the song ids a row drag
   * carries (usually the multi-selection when the row is part of it).
   * Enables dragging rows onto sidebar playlists. Omit for non-song tables.
   */
  getDragSongIds?: (row: T, selectedRows: T[]) => string[] | undefined;
}

function isInteractiveTarget(target: EventTarget, currentTarget: EventTarget) {
  let node: Node | null = target as Node;
  while (node && node !== currentTarget) {
    if (node instanceof Element) {
      const tag = node.tagName.toLowerCase();
      if (tag === 'a' || tag === 'button' || node.getAttribute('role') === 'menuitem') {
        return true;
      }
    }
    node = node.parentNode;
  }
  return false;
}

export function Table<T>({
  columns,
  rows,
  rowKey,
  empty,
  onPlay,
  onShufflePlay,
  onPlaySelection,
  playingId,
  renderRow,
  indexPad,
  className,
  getIndexLabel,
  groupBy,
  renderGroupHeader,
  getDragSongIds,
}: TableProps<T>) {
  const selectable = Boolean(onPlaySelection);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);

  const clearSelection = () => {
    setSelectedIds(new Set());
    setLastSelectedId(null);
  };

  const selectOnly = (id: string) => {
    setSelectedIds(new Set([id]));
    setLastSelectedId(id);
  };

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setLastSelectedId(id);
  };

  const selectRange = (fromId: string, toId: string) => {
    const fromIndex = rows.findIndex((row) => rowKey(row) === fromId);
    const toIndex = rows.findIndex((row) => rowKey(row) === toId);
    if (fromIndex === -1 || toIndex === -1) return;

    const start = Math.min(fromIndex, toIndex);
    const end = Math.max(fromIndex, toIndex);
    const next = new Set<string>();
    for (let i = start; i <= end; i++) {
      next.add(rowKey(rows[i]));
    }
    setSelectedIds(next);
    setLastSelectedId(toId);
  };

  const handleRowSelect = (row: T, e: MouseEvent) => {
    if (!selectable) return;
    const id = rowKey(row);
    if (e.shiftKey && lastSelectedId) {
      selectRange(lastSelectedId, id);
    } else if (e.ctrlKey || e.metaKey) {
      toggleSelection(id);
    } else {
      selectOnly(id);
    }
  };

  const handleRowActivate = (row: T) => {
    if (!onPlaySelection) return;
    const id = rowKey(row);
    const selected = selectedIds.size > 0
      ? rows.filter((r) => selectedIds.has(rowKey(r)))
      : [row];
    const startIndex = selected.findIndex((r) => rowKey(r) === id);
    const safeStart = startIndex === -1 ? 0 : startIndex;
    onPlaySelection(selected, safeStart);
  };

  const handleContainerKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      clearSelection();
    }
  };

  const rowIndexMap = new Map<T, number>();
  rows.forEach((row, idx) => rowIndexMap.set(row, idx));

  const selectedRows = selectable ? rows.filter((row) => selectedIds.has(rowKey(row))) : [];

  const groups: { key?: string; rows: T[] }[] = [];
  if (!groupBy) {
    groups.push({ rows });
  } else {
    for (const row of rows) {
      const key = groupBy(row);
      const last = groups[groups.length - 1];
      if (!last || last.key !== key) {
        groups.push({ key, rows: [] });
      }
      groups[groups.length - 1].rows.push(row);
    }
  }

  const groupHeaderColSpan = columns.length + (onPlay ? 1 : 0);

  return (
    <div className="overflow-x-auto" onKeyDown={selectable ? handleContainerKeyDown : undefined}>
      <table className={cn('w-full min-w-[640px] text-left text-sm', className)}>
        {(rows.length > 0 || empty === undefined) && (
        <thead className="border-b border-outline text-xs text-on-surface-variant sm:text-sm">
          <tr>
            {onPlay && <th className="w-12 py-2 px-2 text-center font-medium" aria-label="Track number">#</th>}
            {columns.map((col) => (
              <th
                key={col.key}
                className={cn('truncate py-2 pr-3 font-medium sm:pr-6', col.className)}
                title={typeof col.header === 'string' ? col.header : undefined}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        )}
        <tbody className="divide-y divide-outline">
          {groups.map((group, groupIndex) => (
            <Fragment key={group.key ?? `group-${groupIndex}`}>
              {group.key !== undefined && group.key !== '' && (
                <tr className="border-t border-outline first:border-t-0">
                  <th
                    colSpan={groupHeaderColSpan}
                    className="py-2 pr-4 text-left text-xs font-semibold uppercase tracking-wider text-on-surface-variant"
                    scope="rowgroup"
                  >
                    {renderGroupHeader ? renderGroupHeader(group.key, group.rows) : group.key}
                  </th>
                </tr>
              )}
              {group.rows.map((row) => {
                const index = rowIndexMap.get(row) ?? 0;
                const id = rowKey(row);
                const isSelected = selectable && selectedIds.has(id);
                const isPlayingTitle = playingId !== undefined && playingId === id;
                const cells = columns.map((col) => (
                  <td key={col.key} className={cn('truncate py-2 pr-4 sm:pr-6', col.className)}>
                    {col.render(row)}
                  </td>
                ));
                const titleCell = cells[0];
                const restCells = cells.slice(1);
                const highlightedTitle = isValidElement(titleCell)
                  ? cloneElement(titleCell as React.ReactElement<{ className?: string }>, {
                      className: cn(
                        (titleCell.props as { className?: string }).className,
                        isPlayingTitle && 'text-primary',
                      ),
                    })
                  : titleCell;

                const indexLabel = getIndexLabel?.(row, index);
                const indexContent =
                  indexLabel !== undefined && indexLabel !== null ? (
                    typeof indexLabel === 'number' && indexPad ? (
                      String(indexLabel).padStart(indexPad, '0')
                    ) : (
                      indexLabel
                    )
                  ) : indexPad ? (
                    (index + 1).toString().padStart(indexPad, '0')
                  ) : (
                    index + 1
                  );

                const menuSelection = selectedRows.length > 0 ? selectedRows : [row];
                const dragIds = getDragSongIds?.(row, menuSelection);
                const tr = (
                  <tr
                    key={id}
                    tabIndex={selectable ? 0 : undefined}
                    aria-selected={selectable ? isSelected : undefined}
                    draggable={dragIds !== undefined && dragIds.length > 0}
                    onDragStart={dragIds && dragIds.length > 0 ? (e) => startSongsDrag(e, dragIds) : undefined}
                    className={cn(
                      'transition',
                      selectable && 'group cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                      isSelected ? 'bg-surface-container-high' : selectable ? 'hover:bg-surface-container-high' : '',
                      dragIds !== undefined && dragIds.length > 0 && 'cursor-grab active:cursor-grabbing',
                    )}
                    onClick={selectable ? (e) => {
                      if (isInteractiveTarget(e.target, e.currentTarget)) return;
                      handleRowSelect(row, e);
                    } : undefined}
                    onDoubleClick={selectable ? () => handleRowActivate(row) : undefined}
                    onKeyDown={selectable ? (e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleRowActivate(row);
                      }
                    } : undefined}
                  >
                    {onPlay && (
                      <td className="w-12 py-2 px-2 text-center">
                        <span className="group/play relative inline-flex h-5 w-6 items-center justify-center text-on-surface-variant">
                          <span className="transition group-hover/play:opacity-0">
                            {isPlayingTitle ? <PlayingIndicator size={14} /> : indexContent}
                          </span>
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition group-hover/play:opacity-100">
                            <span className="pointer-events-auto">
                              <PlayButton
                                variant="inline"
                                onPlay={() => onPlay(row)}
                                onShufflePlay={onShufflePlay ? () => onShufflePlay(row) : undefined}
                              />
                            </span>
                          </span>
                        </span>
                      </td>
                    )}
                    {highlightedTitle}
                    {restCells}
                  </tr>
                );

                return renderRow ? (
                  <Fragment key={id}>{renderRow(row, tr, menuSelection)}</Fragment>
                ) : (
                  tr
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && empty !== undefined && (
        <div className="py-8 text-center text-sm text-on-surface-variant">{empty}</div>
      )}
    </div>
  );
}
