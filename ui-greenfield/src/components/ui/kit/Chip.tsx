import type { ReactNode } from 'react';
import { ToggleButton } from 'react-aria-components';
import { cn } from '@/utils/cn';
import './Chip.css';

export type ChipProps = {
  children: ReactNode;
  isSelected?: boolean;
  onChange?: (selected: boolean) => void;
  className?: string;
  'aria-label'?: string;
}

export function Chip({ children, isSelected = false, onChange, className, ...rest }: ChipProps) {
  return (
    <ToggleButton
      className={cn('kit-chip', className)}
      isSelected={isSelected}
      onChange={onChange}
      aria-label={rest['aria-label']}
    >
      {children}
    </ToggleButton>
  );
}
