import { Switch as AriaSwitch } from 'react-aria-components';
import { cn } from '@/utils/cn';
import './Switch.css';

export type SwitchProps = {
  label: string;
  isSelected: boolean;
  onChange: (value: boolean) => void;
  description?: string;
  isDisabled?: boolean;
  className?: string;
}

export function Switch({ label, isSelected, onChange, description, isDisabled, className }: SwitchProps) {
  return (
    <AriaSwitch className={cn('kit-switch', className)} isSelected={isSelected} onChange={onChange} isDisabled={isDisabled}>
      <span className="kit-switch__track" aria-hidden="true"><span className="kit-switch__thumb" /></span>
      <span className="kit-switch__text">
        <span className="kit-switch__label">{label}</span>
        {description ? <span className="kit-switch__description">{description}</span> : null}
      </span>
    </AriaSwitch>
  );
}
