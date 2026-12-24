import type { ReactNode } from 'react';
import { Link as AriaLink, type LinkProps as AriaLinkProps } from 'react-aria-components';
import { cn } from '@/utils/cn';
import './Link.css';

export type LinkProps = Omit<AriaLinkProps, 'className' | 'children'> & {
  children: ReactNode;
  className?: string;
  variant?: 'inline' | 'quiet';
}

export function Link({ children, className, variant = 'inline', ...props }: LinkProps) {
  return <AriaLink className={cn('kit-link', `kit-link--${variant}`, className)} {...props}>{children}</AriaLink>;
}
