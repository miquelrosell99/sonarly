import { Button as AriaButton, Label, ListBox, ListBoxItem, Select as AriaSelect, SelectValue } from 'react-aria-components';
import { Icon } from './Icon';
import { Popover } from './Popover';
import { cn } from '@/lib/cn';
import './Select.css';

export type SelectOption = { id: string; label: string }

export type SelectProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  className?: string;
  placeholder?: string;
}

export function Select({ label, value, onChange, options, className, placeholder }: SelectProps) {
  return (
    <AriaSelect
      className={cn('kit-select', className)}
      selectedKey={value || null}
      onSelectionChange={(key) => { if (key !== null) onChange(String(key)); }}
    >
      <Label className="kit-select__label">{label}</Label>
      <AriaButton className="kit-select__trigger">
        <SelectValue className="kit-select__value" />
        <Icon name="chevronDown" size={16} />
      </AriaButton>
      <Popover>
        <ListBox className="kit-listbox" items={options}>
          {(item) => (
            <ListBoxItem id={item.id} textValue={item.label}>
              {({ isSelected }) => (
                <>
                  <span>{item.label}</span>
                  {isSelected ? <Icon name="check" size={16} /> : null}
                </>
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
      {placeholder ? <span className="kit-sr-only">{placeholder}</span> : null}
    </AriaSelect>
  );
}
