import { Input } from '../../../../components/ui/kit/Input.js';
import { estimateQuotaSongs, parseStorageQuota } from './userForms.js';

interface StorageQuotaFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function StorageQuotaField({ id, value, onChange, disabled }: StorageQuotaFieldProps) {
  const parsed = parseStorageQuota(value);
  const gb = parsed ?? 0;
  const hint = parsed === undefined
    ? 'Enter a non-negative number (0 = disabled)'
    : gb > 0
      ? `≈ ${estimateQuotaSongs(gb).toLocaleString('en-US')} songs at 320 kbps MP3`
      : 'Disabled (0 = no quota limit)';

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-on-surface-variant">
        Personal library quota (GB)
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          id={id}
          type="number"
          min={0}
          step="any"
          placeholder="0"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="max-w-32"
        />
        <p
          className="text-xs text-on-surface-variant"
          title="320 kbps MP3, ~4 min/track (9.6 MB); 1 GB = 10^9 B"
        >
          {hint}
        </p>
      </div>
    </div>
  );
}
