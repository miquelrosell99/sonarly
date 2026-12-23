import type { HTMLAttributes } from 'react';
import { cn } from '../../../lib/cn.js';
import './Skeleton.css';

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn('kit-skeleton rounded-item bg-surface-container-high', className)}
      {...props}
    />
  );
}
