import {
  TextField as RACTextField,
  Label as RACLabel,
  FieldError as RACFieldError,
  Text as RACText,
  type FieldErrorProps as RACFieldErrorProps,
} from 'react-aria-components';
import type { ReactNode } from 'react';
import { cn } from '../../../lib/cn.js';

export interface FieldProps {
  label?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
  description?: ReactNode;
  error?: ReactNode;
}

export function Field({ label, children, className, description, error }: FieldProps) {
  return (
    <RACTextField className={cn('flex flex-col', className)}>
      {label != null && (
        <RACLabel className="mb-1.5 block text-sm font-medium text-on-surface-variant">{label}</RACLabel>
      )}
      {children}
      {description != null && <FieldDescription>{description}</FieldDescription>}
      {error != null && <FieldError>{error}</FieldError>}
    </RACTextField>
  );
}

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
