import { cn } from '../../../lib/cn.js';
import { ICONS, type IconName } from './icons.js';

export type { IconName };

export interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  title?: string;
}

export function Icon({ name, size = 24, className, title }: IconProps) {
  const LucideComp = ICONS[name];
  const filled = name === 'heart' || name === 'star';
  return (
    <LucideComp
      size={size}
      fill={filled ? 'currentColor' : 'none'}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      role={title ? 'img' : undefined}
      className={cn('inline-block shrink-0', className)}
    />
  );
}
