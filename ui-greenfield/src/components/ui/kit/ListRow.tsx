import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';
import './ListRow.css';

export type ListRowProps = {
  leading?: ReactNode;
  title: ReactNode;
  metadata?: ReactNode;
  trailing?: ReactNode;
  active?: boolean;
  className?: string;
}

export function ListRow({ leading, title, metadata, trailing, active = false, className }: ListRowProps) {
  return (
    <div className={cn('kit-list-row', active && 'kit-list-row--active', className)}>
      {leading ? <div className="kit-list-row__leading">{leading}</div> : null}
      <div className="kit-list-row__body">
        <div className="kit-list-row__title" dir="auto">{title}</div>
        {metadata ? <div className="kit-list-row__meta" dir="auto">{metadata}</div> : null}
      </div>
      {trailing ? <div className="kit-list-row__trailing">{trailing}</div> : null}
    </div>
  );
}
