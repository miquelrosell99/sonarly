import {
  Button as AriaButton, Group, Input, SearchField,
} from 'react-aria-components';
import { Icon } from './Icon';
import { cn } from '@/utils/cn';
import './SearchInput.css';

export type SearchInputProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  shortcutHint?: string;
  className?: string;
  name?: string;
  autoComplete?: string;
  onSubmit?: () => void;
  autoFocus?: boolean;
};

export function SearchInput({
  label, value, onChange, placeholder = 'Search…', shortcutHint, className, name = 'filter-q', autoComplete = 'off', onSubmit, autoFocus = false,
}: SearchInputProps) {
  return (
    <SearchField
      className={cn('kit-search', className)}
      aria-label={label}
      value={value}
      onChange={onChange}
      onSubmit={onSubmit ? () => onSubmit() : undefined}
      name={name}
    >
      <Group className="kit-search__group">
        <span className="kit-search__leading" aria-hidden="true"><Icon name="search" size={18} /></span>
        <Input className="kit-search__input" placeholder={placeholder} autoComplete={autoComplete} autoFocus={autoFocus} />
        {value ? (
          <AriaButton slot="clear" className="kit-search__clear" aria-label={`Clear ${label}`}>
            <Icon name="close" size={16} />
          </AriaButton>
        ) : shortcutHint ? (
          <kbd className="kit-search__kbd" aria-hidden="true">{shortcutHint}</kbd>
        ) : null}
      </Group>
    </SearchField>
  );
}
