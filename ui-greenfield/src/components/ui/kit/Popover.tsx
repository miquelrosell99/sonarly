import { Popover as AriaPopover, type PopoverProps as AriaPopoverProps } from 'react-aria-components';
import { cn } from '@/utils/cn';
import './Popover.css';

export type PopoverProps = Omit<AriaPopoverProps, 'className'> & { className?: string };

export function Popover({ className, children, ...props }: PopoverProps) {
  return (
    <AriaPopover className={cn('kit-popover', className)} {...props}>
      {children}
    </AriaPopover>
  );
}
