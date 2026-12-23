import { cn } from '../../../lib/cn.js';
import { Input } from '../../../components/ui/kit/Input.js';
import { SuggestionField, type AutocompleteField } from './SuggestionField.js';

export function TagInput({
  id,
  value,
  onChange,
  type,
  autocomplete,
  placeholder,
  disabled,
  locked,
  hint,
  className,
  'aria-label': ariaLabel,
}: {
  'aria-label'?: string;
  id?: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'number';
  autocomplete?: AutocompleteField;
  placeholder?: string;
  disabled?: boolean;
  locked?: boolean;
  hint?: string;
  className?: string;
}) {
  const lockedClass = locked ? 'border-transparent bg-transparent text-on-surface cursor-default' : '';
  const input = autocomplete ? (
    <SuggestionField
      id={id}
      field={autocomplete}
      value={value}
      onChangeValue={onChange}
      placeholder={placeholder}
      isDisabled={disabled}
      aria-label={ariaLabel}
      inputClassName={cn('w-full', lockedClass)}
    />
  ) : (
    <Input
      id={id}
      aria-label={ariaLabel}
      type={type ?? 'text'}
      variant="boxed"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      className={cn(lockedClass, className)}
    />
  );

  if (!hint) return input;
  return (
    <div className="space-y-1">
      {input}
      <p className="text-xs text-on-surface-variant">{hint}</p>
    </div>
  );
}
