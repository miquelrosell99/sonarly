import type { ReactNode } from 'react';
import { ToggleButton as AriaToggleButton, type ToggleButtonProps as AriaToggleButtonProps } from 'react-aria-components';
import { cn } from '@/utils/cn';
import './Button.css';

export type ToggleButtonProps = Omit<AriaToggleButtonProps, 'className' | 'children'> & {
  className?: string;
  children?: ReactNode;
  variant?: 'outline' | 'ghost' | 'default' | 'primary';
  size?: 'sm' | 'md' | 'icon';
}

export function ToggleButton({ className, variant = 'ghost', size = 'md', children, ...props }: ToggleButtonProps) {
  const variantClass = variant === 'primary' ? 'kit-btn--primary' : `kit-btn--${variant}`;
  const sizeClass = size === 'icon' ? 'kit-btn--icon' : size === 'sm' ? 'kit-btn--sm' : 'kit-btn--md';
  return (
    <AriaToggleButton className={cn('kit-btn', variantClass, sizeClass, className)} {...props}>
      {children}
    </AriaToggleButton>
  );
}
