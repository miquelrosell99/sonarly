import type { ReactNode } from 'react';
import { Autocomplete as AriaAutocomplete, ListBox, ListBoxItem } from 'react-aria-components';
import { cn } from '@/utils/cn';
import './Popover.css';

export type CollectionItem = { id: string; label: string; textValue?: string; description?: string; trailing?: ReactNode };

export function Autocomplete({ children, filter }: { children: ReactNode; filter: (textValue: string, inputValue?: string) => boolean }) {
  return <AriaAutocomplete filter={filter}>{children}</AriaAutocomplete>;
}

export type OptionListProps = {
  label: string;
  items: readonly CollectionItem[];
  onAction: (id: string) => void;
  emptyMessage?: string;
  className?: string;
};

export function OptionList({ label, items, onAction, emptyMessage, className }: OptionListProps) {
  return (
    <div className={cn('kit-option-list-wrap', className)}>
      <ListBox
        className="kit-listbox"
        aria-label={label}
        items={items as CollectionItem[]}
        onAction={(key) => onAction(String(key))}
        renderEmptyState={() => emptyMessage ? <div className="kit-option-list__empty">{emptyMessage}</div> : null}
      >
        {(item) => (
          <ListBoxItem id={item.id} textValue={item.textValue ?? item.label} className="kit-option-list__item">
            <span className="kit-option-list__text">
              <span className="kit-option-list__label">{item.label}</span>
              {item.description ? <span className="kit-option-list__meta">{item.description}</span> : null}
            </span>
          </ListBoxItem>
        )}
      </ListBox>
    </div>
  );
}
