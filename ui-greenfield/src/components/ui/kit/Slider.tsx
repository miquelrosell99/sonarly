import { Label, Slider as AriaSlider, SliderFill, SliderOutput, SliderThumb, SliderTrack } from 'react-aria-components';
import { cn } from '@/lib/cn';
import './Slider.css';

export type SliderProps = {
  label: string;
  value: number;
  onChange: (value: number) => void;
  minValue?: number;
  maxValue?: number;
  step?: number;
  formatValue?: (value: number) => string;
  showLabel?: boolean;
  compact?: boolean;
  className?: string;
  isDisabled?: boolean;
}

export function Slider({
  label, value, onChange, minValue = 0, maxValue = 100, step = 1, formatValue, showLabel = true, compact = false, className, isDisabled,
}: SliderProps) {
  return (
    <AriaSlider
      className={cn('kit-slider', compact && 'kit-slider--compact', className)}
      aria-label={!showLabel ? label : undefined}
      value={value}
      onChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
      minValue={minValue}
      maxValue={maxValue}
      step={step}
      isDisabled={isDisabled}
      formatOptions={{ maximumFractionDigits: 0 }}
    >
      {showLabel ? (
        <div className="kit-slider__header">
          <Label className="kit-slider__label">{label}</Label>
          <SliderOutput className="kit-slider__output">
            {({ state }) => formatValue ? formatValue(state.values[0] ?? value) : `${state.values[0] ?? value}%`}
          </SliderOutput>
        </div>
      ) : null}
      <SliderTrack className="kit-slider__track">
        <span className="kit-slider__rail" aria-hidden="true">
          <SliderFill className="kit-slider__fill" />
        </span>
        <SliderThumb className="kit-slider__thumb" index={0} />
      </SliderTrack>
    </AriaSlider>
  );
}
