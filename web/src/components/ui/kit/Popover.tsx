import { createContext, useContext, useMemo, type CSSProperties, type ReactNode, type RefObject } from 'react';
import {
  Popover as RACPopover,
  type PopoverProps as RACPopoverProps,
  DialogTrigger as RACDialogTrigger,
  OverlayTriggerStateContext,
  type Placement,
} from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { OverlayLayer } from './OverlayProvider.js';

export { RACDialogTrigger as PopoverTrigger };

export const KitPopoverCloseContext = createContext<(() => void) | null>(null);

export interface PopoverProps {
  children: ReactNode;
  isOpen?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  triggerRef?: RefObject<Element | null>;
  placement?: Placement;
  trigger?: string;
  offset?: number;
  crossOffset?: number;
  isNonModal?: boolean;
  shouldFlip?: boolean;
  shouldCloseOnInteractOutside?: (element: Element) => boolean;
  isKeyboardDismissDisabled?: boolean;
  getTargetRect?: (target: Element) => DOMRectReadOnly | null | undefined;
  className?: string;
  style?: CSSProperties;
  restoreFocus?: RACPopoverProps['restoreFocus'];
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

export function Popover(props: PopoverProps) {
  const contextState = useContext(OverlayTriggerStateContext);
  const active = props.isOpen ?? contextState?.isOpen ?? props.defaultOpen ?? true;

  return (
    <OverlayLayer active={active}>
      <PopoverInner {...props} />
    </OverlayLayer>
  );
}

function PopoverInner({
  children,
  isOpen,
  defaultOpen,
  onOpenChange,
  triggerRef,
  placement,
  trigger,
  offset,
  crossOffset,
  isNonModal,
  shouldFlip,
  shouldCloseOnInteractOutside,
  isKeyboardDismissDisabled,
  getTargetRect,
  className,
  style,
  restoreFocus,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: PopoverProps) {
  const overlayTriggerState = useContext(OverlayTriggerStateContext);
  const closeAction = useMemo(
    () => (onOpenChange ? () => onOpenChange(false) : () => overlayTriggerState?.close()),
    [onOpenChange, overlayTriggerState],
  );
  return (
    <RACPopover
      isOpen={isOpen}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      triggerRef={triggerRef}
      placement={placement}
      trigger={trigger}
      offset={offset}
      crossOffset={crossOffset}
      isNonModal={isNonModal}
      shouldFlip={shouldFlip}
      isKeyboardDismissDisabled={isKeyboardDismissDisabled}
      getTargetRect={getTargetRect}
      shouldCloseOnInteractOutside={(element) => {
        if (triggerRef?.current && (triggerRef.current === element || triggerRef.current.contains(element))) {
          return false;
        }
        if (shouldCloseOnInteractOutside) return shouldCloseOnInteractOutside(element);
        return true;
      }}
      className={cn(
        'pointer-events-auto outline-none',
        !isNonModal && 'rounded-popover bg-popover text-popover-foreground shadow-popover',
        className,
      )}
      style={style}
      restoreFocus={restoreFocus}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
    >
      <KitPopoverCloseContext.Provider value={closeAction}>
        {children}
      </KitPopoverCloseContext.Provider>
    </RACPopover>
  );
}
