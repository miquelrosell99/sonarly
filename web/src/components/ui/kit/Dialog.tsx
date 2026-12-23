import type { ReactNode } from 'react';
import { ModalOverlay, Modal, Dialog as RACDialog, Heading } from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { Button } from './Button.js';
import { Icon } from './Icon.js';
import { OverlayLayer, useOverlayOutsideGuard } from './OverlayProvider.js';

export interface DialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  footerClassName?: string;
  headerActions?: ReactNode;
  className?: string;
  closeDisabled?: boolean;
  role?: 'dialog' | 'alertdialog';
  variant?: 'panel' | 'bare';
  isDismissable?: boolean;
  backdropClassName?: string;
  'aria-label'?: string;
}

export function Dialog(props: DialogProps) {
  return (
    <OverlayLayer active={props.isOpen}>
      <DialogModal {...props} />
    </OverlayLayer>
  );
}

function DialogModal({
  isOpen,
  onOpenChange,
  title,
  children,
  footer,
  footerClassName,
  headerActions,
  className,
  closeDisabled = false,
  role = 'dialog',
  variant = 'panel',
  isDismissable,
  backdropClassName,
  'aria-label': ariaLabel,
}: DialogProps) {
  const outsideGuard = useOverlayOutsideGuard();
  const bare = variant === 'bare';

  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={isDismissable ?? (bare ? false : !closeDisabled)}
      shouldCloseOnInteractOutside={outsideGuard}
      className={cn(
        'pointer-events-auto fixed inset-0 outline-none',
        bare ? 'flex items-stretch justify-start' : 'kit-dialog-backdrop flex items-center justify-center overflow-y-auto bg-black/60 p-4',
        backdropClassName,
      )}
    >
      <Modal
        className={cn(
          bare
            ? 'h-dvh w-screen outline-none'
            : 'flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-dialog bg-surface text-on-surface shadow-modal outline-none',
          className,
        )}
      >
        <RACDialog
          role={role}
          aria-label={ariaLabel}
          className={bare ? 'h-full w-full outline-none' : 'flex min-h-0 flex-1 flex-col outline-none'}
        >
          {bare ? (
            children
          ) : (
            <>
              <div className="flex shrink-0 items-center justify-between border-b border-outline px-6 py-4">
                <Heading slot="title" className="text-lg font-semibold text-on-surface">
                  {title}
                </Heading>
                <div className="flex items-center gap-2">
                  {headerActions}
                  <Button
                    variant="ghost"
                    size="icon"
                    isDisabled={closeDisabled}
                    onPress={() => onOpenChange(false)}
                    aria-label="Close"
                    className="h-10 w-10 rounded-full"
                  >
                    <Icon name="close" size={20} />
                  </Button>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
              {footer && <div className={cn('shrink-0 border-t border-outline px-6 py-4', footerClassName)}>{footer}</div>}
            </>
          )}
        </RACDialog>
      </Modal>
    </ModalOverlay>
  );
}
