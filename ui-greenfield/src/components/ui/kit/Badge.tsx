import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';
import './Badge.css';

export type BadgeProps = {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'error';
  className?: string;
}

export function Badge({ children, tone = 'neutral', className }: BadgeProps) {
  return <span className={cn('kit-badge', `kit-badge--${tone}`, className)}>{children}</span>;
}
