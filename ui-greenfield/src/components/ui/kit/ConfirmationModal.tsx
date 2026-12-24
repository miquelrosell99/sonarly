import { useId } from 'react';
import { Dialog, Heading, Modal as AriaModal, ModalOverlay } from 'react-aria-components';
import { Button } from './Button';
import './Modal.css';

export type ConfirmationModalProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  isDestructive?: boolean;
  isLoading?: boolean;
};

export function ConfirmationModal({
  isOpen, onOpenChange, title, description, confirmLabel, cancelLabel = 'Cancel', onConfirm, isDestructive = false, isLoading = false,
}: ConfirmationModalProps) {
  const descId = useId();
  return (
    <ModalOverlay className="kit-modal-overlay" isOpen={isOpen} onOpenChange={onOpenChange} isDismissable={!isLoading}>
      <AriaModal className="kit-modal kit-modal--confirm">
        <Dialog role="alertdialog" aria-describedby={descId} className="kit-dialog">
          <div className="kit-modal__header">
            <Heading slot="title" className="kit-modal__title">{title}</Heading>
          </div>
          <div className="kit-modal__body">
            <p id={descId} className="kit-confirm__description">{description}</p>
          </div>
          <footer className="kit-modal__footer">
            <Button variant="outline" isDisabled={isLoading} onPress={() => onOpenChange(false)}>
              {cancelLabel}
            </Button>
            <Button
              variant={isDestructive ? 'danger' : 'primary'}
              isLoading={isLoading}
              onPress={() => { onConfirm(); onOpenChange(false); }}
            >
              {confirmLabel}
            </Button>
          </footer>
        </Dialog>
      </AriaModal>
    </ModalOverlay>
  );
}
