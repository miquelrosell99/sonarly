import { cloneElement, isValidElement, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement, type ReactNode } from 'react';
import type { Placement } from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { Menu, MenuOverlayCloseContext, type MenuActionSection } from './Menu.js';
import { Popover } from './Popover.js';

export interface ContextMenuProps {
  sections: MenuActionSection[];
  children: ReactNode;
  openOnLongPress?: boolean;
  placement?: Placement;
  className?: string;
  'aria-label'?: string;
}

export interface ContextMenuOverlayProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  x: number;
  y: number;
  anchorRef: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
  placement?: Placement;
  restoreFocus?: () => HTMLElement | null;
  'aria-label'?: string;
}

export function ContextMenuOverlay({
  isOpen,
  onOpenChange,
  x,
  y,
  anchorRef,
  children,
  placement = 'bottom start',
  restoreFocus,
  'aria-label': ariaLabel = 'Context menu',
}: ContextMenuOverlayProps) {
  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      triggerRef={anchorRef}
      getTargetRect={() => new DOMRect(x, y, 0, 0)}
      placement={placement}
      trigger="MenuTrigger"
      restoreFocus={restoreFocus}
      shouldFlip
      aria-label={ariaLabel}
      className="min-w-44 max-w-xs rounded-popover bg-popover text-on-surface shadow-popover outline-none"
    >
      <MenuOverlayCloseContext.Provider value={() => onOpenChange(false)}>
        {children}
      </MenuOverlayCloseContext.Provider>
    </Popover>
  );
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
  const restoreTargetRef = useRef<HTMLElement | null>(null);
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

  const captureRestoreTarget = (target: EventTarget | null) => {
    const el = target as Element | null;
    const row = el?.closest?.('tbody tr') as HTMLElement | null;
    const interactive = el?.closest?.('button, a, input, [tabindex]') as HTMLElement | null;
    restoreTargetRef.current = row ?? interactive ?? (anchorRef.current?.querySelector('button, a, input') as HTMLElement | null) ?? null;
  };

  const openMenu = (pos: { x: number; y: number }) => {
    setPoint(pos);
    setOpen(true);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    captureRestoreTarget(e.target);
    cancelLongPress();
    openMenu({ x: e.clientX, y: e.clientY });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      e.preventDefault();
      e.stopPropagation();
      captureRestoreTarget(e.target);
      const target = (e.target as Element).closest('tr') ?? e.currentTarget.firstElementChild ?? e.currentTarget;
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

  const visibleSections = sections.filter((s) => s.items.length > 0);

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
      {isValidElement(children) && !(children.props as Record<string, unknown>)['data-table-context-anchor']
        ? cloneElement(children as ReactElement<Record<string, unknown>>, {
            'aria-haspopup': 'menu',
            'aria-expanded': open,
          })
        : children}
      <ContextMenuOverlay
        isOpen={open && visibleSections.length > 0}
        onOpenChange={(next) => {
          if (!next) setOpen(false);
        }}
        x={point?.x ?? 0}
        y={point?.y ?? 0}
        anchorRef={anchorRef}
        placement={placement}
        restoreFocus={() => restoreTargetRef.current}
        aria-label={ariaLabel}
      >
        <Menu autoFocus aria-label={ariaLabel} sections={visibleSections} />
      </ContextMenuOverlay>
    </div>
  );
}
