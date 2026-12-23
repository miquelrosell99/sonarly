import type { ReactNode } from 'react';
import { Skeleton } from '../../components/ui/kit/Skeleton.js';
import { useDelayedVisible } from '../../hooks/useDelayedVisible.js';
import { cn } from '../../lib/cn.js';

/**
 * 0–300ms: keeps skeleton geometry in layout with `visibility: hidden` (no
 * visible flash, no layout jump, hidden from assistive tech). After 300ms the
 * same nodes become visible and the inner role="status" announces.
 */
export function DelayedSkeleton({ children, className }: { children: ReactNode; className?: string }) {
  const show = useDelayedVisible(true, 300);
  return (
    <div className={cn(!show && 'invisible', className)} aria-hidden={!show ? true : undefined} aria-busy={!show ? true : undefined}>
      {children}
    </div>
  );
}

// Suspense fallbacks for lazy routes. Each mirrors the shape of the real
// page it stands in for (same spacing rhythm as LibraryView / EntityDetail)
// so the transition from skeleton to content does not jump.

function SkeletonHeader() {
  return (
    <div className="mb-4 flex items-center justify-between">
      <Skeleton className="h-6 w-32" />
      <div className="flex items-center gap-2">
        <Skeleton className="h-9 w-9 rounded-item" />
        <Skeleton className="h-9 w-[76px] rounded-item" />
      </div>
    </div>
  );
}

export function ListPageSkeleton({ rows = 12, header = true }: { rows?: number; header?: boolean }) {
  return (
    <div>
      {header && <SkeletonHeader />}
      <div role="status" aria-label="Loading">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex h-12 items-center gap-4 border-b border-outline px-2">
            <Skeleton className="h-4 w-6 shrink-0" />
            <Skeleton className="h-4 w-1/3 min-w-32" />
            <Skeleton className="h-4 w-1/4 min-w-24" />
            <Skeleton className="h-4 w-1/4 min-w-24" />
            <Skeleton className="h-4 ml-auto w-12" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function GridPageSkeleton({ cards = 10 }: { cards?: number }) {
  return (
    <div>
      <SkeletonHeader />
      <div
        role="status"
        aria-label="Loading"
        className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
      >
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 p-1">
            <Skeleton className="aspect-square w-full rounded-card" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EntityDetailSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <div className="mb-6 flex items-end gap-6">
        <Skeleton className="h-40 w-40 shrink-0 rounded-card md:h-48 md:w-48" />
        <div className="flex min-w-0 flex-1 flex-col gap-3 pb-1">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-8 w-2/3 max-w-md" />
          <Skeleton className="h-4 w-1/3 max-w-56" />
          <div className="mt-3 flex gap-2">
            <Skeleton className="h-10 w-24 rounded-full" />
            <Skeleton className="h-10 w-10 rounded-full" />
            <Skeleton className="h-10 w-10 rounded-full" />
          </div>
        </div>
      </div>
      <div>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex h-12 items-center gap-4 border-b border-outline px-2">
            <Skeleton className="h-4 w-6 shrink-0" />
            <Skeleton className="h-4 w-1/3 min-w-32" />
            <Skeleton className="h-4 w-1/4 min-w-24" />
            <Skeleton className="h-4 ml-auto w-12" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function PageSkeleton({ sections = 3 }: { sections?: number }) {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="mb-6 h-6 w-40" />
      {Array.from({ length: sections }, (_, i) => (
        <div key={i} className="mb-8 flex flex-col gap-3">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-4 w-full max-w-xl" />
          <Skeleton className="h-4 w-2/3 max-w-lg" />
        </div>
      ))}
    </div>
  );
}

// Now-playing queue tab (audit F19): mirrors QueueList's "Up next" header +
// row rhythm so the lazy panel swap doesn't jump.
export function QueuePanelSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading">
      <div className="mb-3 flex items-center justify-between">
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-8 w-28" />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-12 items-center gap-3 border-b border-outline px-2">
          <Skeleton className="h-8 w-8 shrink-0 rounded-item" />
          <Skeleton className="h-4 w-1/3 min-w-32" />
          <Skeleton className="h-4 ml-auto w-16" />
        </div>
      ))}
    </div>
  );
}

export function StatisticsSkeleton() {
  return (
    <div role="status" aria-label="Loading statistics" className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-12 w-64 rounded-full" />
      </div>
      <Skeleton className="h-64 rounded-card" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-card" />
        <Skeleton className="h-72 rounded-card" />
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-80 rounded-card" />
        ))}
      </div>
    </div>
  );
}
