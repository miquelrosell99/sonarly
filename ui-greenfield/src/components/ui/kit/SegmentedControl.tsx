import { Label, Radio, RadioGroup } from 'react-aria-components';
import { Icon, type IconName } from './Icon';
import { cn } from '@/utils/cn';
import './SegmentedControl.css';

export type SegmentOption = {
  id: string;
  label?: string;
  icon?: IconName;
  'aria-label'?: string;
}

export type SegmentedControlProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly SegmentOption[];
  hideLabel?: boolean;
  className?: string;
}

export function SegmentedControl({ label, value, onChange, options, hideLabel = true, className }: SegmentedControlProps) {
  return (
    <RadioGroup
      className={cn('kit-segmented', className)}
      aria-label={hideLabel ? label : undefined}
      value={value}
      onChange={onChange}
    >
      {hideLabel ? null : <Label className="kit-segmented__label">{label}</Label>}
      <span className="kit-segmented__track">
        {options.map((option) => (
          <Radio key={option.id} value={option.id} className="kit-segmented__item" aria-label={option['aria-label'] ?? option.label}>
            <span className="kit-segmented__content">
              {option.icon ? <Icon name={option.icon} size={16} /> : null}
              {option.label ? <span>{option.label}</span> : null}
            </span>
          </Radio>
        ))}
      </span>
    </RadioGroup>
  );
}
