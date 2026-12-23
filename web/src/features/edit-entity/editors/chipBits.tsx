import { cn } from '../../../lib/cn.js';
import { Icon } from '../../../components/ui/kit/Icon.js';

export const CHIP_BUTTON_CLASS =
  'rounded-input p-0.5 text-on-surface-variant transition hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:text-primary';

export const CHIP_SHELL_CLASS =
  'group/chip inline-flex items-center gap-0.5 rounded-input bg-surface-container-high py-0.5 text-sm text-on-surface';

export function chipShellClass(padded: boolean, isDragging?: boolean): string {
  return cn(CHIP_SHELL_CLASS, padded ? 'px-2.5' : 'pl-1 pr-2', isDragging && 'relative z-10 opacity-60');
}

/**
 * Move-left/move-right controls for each chip — the explicit button reorder path alongside drag-and-drop.
 */
export function ChipMoveButtons({
  value,
  index,
  total,
  onMove,
}: {
  value: string;
  index: number;
  total: number;
  onMove: (delta: -1 | 1) => void;
}) {
  return (
    <span className="hover-reveal inline-flex items-center opacity-0 transition group-hover/chip:opacity-100 group-focus-within/chip:opacity-100">
      <button
        type="button"
        aria-label={`Move ${value} left`}
        title={`Move ${value} left`}
        disabled={index === 0}
        onPointerDownCapture={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          onMove(-1);
        }}
        className={CHIP_BUTTON_CLASS}
      >
        <Icon name="chevron-left" size={13} />
      </button>
      <button
        type="button"
        aria-label={`Move ${value} right`}
        title={`Move ${value} right`}
        disabled={index === total - 1}
        onPointerDownCapture={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          onMove(1);
        }}
        className={CHIP_BUTTON_CLASS}
      >
        <Icon name="chevron-right" size={13} />
      </button>
    </span>
  );
}

export function ChipRemoveButton({
  value,
  onRemove,
}: {
  value: string;
  onRemove: () => void;
}) {
  return (
    <button
      type="button"
      onPointerDownCapture={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        onRemove();
      }}
      aria-label={`Remove ${value}`}
      title={`Remove ${value}`}
      className={CHIP_BUTTON_CLASS}
    >
      <Icon name="close" size={14} />
    </button>
  );
}
