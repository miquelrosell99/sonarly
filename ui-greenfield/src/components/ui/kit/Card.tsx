import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';
import './Card.css';

export type CardProps = {
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'default' | 'comfortable';
  as?: 'div' | 'section';
  'aria-label'?: string;
}

export function Card({ children, className, padding = 'default', as: Tag = 'div', ...props }: CardProps) {
  return (
    <Tag className={cn('kit-card', padding !== 'default' && `kit-card--pad-${padding}`, className)} {...props}>
      {children}
    </Tag>
  );
}
