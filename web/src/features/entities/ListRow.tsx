import { Children, type MouseEvent, type KeyboardEvent, type ReactNode, cloneElement, isValidElement } from 'react';
import { cn } from '../../lib/cn.js';
import { Icon } from '../../components/ui/kit/Icon.js';
import { PlayButton } from '../player/PlayButton.js';
import { FavoriteButton, StarRating } from './ActionButtons.js';
import { PlayingIndicator } from '../player/PlayingIndicator.js';

export interface ListRowActionFavorite {
  starred?: boolean;
  onClick: () => void;
}

export interface ListRowActionRating {
  value?: number;
  onRate: (rating: number) => void;
}

interface ListRowProps {
  href?: string;
  index: number;
  isSelected?: boolean;
  isPlaying?: boolean;
  onSelect?: (e: MouseEvent) => void;
  onActivate?: () => void;
  onPlay?: () => void;
  onShufflePlay?: () => void;
  playLabel?: string;
  favorite?: ListRowActionFavorite;
  rating?: ListRowActionRating;
  onContextMenu?: (e: React.MouseEvent) => void;
  /** Trailing overflow action (e.g. a "..." dropdown) for discoverability on touch. */
  rowActions?: ReactNode;
  sortable?: boolean;
  sortableRef?: React.Ref<HTMLTableRowElement>;
  sortableStyle?: React.CSSProperties;
  isDragging?: boolean;
  dragHandleProps?: Record<string, unknown>;
  /** HTML5 drag source (drag songs to a playlist): makes the row draggable. */
  draggable?: boolean;
  onDragStart?: React.DragEventHandler<HTMLTableRowElement>;
  onDragEnd?: React.DragEventHandler<HTMLTableRowElement>;
  className?: string;
  indexPad?: number;
  indexLabel?: ReactNode;
  children: ReactNode;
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

export function ListRow({
  index,
  isSelected = false,
  isPlaying = false,
  onSelect,
  onActivate,
  onPlay,
  onShufflePlay,
  playLabel,
  favorite,
  rating,
  onContextMenu,
  rowActions,
  sortable = false,
  sortableRef,
  sortableStyle,
  isDragging = false,
  dragHandleProps,
  draggable,
  onDragStart,
  onDragEnd,
  className,
  indexPad,
  indexLabel,
  children,
}: ListRowProps) {
  const handleClick = (e: MouseEvent) => {
    if (isInteractiveTarget(e.target, e.currentTarget)) return;
    onSelect?.(e);
  };

  const handleDoubleClick = (e: MouseEvent) => {
    if (isInteractiveTarget(e.target, e.currentTarget)) return;
    onActivate?.();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onActivate?.();
    }
  };

  const cells = Children.toArray(children);
  const titleCell = cells[0];
  const restCells = cells.slice(1);

  const highlightedTitle = isValidElement(titleCell)
    ? cloneElement(titleCell as import("react").ReactElement<Record<string, unknown>>, {
        className: cn(
          (titleCell.props as { className?: string }).className,
          // Title column reads 600 per spec; Tailwind emits font-semibold
          // after font-medium, so this deterministically wins over a
          // column-level font-medium.
          'font-semibold',
          isPlaying && 'text-primary',
        ),
      })
    : titleCell;

  return (
    <tr
      ref={sortableRef}
      style={sortableStyle}
      tabIndex={0}
      aria-selected={isSelected}
      className={cn(
        'group h-12 cursor-pointer select-none transition outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
        isSelected ? 'bg-surface-container-high' : 'hover:bg-surface-container-high',
        isDragging && 'z-10 scale-[1.02] shadow-popover',
        draggable && 'cursor-grab active:cursor-grabbing',
        className,
      )}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onKeyDown={handleKeyDown}
      onContextMenu={onContextMenu}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      {sortable && (
        <td className="w-8 whitespace-nowrap py-2 pr-2 [@media(pointer:coarse)]:w-12">
          <button
            type="button"
            {...dragHandleProps}
            aria-label="Drag to reorder"
            className="flex h-6 w-6 cursor-grab items-center justify-center text-on-surface-variant opacity-0 transition hover:text-on-surface group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing touch-48"
          >
            <Icon name="drag-vertical" size={18} />
          </button>
        </td>
      )}
      <td className="relative w-12 whitespace-nowrap py-2 px-2 text-center">
        {/* Playing rows signal with a left accent bar (sidebar idiom), never a
            full-row accent fill. */}
        {isPlaying && (
          <span className="absolute left-0 top-1/2 h-5 w-[2.5px] -translate-y-1/2 rounded-full bg-primary" />
        )}
        <span className="group/play relative inline-flex h-6 w-6 items-center justify-center text-on-surface-variant">
          <span className="transition group-hover/play:opacity-0">
            {isPlaying ? (
              <PlayingIndicator size={14} />
            ) : indexLabel !== undefined && indexLabel !== null ? (
              typeof indexLabel === 'number' && indexPad ? (
                String(indexLabel).padStart(indexPad, '0')
              ) : (
                indexLabel
              )
            ) : indexPad ? (
              (index + 1).toString().padStart(indexPad, '0')
            ) : (
              index + 1
            )}
          </span>
          {onPlay && (
            // Desktop hover/focus only: on touch a 48px Play overlay would sit
            // permanently on top of the track number, so the number stays clean.
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition group-focus-within/play:opacity-100 group-hover/play:opacity-100">
              <span className="pointer-events-auto">
                <PlayButton
                  variant="inline"
                  onPlay={onPlay}
                  onShufflePlay={onShufflePlay}
                  label={playLabel}
                />
              </span>
            </span>
          )}
        </span>
      </td>
      {highlightedTitle}
      {restCells}
      {favorite && (
        <td
          className={cn(
            'hidden py-2 pr-4 transition-opacity lg:table-cell',
            // Hover-reveal keeps rows quiet on desktop; .hover-reveal forces
            // full opacity on touch (no hover). A set favorite stays visible.
            !favorite.starred && 'opacity-0 hover-reveal group-hover:opacity-100 group-focus-within:opacity-100',
          )}
        >
          <FavoriteButton starred={favorite.starred} onClick={favorite.onClick} />
        </td>
      )}
      {rating && (
        <td
          className={cn(
            'hidden py-2 pr-4 transition-opacity lg:table-cell',
            !rating.value && 'opacity-0 hover-reveal group-hover:opacity-100 group-focus-within:opacity-100',
          )}
        >
          <StarRating rating={rating.value} onRate={rating.onRate} />
        </td>
      )}
      {rowActions && (
        <td className="w-12 py-2 pr-2 text-right">{rowActions}</td>
      )}
    </tr>
  );
}
