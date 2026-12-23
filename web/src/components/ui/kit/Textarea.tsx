import type { RefAttributes } from 'react';
import { TextArea as RACTextArea, type TextAreaProps as RACTextAreaProps } from 'react-aria-components';
import { cn } from '../../../lib/cn.js';

const variantClasses = {
  underline:
    'rounded-none border-0 border-b border-outline bg-transparent px-0 focus:border-b-2 focus:border-primary focus-visible:ring-0',
  boxed:
    'rounded-input border border-input bg-surface px-3 focus:border-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
} as const;

export type TextareaVariant = keyof typeof variantClasses;

export interface TextareaProps extends Omit<RACTextAreaProps, 'className'>, RefAttributes<HTMLTextAreaElement> {
  className?: string;
  variant?: TextareaVariant;
}

export function Textarea({ className, variant = 'underline', ...props }: TextareaProps) {
  return (
    <RACTextArea
      className={cn(
        'flex min-h-[60px] w-full py-2 text-sm text-foreground placeholder:text-on-surface-variant focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
