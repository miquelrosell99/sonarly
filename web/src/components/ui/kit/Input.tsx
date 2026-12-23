import type { RefAttributes } from 'react';
import { Input as RACInput, type InputProps as RACInputProps } from 'react-aria-components';
import { cn } from '../../../lib/cn.js';

const variantClasses = {
  underline:
    'rounded-none border-0 border-b border-outline bg-transparent px-0 focus:border-b-2 focus:border-primary focus-visible:ring-0',
  boxed:
    'rounded-input border border-input bg-surface px-3 focus:border-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
} as const;

export type InputVariant = keyof typeof variantClasses;

export interface InputProps extends Omit<RACInputProps, 'className'>, RefAttributes<HTMLInputElement> {
  className?: string;
  variant?: InputVariant;
}

export function Input({ className, variant = 'underline', ...props }: InputProps) {
  return (
    <RACInput
      className={cn(
        'flex h-10 w-full text-sm text-foreground transition file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-on-surface-variant focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
