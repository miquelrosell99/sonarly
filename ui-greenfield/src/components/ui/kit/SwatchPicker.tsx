import { Label, Radio, RadioGroup } from 'react-aria-components';
import './SwatchPicker.css';

export type SwatchOption = { id: string; name: string };

export type SwatchPickerProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly SwatchOption[];
};

export function SwatchPicker({ label, value, onChange, options }: SwatchPickerProps) {
  const selectedName = options.find((o) => o.id === value)?.name ?? options[0]?.name ?? '';
  return (
    <div className="kit-swatch-field">
      <RadioGroup className="kit-swatch-group" aria-label={label} value={value} onChange={onChange}>
        <Label className="kit-sr-only">{label}</Label>
        <span className="kit-swatch-row">
          {options.map((option) => (
            <Radio key={option.id} value={option.id} className="kit-swatch-radio" aria-label={option.name}>
              <span
                className="kit-swatch"
                style={{ backgroundColor: `var(--accent-swatch-${option.id})` }}
                aria-hidden="true"
              />
            </Radio>
          ))}
        </span>
      </RadioGroup>
      <p className="kit-swatch-field__selected">{selectedName}</p>
    </div>
  );
}
