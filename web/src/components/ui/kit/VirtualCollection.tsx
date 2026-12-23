import { useVirtualizer } from '@tanstack/react-virtual';

export interface VirtualWindowOptions<T> {
  items: T[];
  getId: (item: T) => string;
  scrollElement: HTMLElement | null;
  estimateSize: () => number;
  enabled?: boolean;
  lanes?: number;
  overscan?: number;
}

export function useVirtualWindow<T>({
  items,
  getId,
  scrollElement,
  estimateSize,
  enabled = true,
  lanes = 1,
  overscan = 5,
}: VirtualWindowOptions<T>) {
  const active = enabled && scrollElement !== null;
  const virtualizer = useVirtualizer({
    enabled: active,
    count: items.length,
    lanes: Math.max(1, lanes),
    getScrollElement: () => scrollElement,
    estimateSize,
    overscan,
    getItemKey: (index) => {
      const item = items[index];
      return item !== undefined ? getId(item) : index;
    },
  });

  return {
    active,
    virtualizer,
    virtualItems: active ? virtualizer.getVirtualItems() : [],
    totalSize: active ? virtualizer.getTotalSize() : 0,
  };
}
