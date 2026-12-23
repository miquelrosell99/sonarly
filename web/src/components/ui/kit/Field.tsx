import {
  FieldError as RACFieldError,
  Text as RACText,
  type FieldErrorProps as RACFieldErrorProps,
} from 'react-aria-components';
import type { ReactNode } from 'react';
import { cn } from '../../../lib/cn.js';

export function FieldDescription({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <RACText slot="description" className={cn('text-xs text-on-surface-variant', className)}>
      {children}
    </RACText>
  );
}

export interface FieldErrorProps extends Omit<RACFieldErrorProps, 'className'> {
  className?: string;
  children?: ReactNode;
}

export function FieldError({ className, ...props }: FieldErrorProps) {
  return <RACFieldError className={cn('text-xs text-error', className)} {...props} />;
}
