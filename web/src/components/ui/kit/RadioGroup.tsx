import type { ReactNode } from 'react';
import {
  RadioGroup as RACRadioGroup,
  RadioField as RACRadioField,
  RadioButton as RACRadioButton,
  type RadioGroupProps as RACRadioGroupProps,
} from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { FieldDescription } from './Field.js';

export interface RadioGroupProps extends Omit<RACRadioGroupProps, 'className'> {
  className?: string;
}

export function RadioGroup({ className, ...props }: RadioGroupProps) {
  return <RACRadioGroup className={cn('flex flex-col gap-3', className)} {...props} />;
}

export interface RadioFieldProps {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  isDisabled?: boolean;
  className?: string;
}

export function RadioField({ value, label, description, isDisabled, className }: RadioFieldProps) {
  return (
    <RACRadioField value={value} isDisabled={isDisabled} className="flex flex-col gap-1">
      <RACRadioButton
        className={cn(
          'hit-area group inline-flex cursor-pointer items-center gap-2.5 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-60',
          className,
        )}
      >
        {({ isSelected }) => (
          <>
            <span className="grid h-5 w-5 shrink-0 place-content-center rounded-full border border-outline bg-surface group-data-[selected]:border-primary">
              {isSelected && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
            </span>
            <span className="text-sm font-medium text-on-surface">{label}</span>
          </>
        )}
      </RACRadioButton>
      {description && <FieldDescription>{description}</FieldDescription>}
    </RACRadioField>
  );
}
