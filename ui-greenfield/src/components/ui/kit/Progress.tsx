import { ProgressBar } from 'react-aria-components';
import './Progress.css';

export type ProgressProps = {
  label: string;
  value?: number;
  maxValue?: number;
}

export function Progress({ label, value, maxValue = 100 }: ProgressProps) {
  const isIndeterminate = value === undefined;
  const pct = isIndeterminate ? 0.3 : Math.min(1, Math.max(0, value / (maxValue || 1)));
  return (
    <ProgressBar className="kit-progress" aria-label={label} value={isIndeterminate ? undefined : value} maxValue={maxValue} isIndeterminate={isIndeterminate}>
      <span className="kit-progress__track" aria-hidden="true">
        <span
          className="kit-progress__bar"
          data-indeterminate={isIndeterminate || undefined}
          style={{ transform: `scaleX(${pct})` }}
        />
      </span>
    </ProgressBar>
  );
}
