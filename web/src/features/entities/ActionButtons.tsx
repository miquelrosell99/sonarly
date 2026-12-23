import { useState } from 'react';
import { cn } from '../../lib/cn.js';
import { Icon } from '../../components/ui/Icon.js';

type ActionVariant = 'default' | 'overlay';

interface FavoriteButtonProps {
  starred?: boolean;
  onClick: () => void;
  label?: string;
  className?: string;
  variant?: ActionVariant;
  disabled?: boolean;
}

export function FavoriteButton({ starred, onClick, label, className, variant = 'default', disabled }: FavoriteButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      aria-label={label ?? (starred ? 'Remove favorite' : 'Add favorite')}
      title={label ?? (starred ? 'Remove favorite' : 'Add favorite')}
      className={cn(
        'icon-btn flex h-8 w-8 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40 [@media(pointer:coarse)]:h-12 [@media(pointer:coarse)]:w-12',
        starred
          ? 'text-primary hover:bg-surface-container-high'
          : variant === 'overlay'
            ? 'text-white/80 hover:bg-white/20 hover:text-white'
            : 'text-on-surface-variant hover:bg-on-surface/10 hover:text-primary',
        className,
      )}
    >
      <Icon name={starred ? 'mdi-heart' : 'mdi-heart-outline'} size={18} />
    </button>
  );
}

interface StarRatingProps {
  rating?: number;
  onRate: (rating: number) => void;
  className?: string;
  variant?: ActionVariant;
}

export function StarRating({ rating = 0, onRate, className, variant = 'default' }: StarRatingProps) {
  const [hover, setHover] = useState<number | null>(null);
  const display = hover ?? rating;

  const isOverlay = variant === 'overlay';

  const resolveTarget = (e: React.MouseEvent<HTMLButtonElement>, value: number): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    const isLeftHalf = e.clientX - rect.left < rect.width / 2;
    return isLeftHalf ? value - 0.5 : value;
  };

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>, value: number) => {
    setHover(resolveTarget(e, value));
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>, value: number) => {
    // Keyboard-origin clicks (detail === 0) have no meaningful clientX,
    // so rate the full star instead of resolving a half from geometry.
    const target = e.detail === 0 ? value : resolveTarget(e, value);
    onRate(target === rating ? 0 : target);
  };

  // Make half-star steps reachable from the keyboard while any star is focused
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onRate(Math.min(5, rating + 0.5));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onRate(Math.max(0, rating - 0.5));
    }
  };

  return (
    <span
      className={cn('inline-flex items-center justify-center', isOverlay ? 'gap-0' : 'gap-0.5', className)}
      onMouseLeave={() => setHover(null)}
      onKeyDown={handleKeyDown}
      role="group"
      aria-label="Rating"
    >
      {[1, 2, 3, 4, 5].map((value) => {
        const filled = display >= value;
        const half = !filled && display >= value - 0.5;
        const icon = filled ? 'mdi-star' : half ? 'mdi-star-half-full' : 'mdi-star-outline';
        const label = half ? `Rate ${value - 0.5} stars` : `Rate ${value} stars`;
        return (
          <button
            key={value}
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleClick(e, value);
            }}
            onMouseMove={(e) => handleMove(e, value)}
            onMouseEnter={(e) => handleMove(e, value)}
            aria-label={label}
            className={cn(
              'icon-btn inline-flex min-h-6 min-w-6 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [@media(pointer:coarse)]:h-12 [@media(pointer:coarse)]:w-12',
              isOverlay ? 'p-0' : 'p-0.5',
              filled || half
                ? 'text-primary'
                : isOverlay
                  ? 'text-white/80 hover:text-white'
                  : 'text-on-surface-variant hover:text-primary/70',
            )}
          >
            <Icon
              name={icon}
              size={isOverlay ? 14 : 16}
            />
          </button>
        );
      })}
    </span>
  );
}
