import type { ReactNode } from 'react';
import {
  CheckboxField as RACCheckboxField,
  CheckboxButton as RACCheckboxButton,
} from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { Icon } from './Icon.js';
import { FieldDescription } from './Field.js';

export interface CheckboxProps {
  isSelected?: boolean;
  onChange?: (isSelected: boolean) => void;
  isIndeterminate?: boolean;
  isDisabled?: boolean;
  label?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  id?: string;
  'aria-label'?: string;
}

export function Checkbox({
  isSelected,
  onChange,
  isIndeterminate = false,
  isDisabled = false,
  label,
  description,
  children,
  className,
  id,
  'aria-label': ariaLabel,
}: CheckboxProps) {
  return (
    <RACCheckboxField
      isSelected={isSelected}
      onChange={onChange}
      isIndeterminate={isIndeterminate}
      isDisabled={isDisabled}
      id={id}
      aria-label={ariaLabel}
      className="flex flex-col gap-1"
    >
      <RACCheckboxButton
        className={cn(
          'hit-area group inline-flex cursor-pointer items-center gap-2.5 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-60',
          className,
        )}
      >
        {({ isSelected: selected, isIndeterminate: indeterminate }) => (
          <>
            <span className="grid h-5 w-5 shrink-0 place-content-center rounded-popover border border-outline bg-surface text-primary-foreground group-data-[selected]:border-primary group-data-[selected]:bg-primary group-data-[indeterminate]:border-primary group-data-[indeterminate]:bg-primary">
              {indeterminate ? (
                <Icon name="minus" size={14} />
              ) : selected ? (
                <Icon name="check" size={14} />
              ) : null}
            </span>
            {(label ?? children) != null && (
              <span className="text-sm font-medium text-on-surface">{label ?? children}</span>
            )}
          </>
        )}
      </RACCheckboxButton>
      {description && <FieldDescription>{description}</FieldDescription>}
    </RACCheckboxField>
  );
}
