import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.js';

type ExplicitTitleProps = {
  title?: string;
  children?: ReactNode;
  explicit?: boolean;
  blur?: boolean;
  className?: string;
};

export function ExplicitTitle({ title, children, explicit, blur, className }: ExplicitTitleProps) {
  return (
    <span
      title={title ?? (typeof children === 'string' ? children : undefined)}
      className={cn('inline', blur && explicit && 'blur-sm', className)}
    >
      {children ?? title}
      {explicit && (
        <span
          role="img"
          aria-label="Explicit"
          className="ml-1.5 inline-flex h-[1.25em] min-w-[1.25em] items-center justify-center rounded-item bg-primary/10 px-[0.35em] align-middle text-badge font-semibold leading-none text-primary"
        >
          E
        </span>
      )}
    </span>
  );
}
