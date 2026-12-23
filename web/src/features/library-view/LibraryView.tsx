import { Icon } from '../../components/ui/kit/Icon.js';
import { PageState } from '../shell/PageState.js';
import { GridPageSkeleton, ListPageSkeleton } from '../shell/Skeletons.js';
import { useDelayedVisible } from '../../hooks/useDelayedVisible.js';
import { useScrollParent } from '../../components/ui/kit/ScrollArea.js';
import { usePersistentViewMode } from '../../hooks/usePersistentViewMode.js';
import {
  useColumnConfig,
  resolveColumns,
  DEFAULT_LOCKED_COLUMN_KEYS,
  type ColumnConfigColumn,
} from '../../hooks/useColumnConfig.js';
import { ColumnConfigModal } from './ColumnConfigModal.js';
import { FavoriteButton, StarRating } from '../entities/ActionButtons.js';
import { cn } from '../../lib/cn.js';
import { LibraryList } from './LibraryList.js';
import { LibraryGrid } from './LibraryGrid.js';
import { useLibrarySelection } from './useLibrarySelection.js';
import type { LibraryViewColumn, LibraryViewProps } from './types.js';

export function LibraryView<T>({
  title,
  data,
  isLoading,
  error,
  columns,
  cardFields,
  getId,
  getHref,
  onPlay,
  onPlaySelection,
  onShufflePlay,
  disableRowShuffle,
  onFavorite,
  onRate,
  getFavorite,
  getRating,
  renderContextMenu,
  renderRowActions,
  emptyMessage = 'No items found.',
  emptyDescription,
  emptyAction,
  onRetry,
  defaultView = 'list',
  availableViews = ['list', 'grid'],
  viewModeKey,
  columnConfigKey,
  getCover,
  getCoverAlt,
  renderCover,
  playingId,
  sortable = false,
  onReorder,
  getRowClassName,
  getIndexLabel,
  groupBy,
  renderGroupHeader,
  getDragSongIds,
  virtualizeThreshold = 150,
}: LibraryViewProps<T>) {
  const effectiveDefaultView = availableViews.includes(defaultView) ? defaultView : availableViews[0];
  const [viewMode, setViewMode] = usePersistentViewMode(viewModeKey, effectiveDefaultView, availableViews);
  // Column configuration (audit: column configurator) — order + visibility
  // persist per view key on Save. Title reorders but never hides; fixed row
  // actions are not listed. Without a key the view renders its natural set.
  const interactionColumns: LibraryViewColumn<T>[] = [];
  if (columnConfigKey !== undefined && onFavorite) {
    interactionColumns.push({
      id: 'favorite',
      header: 'Favorite',
      className: 'hidden w-20 lg:table-cell',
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
  if (columnConfigKey !== undefined && onRate) {
    interactionColumns.push({
      id: 'rating',
      header: 'Rating',
      className: 'hidden w-32 lg:table-cell',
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
  const configurableColumns = [
    ...columns.filter((column) => column.defaultVisible !== false),
    ...interactionColumns,
    ...columns.filter((column) => column.defaultVisible === false),
  ];
  const availableColumns: ColumnConfigColumn[] = configurableColumns.map((column) => ({
    key: column.id,
    label: typeof column.header === 'string' ? column.header : column.id,
    defaultVisible: column.defaultVisible,
  }));
  const columnConfig = useColumnConfig(columnConfigKey, availableColumns, DEFAULT_LOCKED_COLUMN_KEYS);
  const visibleColumns = resolveColumns(configurableColumns, columnConfig.visibleKeys);
  const selection = useLibrarySelection(data, getId, onPlaySelection);
  const { ref: scrollAnchorRef, scrollParent } = useScrollParent<HTMLDivElement>();

  const errorText = error instanceof Error ? error.message : error ?? null;

  // Loading choreography (design-system 2.6): nothing below 300 ms, then a
  // layout-shaped skeleton grid/list instead of a spinner in an empty page.
  const showSkeleton = useDelayedVisible(!!isLoading, 300);

  if (isLoading) {
    return (
      <div>
        {title && <h1 className="mb-4 font-display text-lg font-semibold tracking-tight">{title}</h1>}
        {showSkeleton ? (viewMode === 'grid' ? <GridPageSkeleton /> : <ListPageSkeleton />) : null}
      </div>
    );
  }

  if (errorText) {
    return (
      <div>
        {title && <h1 className="mb-4 font-display text-lg font-semibold tracking-tight">{title}</h1>}
        <PageState error={errorText} onRetry={onRetry}>{null}</PageState>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div>
        {title && <h1 className="mb-4 font-display text-lg font-semibold tracking-tight">{title}</h1>}
        <PageState isEmpty emptyMessage={emptyMessage} emptyDescription={emptyDescription} emptyAction={emptyAction}>{null}</PageState>
      </div>
    );
  }

  const showColumnConfig = columnConfigKey !== undefined && viewMode === 'list';

  const shared = {
    data,
    getId,
    getHref,
    onPlay,
    onShufflePlay,
    disableRowShuffle,
    onFavorite,
    onRate,
    getFavorite,
    getRating,
    renderContextMenu,
    renderRowActions,
    playingId,
    scrollParent,
    virtualizeThreshold,
  };

  return (
    <div ref={scrollAnchorRef}>
      {(title || showColumnConfig) && (
        <div className="mb-4 flex items-center justify-between">
          {title && <h1 className="font-display text-lg font-semibold tracking-tight">{title}</h1>}
          <div className="flex items-center gap-2">
            {onShufflePlay && (
              <button
                type="button"
                aria-label="Shuffle play"
                onClick={() => onShufflePlay(data)}
                disabled={data.length === 0}
                className="hit-area inline-flex items-center rounded-item border border-outline bg-surface p-2 text-on-surface transition hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
              >
                <Icon name="shuffle" size={20} />
              </button>
            )}
            {availableViews.length > 1 && (
              <div className="flex items-center rounded-item border border-outline bg-surface p-1">
                {availableViews.includes('list') && (
                  <button
                    type="button"
                    aria-label="List view"
                    onClick={() => setViewMode('list')}
                    className={cn(
                      'rounded-full aspect-square p-1 leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary touch-48',
                      viewMode === 'list' ? 'bg-surface-container-high text-primary' : 'text-on-surface-variant hover:text-on-surface',
                    )}
                  >
                    <Icon name="format-list-bulleted" size={20} />
                  </button>
                )}
                {availableViews.includes('grid') && (
                  <button
                    type="button"
                    aria-label="Grid view"
                    onClick={() => setViewMode('grid')}
                    className={cn(
                      'rounded-full aspect-square p-1 leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary touch-48',
                      viewMode === 'grid' ? 'bg-surface-container-high text-primary' : 'text-on-surface-variant hover:text-on-surface',
                    )}
                  >
                    <Icon name="view-grid-outline" size={20} />
                  </button>
                )}
              </div>
            )}
            {showColumnConfig && (
              <ColumnConfigModal
                entries={columnConfig.entries}
                onSave={columnConfig.save}
              />
            )}
          </div>
        </div>
      )}
      {viewMode === 'list' ? (
        <LibraryList
          {...shared}
          onFavorite={columnConfigKey === undefined ? onFavorite : undefined}
          onRate={columnConfigKey === undefined ? onRate : undefined}
          columns={visibleColumns}
          columnWidths={columnConfig.widths}
          onColumnWidthsChange={columnConfigKey !== undefined ? columnConfig.saveWidths : undefined}
          sortable={sortable}
          onReorder={onReorder}
          getRowClassName={getRowClassName}
          getIndexLabel={getIndexLabel}
          groupBy={groupBy}
          renderGroupHeader={renderGroupHeader}
          getDragSongIds={getDragSongIds}
          selection={selection}
        />
      ) : (
        <LibraryGrid
          {...shared}
          cardFields={cardFields}
          getCover={getCover}
          getCoverAlt={getCoverAlt}
          renderCover={renderCover}
        />
      )}
    </div>
  );
}
