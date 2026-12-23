import { useRef, type ReactNode } from 'react';
import { useDrag, useDrop } from 'react-aria-components';
import { mergeProps } from 'react-aria/mergeProps';
import { cn } from '../../../lib/cn.js';

const SORTABLE_ITEM_TYPE = 'application/x-sonarly-sortable-item';

export function reorderItems<T>(
  items: T[],
  keys: Set<string>,
  getId: (item: T) => string,
  targetKey: string,
  dropPosition: string,
): T[] {
  if (keys.size === 0) return items;
  const moved = items.filter((item) => keys.has(getId(item)));
  if (moved.length === 0 || (keys.has(targetKey) && keys.size === 1)) return items;
  const remaining = items.filter((item) => !keys.has(getId(item)));
  const targetIndex = remaining.findIndex((item) => getId(item) === targetKey);
  if (targetIndex === -1) return items;
  const insertAt = dropPosition === 'after' ? targetIndex + 1 : targetIndex;
  return [...remaining.slice(0, insertAt), ...moved, ...remaining.slice(insertAt)];
}

interface SortableItemProps<T> {
  item: T;
  index: number;
  getId: (item: T) => string;
  getTextValue: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  onMove: (fromKey: string, toKey: string) => void;
  itemClassName?: string;
  isDisabled?: boolean;
}

function SortableItem<T>({ item, index, getId, getTextValue, renderItem, onMove, itemClassName, isDisabled }: SortableItemProps<T>) {
  const ref = useRef<HTMLDivElement | null>(null);
  const key = getId(item);
  const { dragProps, isDragging } = useDrag({
    getItems: () => [{ [SORTABLE_ITEM_TYPE]: key }],
    isDisabled,
  });
  const { dropProps, isDropTarget } = useDrop({
    ref,
    isDisabled,
    getDropOperation: (types) => (!isDisabled && types.has(SORTABLE_ITEM_TYPE) ? 'move' : 'cancel'),
    onDrop: (event) => {
      const textItems = event.items.filter((entry) => entry.kind === 'text');
      if (textItems.length === 0) return;
      void Promise.all(textItems.map((entry) => entry.getText(SORTABLE_ITEM_TYPE))).then((fromKeys) => {
        for (const fromKey of fromKeys) {
          if (!fromKey || fromKey === key) continue;
          onMove(fromKey, key);
        }
      });
    },
  });

  return (
    <div
      ref={ref}
      tabIndex={0}
      aria-label={getTextValue(item)}
      {...mergeProps(dropProps, dragProps)}
      className={cn(itemClassName, (isDropTarget || isDragging) && 'ring-2 ring-inset ring-primary', isDragging && 'opacity-60')}
    >
      {renderItem(item, index)}
    </div>
  );
}

export interface SortableCollectionProps<T> {
  items: T[];
  getId: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  onReorder: (next: T[]) => void;
  ariaLabel?: string;
  className?: string;
  itemClassName?: string;
  getTextValue?: (item: T) => string;
  direction?: 'vertical' | 'horizontal';
  isDisabled?: boolean;
}

export function SortableCollection<T>({
  items,
  getId,
  renderItem,
  onReorder,
  ariaLabel = 'Sortable items',
  className,
  itemClassName,
  getTextValue,
  direction = 'vertical',
  isDisabled = false,
}: SortableCollectionProps<T>) {
  const handleMove = (fromKey: string, toKey: string) => {
    const fromIdx = items.findIndex((item) => getId(item) === fromKey);
    const toIdx = items.findIndex((item) => getId(item) === toKey);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
    const next = [...items];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onReorder(next);
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(direction === 'horizontal' ? 'flex flex-row flex-wrap items-center gap-1.5' : 'flex flex-col gap-1', className)}
    >
      {items.map((item, index) => (
        <SortableItem
          key={getId(item)}
          item={item}
          index={index}
          getId={getId}
          getTextValue={getTextValue ?? getId}
          renderItem={renderItem}
          onMove={handleMove}
          itemClassName={itemClassName}
          isDisabled={isDisabled}
        />
      ))}
    </div>
  );
}
