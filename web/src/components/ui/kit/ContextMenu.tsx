import { cloneElement, isValidElement, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement, type ReactNode } from 'react';
import type { Placement } from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { Menu, type MenuActionSection } from './Menu.js';
import { Popover } from './Popover.js';

export interface ContextMenuProps {
  sections: MenuActionSection[];
  children: ReactNode;
  openOnLongPress?: boolean;
  placement?: Placement;
  className?: string;
  'aria-label'?: string;
}

export function ContextMenu({
  sections,
  children,
  openOnLongPress = false,
  placement = 'bottom start',
  className,
  'aria-label': ariaLabel = 'Context menu',
}: ContextMenuProps) {
  const [open, setOpen] = useState(false);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const longPressStart = useRef<{ x: number; y: number } | null>(null);
  const longPressFired = useRef(false);

  const cancelLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    longPressStart.current = null;
  };

  useEffect(() => () => cancelLongPress(), []);

  const openMenu = (pos: { x: number; y: number }) => {
    setPoint(pos);
    setOpen(true);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    cancelLongPress();
    openMenu({ x: e.clientX, y: e.clientY });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault();
      e.stopPropagation();
      const target = e.currentTarget.firstElementChild ?? e.currentTarget;
      const rect = target.getBoundingClientRect();
      openMenu({ x: rect.left + 16, y: rect.top + rect.height / 2 });
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!openOnLongPress || e.pointerType === 'mouse') return;
    cancelLongPress();
    longPressFired.current = false;
    longPressStart.current = { x: e.clientX, y: e.clientY };
    longPressTimer.current = window.setTimeout(() => {
      longPressFired.current = true;
      longPressTimer.current = null;
      openMenu({ x: e.clientX, y: e.clientY });
    }, 500);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!longPressStart.current) return;
    if (Math.hypot(e.clientX - longPressStart.current.x, e.clientY - longPressStart.current.y) > 8) {
      cancelLongPress();
    }
  };

  const wrappedSections = sections
    .map((s) => ({
      ...s,
      items: s.items.map((item) => ({
        ...item,
        onAction: () => {
          setOpen(false);
          return item.onAction();
        },
      })),
    }))
    .filter((s) => s.items.length > 0);

  return (
    <div
      ref={anchorRef}
      className={cn('contents', className)}
      onContextMenu={handleContextMenu}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onClickCapture={(e) => {
        if (longPressFired.current) {
          e.stopPropagation();
          e.preventDefault();
          longPressFired.current = false;
        }
      }}
    >
      {isValidElement(children)
        ? cloneElement(children as ReactElement<Record<string, unknown>>, {
            'aria-haspopup': 'menu',
            'aria-expanded': open,
          })
        : children}
      <Popover
        isOpen={open && wrappedSections.length > 0}
        onOpenChange={(next) => {
          if (!next) setOpen(false);
        }}
        triggerRef={anchorRef}
        restoreFocus={() => (anchorRef.current?.firstElementChild as HTMLElement | null) ?? anchorRef.current}
        getTargetRect={() => (point ? new DOMRect(point.x, point.y, 0, 0) : null)}
        placement={placement}
        trigger="MenuTrigger"
        shouldFlip
        aria-label={ariaLabel}
        className="min-w-44 max-w-xs rounded-popover bg-popover text-on-surface shadow-popover outline-none"
      >
        <Menu autoFocus aria-label={ariaLabel} sections={wrappedSections} />
      </Popover>
    </div>
  );
}
