import { cn } from '../../../lib/cn.js';
import { Button } from './Button.js';
import { Icon, type IconName } from './Icon.js';

interface EmptyStateProps {
  icon?: IconName;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({
  icon = 'information-outline',
  title,
  description,
  actionLabel,
  onAction,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn('flex flex-col items-center justify-center gap-2 py-8 text-center text-sm', className)}
    >
      <Icon name={icon} size={44} className="text-on-surface-variant" />
      <h2 className="font-semibold text-on-surface">{title}</h2>
      {description && <p className="max-w-sm text-on-surface-variant">{description}</p>}
      {actionLabel && (
        <Button className="mt-2" onPress={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
