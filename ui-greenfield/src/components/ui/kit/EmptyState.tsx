import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import './EmptyState.css';

export type EmptyStateProps = {
  icon?: IconName;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}

export function EmptyState({
  icon = 'music', title, description, actionLabel, onAction, secondaryActionLabel, onSecondaryAction,
}: EmptyStateProps) {
  return (
    <div className="kit-empty">
      <span className="kit-empty__icon" aria-hidden="true"><Icon name={icon} size={28} /></span>
      <h2 className="kit-empty__title">{title}</h2>
      <p className="kit-empty__description">{description}</p>
      {actionLabel || secondaryActionLabel ? (
        <div className="kit-empty__actions">
          {actionLabel && onAction ? <Button variant="primary" onPress={onAction}>{actionLabel}</Button> : null}
          {secondaryActionLabel && onSecondaryAction ? <Button variant="outline" onPress={onSecondaryAction}>{secondaryActionLabel}</Button> : null}
        </div>
      ) : null}
    </div>
  );
}
