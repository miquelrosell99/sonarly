import type { ReactNode } from 'react';
import { Link as RACLink, type LinkProps as RACLinkProps } from 'react-aria-components';
import type { VariantProps } from 'class-variance-authority';
import { cn } from '../../../lib/cn.js';
import { buttonVariants } from './buttonVariants.js';

export interface LinkButtonProps
  extends Omit<RACLinkProps, 'className' | 'children'>,
    VariantProps<typeof buttonVariants> {
  className?: string;
  children?: ReactNode;
}

export function LinkButton({ className, variant, size, children, ...props }: LinkButtonProps) {
  return (
    <RACLink className={cn(buttonVariants({ variant, size }), className)} {...props}>
      {children}
    </RACLink>
  );
}
