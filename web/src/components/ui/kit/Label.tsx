import { Label as RACLabel, type LabelProps as RACLabelProps } from 'react-aria-components';
import { cn } from '../../../lib/cn.js';

export interface LabelProps extends Omit<RACLabelProps, 'className'> {
  className?: string;
}

export function Label({ className, ...props }: LabelProps) {
  return (
    <RACLabel
      className={cn('text-sm font-medium leading-none text-on-surface data-[disabled]:opacity-70', className)}
      {...props}
    />
  );
}
