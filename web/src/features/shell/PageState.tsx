import { cn } from '../../lib/cn.js';
import { DelayedSkeleton, PageSkeleton } from './Skeletons.js';
import { Button } from '../../components/ui/kit/Button.js';
import { EmptyState } from '../../components/ui/kit/EmptyState.js';
import { Icon, type IconName } from '../../components/ui/kit/Icon.js';

interface PageStateProps {
  loading?: boolean;
  error?: string | Error | null;
  isEmpty?: boolean;
  emptyMessage?: string;
  /** Extra explanation line under the empty message (e.g. an upload pointer). */
  emptyDescription?: string;
  /** Primary action for the empty state, when one exists (e.g. "Clear filters"). */
  emptyAction?: { label: string; onClick: () => void };
  loadingSkeleton?: React.ReactNode;
  emptyIcon?: IconName;
  onRetry?: () => void;
  className?: string;
  children: React.ReactNode;
}

export function PageState({
  loading,
  error,
  isEmpty,
  emptyMessage = 'No items found.',
  emptyDescription,
  emptyAction,
  loadingSkeleton,
  emptyIcon = 'information-outline',
  onRetry,
  className,
  children,
}: PageStateProps) {
  if (loading) {
    return (
      <DelayedSkeleton className={className}>
        {loadingSkeleton ?? <PageSkeleton />}
      </DelayedSkeleton>
    );
  }

  const errorText = error instanceof Error ? error.message : error;
  if (errorText) {
    return (
      <div
        role="alert"
        className={cn('flex flex-col items-center justify-center gap-3 py-8 text-sm text-error', className)}
      >
        <Icon name="alert-circle-outline" size={24} />
        <p>{errorText}</p>
        {onRetry && (
          <Button variant="ghost" onPress={onRetry}>
            Try again
          </Button>
        )}
      </div>
    );
  }

  if (isEmpty) {
    // One empty-state implementation: the shared EmptyState owns the icon,
    // heading, and primary CTA treatment.
    return (
      <EmptyState
        icon={emptyIcon}
        title={emptyMessage}
        description={emptyDescription}
        actionLabel={emptyAction?.label}
        onAction={emptyAction?.onClick}
        className={className}
      />
    );
  }

  return <>{children}</>;
}
