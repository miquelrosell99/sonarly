import type { ReactNode } from 'react';
import {
  SwitchField as RACSwitchField,
  SwitchButton as RACSwitchButton,
} from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { FieldDescription } from './Field.js';

export interface SwitchProps {
  isSelected?: boolean;
  onChange?: (isSelected: boolean) => void;
  isDisabled?: boolean;
  label?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  id?: string;
  'aria-label'?: string;
}

export function Switch({
  isSelected,
  onChange,
  isDisabled = false,
  label,
  description,
  children,
  className,
  id,
  'aria-label': ariaLabel,
}: SwitchProps) {
  return (
    <RACSwitchField
      isSelected={isSelected}
      onChange={onChange}
      isDisabled={isDisabled}
      id={id}
      aria-label={ariaLabel}
      className="flex flex-col gap-1"
    >
      <RACSwitchButton
        className={cn(
          'hit-area group inline-flex cursor-pointer items-center gap-3 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-60',
          className,
        )}
      >
        {({ isSelected: selected }) => (
          <>
            <span
              className={cn(
                'inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors group-data-[selected]:bg-primary',
                selected ? 'bg-primary' : 'bg-input',
              )}
            >
              <span
                className={cn(
                  'h-4 w-4 rounded-full bg-background transition-transform',
                  selected && 'translate-x-4',
                )}
              />
            </span>
            {(label ?? children) != null && (
              <span className="text-sm font-medium text-on-surface">{label ?? children}</span>
            )}
          </>
        )}
      </RACSwitchButton>
      {description && <FieldDescription>{description}</FieldDescription>}
    </RACSwitchField>
  );
}
