import type { ReactNode } from 'react';
import { Card } from '../entities/Card.js';
import { CoverArt } from '../entities/CoverArt.js';
import { CollectionGrid } from '../../components/ui/kit/CollectionGrid.js';
import type { LibraryViewCardField } from './types.js';

export interface LibraryGridProps<T> {
  data: T[];
  getId: (item: T) => string;
  getHref: (item: T) => string;
  cardFields: LibraryViewCardField<T>[];
  onPlay?: (item: T) => void;
  onShufflePlay?: (data: T[]) => void;
  disableRowShuffle?: boolean;
  onFavorite?: (item: T, starred: boolean) => void;
  onRate?: (item: T, rating?: number) => void;
  getFavorite?: (item: T) => boolean | undefined;
  getRating?: (item: T) => number | undefined;
  renderContextMenu?: (item: T, children: ReactNode, selectedItems: T[]) => ReactNode;
  getCover?: (item: T) => string | undefined;
  getCoverAlt?: (item: T) => string;
  renderCover?: (item: T) => ReactNode;
  playingId?: string;
  scrollParent: HTMLElement | null;
  virtualizeThreshold: number;
}

export function LibraryGrid<T>({
  data,
  getId,
  getHref,
  cardFields,
  onPlay,
  onShufflePlay,
  disableRowShuffle,
  onFavorite,
  onRate,
  getFavorite,
  getRating,
  renderContextMenu,
  getCover,
  getCoverAlt,
  renderCover,
  playingId,
  scrollParent,
  virtualizeThreshold,
}: LibraryGridProps<T>) {
  const renderCard = (item: T) => {
    const starred = getFavorite?.(item);
    const rating = getRating?.(item);
    const coverId = getCover?.(item);
    const customCover = renderCover?.(item);
    const isPlaying = playingId !== undefined && playingId === getId(item);
    const [titleField, ...extraFields] = cardFields;
    const coverElement =
      customCover ??
      (coverId !== undefined ? (
        <CoverArt coverArt={coverId} alt={getCoverAlt?.(item) ?? 'Cover art'} />
      ) : undefined);
    const card = (
      <Card
        href={getHref(item)}
        title={titleField ? titleField.render(item) : ''}
        fields={extraFields.map((field) => ({
          content: field.render(item),
          href: field.getHref?.(item),
        }))}
        cover={coverElement}
        favorite={onFavorite ? { starred, onClick: () => onFavorite(item, !starred) } : undefined}
        rating={onRate ? { value: rating, onRate: (value) => onRate(item, value || undefined) } : undefined}
        play={onPlay ? { onPlay: () => onPlay(item), onShufflePlay: onShufflePlay && !disableRowShuffle ? () => onShufflePlay(data) : undefined } : undefined}
        isPlaying={isPlaying}
      />
    );
    return renderContextMenu ? renderContextMenu(item, card, [item]) : card;
  };

  return (
    <div className="library-view-grid">
      <CollectionGrid
        items={data}
        getId={getId}
        ariaLabel="Library cards"
        virtualize={data.length > virtualizeThreshold}
        scrollElement={scrollParent}
        className={data.length > virtualizeThreshold ? '' : 'grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'}
        itemClassName="rounded-item outline-none focus-visible:ring-2 focus-visible:ring-primary"
        columns={(width) => (width >= 1024 ? 5 : width >= 768 ? 4 : width >= 640 ? 3 : 2)}
        renderItem={(item) => renderCard(item)}
      />
    </div>
  );
}
