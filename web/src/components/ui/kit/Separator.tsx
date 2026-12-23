import { Separator as RACSeparator, type SeparatorProps as RACSeparatorProps } from 'react-aria-components';
import { cn } from '../../../lib/cn.js';

export interface SeparatorProps extends Omit<RACSeparatorProps, 'className'> {
  className?: string;
}

export function Separator({ className, orientation = 'horizontal', ...props }: SeparatorProps) {
  return (
    <RACSeparator
      orientation={orientation}
      className={cn(
        'shrink-0 bg-outline',
        orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px',
        className,
      )}
      {...props}
    />
  );
}
