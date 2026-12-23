import type { ReactNode } from 'react';
import {
  Select as RACSelect,
  SelectValue,
  ListBox,
  ListBoxItem,
  Label as RACLabel,
} from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { Button } from './Button.js';
import { Icon } from './Icon.js';
import { Popover } from './Popover.js';
import { FieldError } from './Field.js';

export interface SelectOption {
  value: string;
  label: ReactNode;
  textValue?: string;
  isDisabled?: boolean;
}

export interface SelectProps {
  options: SelectOption[];
  selectedKey?: string | null;
  onSelectionChange?: (key: string) => void;
  label?: ReactNode;
  placeholder?: string;
  isDisabled?: boolean;
  isInvalid?: boolean;
  errorMessage?: string;
  id?: string;
  name?: string;
  className?: string;
  wrapperClassName?: string;
  'aria-label'?: string;
}

export function Select({
  options,
  selectedKey,
  onSelectionChange,
  label,
  placeholder,
  isDisabled = false,
  isInvalid = false,
  errorMessage,
  id,
  name,
  className,
  wrapperClassName,
  'aria-label': ariaLabel,
}: SelectProps) {
  return (
    <RACSelect
      selectedKey={selectedKey ?? null}
      onSelectionChange={(key) => {
        if (key != null) onSelectionChange?.(String(key));
      }}
      isDisabled={isDisabled}
      isInvalid={isInvalid}
      placeholder={placeholder}
      aria-label={ariaLabel}
      name={name}
      className={cn('flex flex-col gap-1.5', wrapperClassName)}
    >
      {label != null && <RACLabel className="text-sm font-medium text-on-surface">{label}</RACLabel>}
      <Button
        id={id}
        className={cn(
          'flex h-10 w-full items-center justify-between gap-2 whitespace-nowrap rounded-input border border-input bg-surface px-3 text-sm font-normal text-foreground transition hover:bg-surface-container-high data-[focus-visible]:ring-2 data-[focus-visible]:ring-ring data-[focus-visible]:ring-offset-1 data-[disabled]:opacity-50',
          className,
        )}
      >
        <span className="min-w-0 flex-1 truncate text-left">
          <SelectValue />
        </span>
        <Icon name="chevron-down" size={16} className="shrink-0 text-on-surface-variant" />
      </Button>
      <Popover
        offset={4}
        className="w-[var(--trigger-width)] min-w-40 rounded-popover bg-popover text-popover-foreground shadow-popover"
      >
        <ListBox
          items={options}
          aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
          className="max-h-60 overflow-y-auto p-1 outline-none"
          renderEmptyState={() => (
            <div className="px-3 py-2 text-sm text-on-surface-variant">No options</div>
          )}
        >
          {(opt: SelectOption) => (
            <ListBoxItem
              id={opt.value}
              textValue={opt.textValue ?? (typeof opt.label === 'string' ? opt.label : opt.value)}
              isDisabled={opt.isDisabled}
              className="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-item px-2.5 py-1.5 text-sm text-on-surface outline-none data-[focused]:bg-surface-container-high data-[selected]:text-primary data-[disabled]:opacity-50"
            >
              {({ isSelected }) => (
                <>
                  <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                  {isSelected && <Icon name="check" size={14} className="shrink-0 text-primary" />}
                </>
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
      {isInvalid && errorMessage && <FieldError>{errorMessage}</FieldError>}
    </RACSelect>
  );
}
