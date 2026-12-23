import type { ReactNode } from 'react';
import {
  Tooltip as RACTooltip,
  TooltipTrigger as RACTooltipTrigger,
  type TooltipProps as RACTooltipProps,
} from 'react-aria-components';
import { cn } from '../../../lib/cn.js';

export { RACTooltipTrigger as TooltipTrigger };

export interface TooltipProps extends Omit<RACTooltipProps, 'className'> {
  className?: string;
  children?: ReactNode;
}

export function Tooltip({ className, children, ...props }: TooltipProps) {
  return (
    <RACTooltip
      className={cn(
        'rounded-item bg-popover px-2 py-1 text-xs text-popover-foreground shadow-popover',
        className,
      )}
      {...props}
    >
      {children}
    </RACTooltip>
  );
}
