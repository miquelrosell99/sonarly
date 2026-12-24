import { useDelayedLoading } from '@/hooks/useDelayedLoading';
import './Skeleton.css';

export type DelayedSkeletonProps = {
  loading: boolean;
  variant?: 'cards' | 'rows' | 'detail';
  count?: number;
  delayMs?: number;
  label?: string;
}

export function DelayedSkeleton({ loading, variant = 'cards', count = 6, delayMs = 300, label = 'Loading…' }: DelayedSkeletonProps) {
  const visible = useDelayedLoading(loading, delayMs);
  if (!visible) return null;

  return (
    <div className="kit-skeleton-region">
      <div role="status" className="kit-sr-only">{label}</div>
      <div className="kit-skeleton" aria-hidden="true" data-skeleton-variant={variant}>
        {variant === 'cards' ? (
          <div className="kit-skeleton__grid">
            {Array.from({ length: count }, (_, i) => (
              <div className="kit-skeleton__card" key={i}>
                <div className="kit-skeleton__block kit-skeleton__cover" />
                <div className="kit-skeleton__block kit-skeleton__line" />
                <div className="kit-skeleton__block kit-skeleton__line kit-skeleton__line--short" />
              </div>
            ))}
          </div>
        ) : variant === 'detail' ? (
          <div className="kit-skeleton__detail">
            <div className="kit-skeleton__hero">
              <div className="kit-skeleton__block kit-skeleton__cover" />
              <div className="kit-skeleton__hero-lines">
                <div className="kit-skeleton__block kit-skeleton__line" />
                <div className="kit-skeleton__block kit-skeleton__line kit-skeleton__line--short" />
                <div className="kit-skeleton__block kit-skeleton__line kit-skeleton__line--button" />
              </div>
            </div>
            {Array.from({ length: count }, (_, i) => (
              <div className="kit-skeleton__row" key={i}>
                <div className="kit-skeleton__block kit-skeleton__thumb" />
                <div className="kit-skeleton__line" />
              </div>
            ))}
          </div>
        ) : (
          <div className="kit-skeleton__rows">
            {Array.from({ length: count }, (_, i) => (
              <div className="kit-skeleton__row" key={i}>
                <div className="kit-skeleton__block kit-skeleton__thumb" />
                <div className="kit-skeleton__row-text">
                  <div className="kit-skeleton__block kit-skeleton__line" />
                  <div className="kit-skeleton__block kit-skeleton__line kit-skeleton__line--short" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
