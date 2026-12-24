import { Checkbox as AriaCheckbox } from 'react-aria-components';
import { Icon } from './Icon';
import { cn } from '@/utils/cn';
import './Checkbox.css';

export type CheckboxProps = {
  label?: string;
  isSelected?: boolean;
  onChange?: (value: boolean) => void;
  isIndeterminate?: boolean;
  'aria-label'?: string;
  className?: string;
}

export function Checkbox({ label, isSelected, onChange, isIndeterminate, className, ...rest }: CheckboxProps) {
  return (
    <AriaCheckbox
      className={cn('kit-check', !label && 'kit-check--bare', className)}
      isSelected={isSelected}
      isIndeterminate={isIndeterminate}
      onChange={onChange}
      aria-label={label ? undefined : rest['aria-label']}
    >
      <span className="kit-check__box" aria-hidden="true">
        <Icon name={isIndeterminate ? 'close' : 'check'} size={14} />
      </span>
      {label ? <span className="kit-check__label">{label}</span> : null}
    </AriaCheckbox>
  );
}
