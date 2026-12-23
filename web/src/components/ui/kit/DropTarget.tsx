import { useRef } from 'react';
import { useDrop } from 'react-aria-components';

export interface UseDropTargetOptions {
  acceptType: string;
  isDisabled?: boolean;
  onDropItems: (values: string[]) => void;
}

export function useDropTarget({ acceptType, isDisabled = false, onDropItems }: UseDropTargetOptions) {
  const ref = useRef<HTMLDivElement | null>(null);
  const handlerRef = useRef(onDropItems);
  handlerRef.current = onDropItems;

  const { dropProps, isDropTarget } = useDrop({
    ref,
    isDisabled,
    getDropOperation: (types) => {
      return !isDisabled && types.has(acceptType) ? 'copy' : 'cancel';
    },
    onDrop: (event) => {
      const texts = event.items.filter((item) => item.kind === 'text');
      if (texts.length === 0) return;
      void Promise.all(texts.map((item) => item.getText(acceptType))).then((values) => {
        const found = values.filter((value): value is string => typeof value === 'string' && value.length > 0);
        if (found.length > 0) handlerRef.current(found);
      });
    },
  });

  return { ref, dropTargetProps: dropProps, isDropTarget };
}
