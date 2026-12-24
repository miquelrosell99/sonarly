import type { ReactNode } from 'react';
import {
  Dialog, Heading, Modal as AriaModal, ModalOverlay,
} from 'react-aria-components';
import { Button } from './Button';
import { Icon } from './Icon';
import { cn } from '@/utils/cn';
import './Modal.css';

export type ModalProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg';
  isDismissable?: boolean;
  motionStyle?: 'standard' | 'fade';
  className?: string;
}

export function Modal({
  isOpen, onOpenChange, title, children, footer, size = 'md', isDismissable = true, motionStyle = 'standard', className,
}: ModalProps) {
  return (
    <ModalOverlay
      className="kit-modal-overlay"
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={isDismissable}
    >
      <AriaModal className={cn('kit-modal', size === 'lg' && 'kit-modal--lg', motionStyle === 'fade' && 'kit-modal--fade', className)}>
        <Dialog className="kit-dialog">
          <div className="kit-modal__header">
            <Heading slot="title" className="kit-modal__title">{title}</Heading>
            <Button variant="ghost" size="icon" aria-label="Close dialog" onPress={() => onOpenChange(false)}>
              <Icon name="close" size={18} />
            </Button>
          </div>
          <div className="kit-modal__body">{children}</div>
          {footer ? <footer className="kit-modal__footer">{footer}</footer> : null}
        </Dialog>
      </AriaModal>
    </ModalOverlay>
  );
}
