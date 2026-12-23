import { useEffect, useRef, type ReactNode } from 'react';
import { Popover as RACPopover, Dialog as RACDialog, Heading } from 'react-aria-components';
import { Dialog } from './Dialog.js';
import { Button } from './Button.js';
import { OverlayLayer } from './OverlayProvider.js';

export interface ConfirmationModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  isPending?: boolean;
  independent?: boolean;
  onConfirm: () => void;
}

export function ConfirmationModal({
  isOpen,
  onOpenChange,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  isPending = false,
  independent = false,
  onConfirm,
}: ConfirmationModalProps) {
  const virtualAnchorRef = useRef<HTMLSpanElement | null>(null);
  const restoreTargetRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (isOpen) {
      if (!restoreTargetRef.current) restoreTargetRef.current = document.activeElement as HTMLElement | null;
    } else {
      restoreTargetRef.current = null;
    }
  }, [isOpen]);
  const centerRect = () =>
    new DOMRect(typeof window !== 'undefined' ? window.innerWidth / 2 : 0, typeof window !== 'undefined' ? window.innerHeight / 2 : 0, 0, 0);

  const actions = (
    <div className="flex justify-end gap-3">
      <Button
        variant="ghost"
        onPress={() => onOpenChange(false)}
        isDisabled={isPending}
        autoFocus
      >
        {cancelLabel}
      </Button>
      <Button
        variant={danger ? 'danger' : 'primary'}
        onPress={onConfirm}
        isDisabled={isPending}
        isPending={isPending}
      >
        {confirmLabel}
      </Button>
    </div>
  );

  if (independent) {
    return (
      <OverlayLayer active={isOpen} ariaTopLayer>
        <span ref={virtualAnchorRef} aria-hidden="true" className="pointer-events-none fixed left-1/2 top-1/2 h-0 w-0" />
        <RACPopover
          isOpen={isOpen}
          onOpenChange={onOpenChange}
          isNonModal
          triggerRef={virtualAnchorRef}
          getTargetRect={centerRect}
          placement="bottom"
          offset={0}
          shouldFlip={false}
          restoreFocus={() => restoreTargetRef.current}
          aria-label={title}
          className="pointer-events-auto w-[calc(100vw-2rem)] max-w-md outline-none"
          style={{ position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}
        >
          <RACDialog
            role="alertdialog"
            className="flex flex-col overflow-hidden rounded-dialog bg-surface text-on-surface shadow-modal outline-none"
          >
            <div className="border-b border-outline px-6 py-4">
              <Heading slot="title" className="text-lg font-semibold text-on-surface">
                {title}
              </Heading>
            </div>
            <div className="px-6 py-5">
              <p className="text-sm text-on-surface-variant">{message}</p>
            </div>
            <div className="border-t border-outline px-6 py-4">{actions}</div>
          </RACDialog>
        </RACPopover>
      </OverlayLayer>
    );
  }

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={title}
      role="alertdialog"
      className="max-w-md"
      closeDisabled={isPending}
      footer={actions}
    >
      <p className="text-sm text-on-surface-variant">{message}</p>
    </Dialog>
  );
}
