import { useContext, useEffect, useRef, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import {
  ComboBox as RACComboBox,
  Input as RACInput,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  Header,
  Label as RACLabel,
  useFilter,
  ComboBoxStateContext,
} from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { Button } from './Button.js';
import { Icon } from './Icon.js';
import { Popover } from './Popover.js';
import { FieldError } from './Field.js';

export interface ComboBoxOption {
  value: string;
  label: ReactNode;
  textValue: string;
  description?: ReactNode;
}

export interface ComboBoxSection {
  id: string;
  title?: ReactNode;
  items: ComboBoxOption[];
}

export interface ComboBoxProps {
  inputValue: string;
  onInputChange: (value: string) => void;
  options?: ComboBoxOption[];
  sections?: ComboBoxSection[];
  selectedKey?: string | null;
  onSelectionChange?: (key: string | null) => void;
  onCustomValueCommit?: (value: string) => void;
  onInputKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  placeholder?: string;
  label?: ReactNode;
  isDisabled?: boolean;
  isInvalid?: boolean;
  errorMessage?: string;
  isPending?: boolean;
  emptyMessage?: ReactNode;
  allowsCustomValue?: boolean;
  shouldFilter?: boolean;
  menuTrigger?: 'input' | 'focus' | 'manual';
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideToggle?: boolean;
  className?: string;
  inputClassName?: string;
  wrapperClassName?: string;
  id?: string;
  autoFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  'aria-label'?: string;
}

export function ComboBox({
  inputValue,
  onInputChange,
  options = [],
  sections,
  selectedKey = null,
  onSelectionChange,
  onCustomValueCommit,
  onInputKeyDown,
  placeholder,
  label,
  isDisabled = false,
  isInvalid = false,
  errorMessage,
  isPending = false,
  emptyMessage,
  allowsCustomValue = false,
  shouldFilter = false,
  menuTrigger = 'input',
  isOpen: isOpenProp,
  onOpenChange: onOpenChangeProp,
  hideToggle = false,
  className,
  inputClassName,
  wrapperClassName,
  id,
  autoFocus,
  onFocus,
  onBlur,
  inputRef,
  'aria-label': ariaLabel,
}: ComboBoxProps) {
  const { contains } = useFilter({ sensitivity: 'base' });
  const internalInputRef = useRef<HTMLInputElement | null>(null);

  const visibleOptions = shouldFilter ? options.filter((o) => contains(o.textValue, inputValue)) : options;
  const visibleSections = sections?.map((sec) => ({
    ...sec,
    items: shouldFilter ? sec.items.filter((o) => contains(o.textValue, inputValue)) : sec.items,
  }));
  const visibleFlat = visibleSections ? visibleSections.flatMap((sec) => sec.items) : visibleOptions;
  const hasItems = visibleFlat.length > 0;

  const renderItem = (opt: ComboBoxOption) => (
    <ListBoxItem
      key={opt.value}
      id={opt.value}
      textValue={opt.textValue}
      className="flex min-h-9 cursor-pointer flex-col justify-center rounded-item px-2.5 py-1.5 text-sm text-on-surface outline-none data-[focused]:bg-surface-container-high data-[selected]:bg-surface-container-high data-[disabled]:opacity-50"
    >
      <span className="truncate">{opt.label}</span>
      {opt.description && <span className="truncate text-xs text-on-surface-variant">{opt.description}</span>}
    </ListBoxItem>
  );

  const handleKeyDownCapture = (e: KeyboardEvent<HTMLInputElement>) => {
    onInputKeyDown?.(e);
    if (e.defaultPrevented) {
      e.stopPropagation();
      return;
    }
    // Custom Enter commit runs in capture before RAC useComboBox prevents default
    // for closed-menu / custom-value Enter. When an option is highlighted
    // (aria-activedescendant set), let RAC select that option normally.
    if (e.key === 'Enter' && onCustomValueCommit) {
      const trimmed = inputValue.trim();
      const activeDescendant = e.currentTarget.getAttribute('aria-activedescendant');
      if (trimmed && (!activeDescendant || activeDescendant === '')) {
        e.preventDefault();
        e.stopPropagation();
        onOpenChangeProp?.(false);
        onCustomValueCommit(trimmed);
      }
    }
  };

  const setInputRef = (el: HTMLInputElement | null) => {
    internalInputRef.current = el;
    if (typeof inputRef === 'function') inputRef(el);
    else if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = el;
  };

  return (
    <RACComboBox
      items={visibleFlat}
      inputValue={inputValue}
      onInputChange={onInputChange}
      selectedKey={selectedKey}
      onSelectionChange={(key) => onSelectionChange?.(key == null ? null : String(key))}
      onOpenChange={onOpenChangeProp}
      allowsCustomValue={allowsCustomValue}
      isDisabled={isDisabled}
      isInvalid={isInvalid}
      aria-label={ariaLabel}
      menuTrigger={menuTrigger}
      allowsEmptyCollection
      defaultFilter={() => true}
      className={cn('relative flex flex-col gap-1', className)}
    >
      <ComboBoxOpenSync isOpenProp={isOpenProp} hasItems={hasItems} />
      {label != null && <RACLabel className="text-sm font-medium text-on-surface">{label}</RACLabel>}
      <div className={cn('flex items-center gap-1', wrapperClassName)}>
        <RACInput
          ref={setInputRef}
          id={id}
          aria-label={label == null ? ariaLabel : undefined}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onKeyDownCapture={handleKeyDownCapture}
          onFocus={onFocus}
          onBlur={onBlur}
          className={cn(
            'flex h-10 w-full min-w-0 flex-1 rounded-input border border-input bg-surface px-3 text-sm text-foreground placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/40 disabled:opacity-50',
            inputClassName,
          )}
        />
        {hideToggle ? (
          isPending && <Icon name="loading" size={16} className="shrink-0 animate-spin motion-reduce:animate-none" />
        ) : (
          <Button
            size="icon"
            variant="ghost"
            aria-label="Show suggestions"
            className="h-8 w-8 shrink-0 rounded-item"
            isDisabled={isDisabled}
          >
            <Icon name={isPending ? 'loading' : 'chevron-down'} size={16} className={isPending ? 'animate-spin motion-reduce:animate-none' : ''} />
          </Button>
        )}
      </div>
      <Popover
        placement="bottom start"
        offset={4}
        isNonModal
        className="w-[var(--trigger-width)] min-w-48 rounded-popover bg-popover text-popover-foreground shadow-popover"
      >
        {hasItems ? (
          <ListBox
            aria-label={ariaLabel ? `${ariaLabel} suggestions` : 'Suggestions'}
            className="max-h-64 overflow-y-auto p-1 outline-none"
          >
            {visibleSections
              ? visibleSections.map((sec) => (
                  <ListBoxSection key={sec.id} id={sec.id}>
                    {sec.title != null && (
                      <Header className="px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                        {sec.title}
                      </Header>
                    )}
                    {sec.items.map(renderItem)}
                  </ListBoxSection>
                ))
              : visibleOptions.map(renderItem)}
          </ListBox>
        ) : (
          <div className="px-3 py-2 text-sm text-on-surface-variant" role="status">
            {isPending ? 'Searching…' : (emptyMessage ?? 'No matches')}
          </div>
        )}
      </Popover>
      {isInvalid && errorMessage && <FieldError>{errorMessage}</FieldError>}
    </RACComboBox>
  );
}

function ComboBoxOpenSync({ isOpenProp, hasItems }: { isOpenProp?: boolean; hasItems: boolean }) {
  const state = useContext(ComboBoxStateContext);
  const prevPropRef = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (!state || isOpenProp === undefined) return;
    const changed = isOpenProp !== prevPropRef.current;
    prevPropRef.current = isOpenProp;
    if (isOpenProp && !state.isOpen && (changed || hasItems)) {
      state.open(null, 'manual');
    } else if (!isOpenProp && state.isOpen && changed) {
      state.setOpen(false);
    }
  }, [isOpenProp, hasItems, state, state?.isOpen]);
  return null;
}
