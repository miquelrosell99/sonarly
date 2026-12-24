import type { InputHTMLAttributes, Ref, TextareaHTMLAttributes } from 'react';
import {
  Input, Label, TextArea, TextField as AriaTextField,
} from 'react-aria-components';
import { cn } from '@/utils/cn';
import './TextField.css';

type BaseFieldProps = {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  description?: string;
  errorMessage?: string;
  placeholder?: string;
  variant?: 'underline' | 'boxed';
  className?: string;
  'aria-label'?: string;
}

export type TextFieldProps = BaseFieldProps & {
  type?: InputHTMLAttributes<HTMLInputElement>['type'];
  name?: string;
  autoComplete?: string;
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'];
  spellCheck?: boolean;
  autoCapitalize?: string;
  isDisabled?: boolean;
  isRequired?: boolean;
  autoFocus?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  onSubmit?: () => void;
};

export function TextField({
  label, value, onChange, description, errorMessage, placeholder, variant = 'underline',
  className, type = 'text', name, autoComplete, inputMode, spellCheck, autoCapitalize, isDisabled, isRequired, autoFocus, inputRef, onSubmit, ...rest
}: TextFieldProps) {
  return (
    <AriaTextField
      className={cn('kit-field', variant === 'boxed' && 'kit-field--boxed', className)}
      value={value}
      onChange={onChange}
      isDisabled={isDisabled}
      isRequired={isRequired}
      isInvalid={Boolean(errorMessage)}
      aria-label={rest['aria-label']}
      name={name}
      autoComplete={autoComplete}
    >
      {label ? <Label className="kit-field__label">{label}</Label> : null}
      <Input
        ref={inputRef}
        onKeyDown={onSubmit ? (e) => { if (e.key === 'Enter') { e.preventDefault(); onSubmit(); } } : undefined}
        className="kit-field__input"
        type={type}
        placeholder={placeholder}
        inputMode={inputMode}
        spellCheck={spellCheck}
        autoCapitalize={autoCapitalize}
        autoFocus={autoFocus}
        aria-invalid={errorMessage ? true : undefined}
      />
      {description ? <span className="kit-field__description">{description}</span> : null}
      {errorMessage ? <span className="kit-field__error" role="alert">{errorMessage}</span> : null}
    </AriaTextField>
  );
}

export type TextAreaFieldProps = BaseFieldProps & {
  rows?: number;
  name?: string;
  isDisabled?: boolean;
}

export function TextAreaField({ label, value, onChange, description, errorMessage, placeholder, rows = 4, variant = 'underline', className, name, isDisabled }: TextAreaFieldProps) {
  const nativeProps: TextareaHTMLAttributes<HTMLTextAreaElement> = { rows, placeholder, name };
  return (
    <AriaTextField
      className={cn('kit-field', variant === 'boxed' && 'kit-field--boxed', className)}
      value={value}
      onChange={onChange}
      isDisabled={isDisabled}
      isInvalid={Boolean(errorMessage)}
      aria-label={label ?? undefined}
    >
      {label ? <Label className="kit-field__label">{label}</Label> : null}
      <TextArea className="kit-field__input kit-field__textarea" {...nativeProps} />
      {description ? <span className="kit-field__description">{description}</span> : null}
      {errorMessage ? <span className="kit-field__error" role="alert">{errorMessage}</span> : null}
    </AriaTextField>
  );
}
