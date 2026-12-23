import type { CSSProperties, ReactNode } from 'react';
import { GridList as RACGridList, GridListItem } from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { useVirtualWindow } from './VirtualCollection.js';

function defaultColumns(width: number): number {
  if (width >= 1024) return 5;
  if (width >= 768) return 4;
  if (width >= 480) return 3;
  return 2;
}

export interface CollectionGridProps<T> {
  items: T[];
  getId: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  ariaLabel?: string;
  className?: string;
  itemClassName?: string;
  virtualize?: boolean;
  scrollElement?: HTMLElement | null;
  columns?: (width: number) => number;
  estimateItemHeight?: (laneWidth: number) => number;
}

const GAP = 16;
const FALLBACK_CARDS = 20;

export function CollectionGrid<T>({
  items,
  getId,
  renderItem,
  ariaLabel = 'Items',
  className,
  itemClassName,
  virtualize = false,
  scrollElement = null,
  columns = defaultColumns,
  estimateItemHeight = (laneWidth) => laneWidth + 96,
}: CollectionGridProps<T>) {
  const lanes = Math.max(1, columns(scrollElement?.getBoundingClientRect().width ?? 0));
  const { active, virtualizer, virtualItems, totalSize } = useVirtualWindow({
    items,
    getId,
    scrollElement,
    estimateSize: () => {
      const width = scrollElement?.getBoundingClientRect().width ?? 0;
      const laneW = Math.max(1, Math.floor((width - GAP * (lanes - 1)) / lanes));
      return estimateItemHeight(laneW);
    },
    enabled: virtualize,
    lanes,
    overscan: 5,
  });

  if (virtualize) {
    if (!active || virtualItems.length === 0) {
      const shown = items.length > FALLBACK_CARDS ? items.slice(0, FALLBACK_CARDS) : items;
      return (
        <RACGridList aria-label={ariaLabel} className={cn(className)} items={shown}>
          {(item: T) => (
            <GridListItem id={getId(item)} textValue={String(getId(item))} className={itemClassName}>
              {renderItem(item, items.indexOf(item))}
            </GridListItem>
          )}
        </RACGridList>
      );
    }
    return (
      <RACGridList
        aria-label={ariaLabel}
        items={virtualItems.map((vi) => items[vi.index]).filter((x): x is T => x !== undefined)}
        className={cn('relative w-full', className)}
        style={{ height: totalSize } as CSSProperties}
      >
        {(item: T) => {
          const vi = virtualItems.find((v) => items[v.index] !== undefined && getId(items[v.index] as T) === getId(item));
          const style: CSSProperties = vi
            ? {
                position: 'absolute',
                left: 0,
                top: 0,
                width: `${100 / lanes}%`,
                padding: GAP / 2,
                transform: `translateX(${vi.lane * 100}%) translateY(${vi.start}px)`,
              }
            : {};
          return (
            <GridListItem
              id={getId(item)}
              textValue={String(getId(item))}
              className={cn(itemClassName)}
              style={style}
              ref={(el: HTMLDivElement | null) => {
                if (el) virtualizer.measureElement(el);
              }}
            >
              {renderItem(item, vi?.index ?? items.indexOf(item))}
            </GridListItem>
          );
        }}
      </RACGridList>
    );
  }

  return (
    <RACGridList aria-label={ariaLabel} items={items} className={cn(className)}>
      {(item: T) => (
        <GridListItem id={getId(item)} textValue={String(getId(item))} className={itemClassName}>
          {renderItem(item, items.indexOf(item))}
        </GridListItem>
      )}
    </RACGridList>
  );
}
