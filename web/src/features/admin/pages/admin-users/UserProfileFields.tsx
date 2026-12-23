import { Input } from '../../../../components/ui/kit/Input.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../../components/ui/select.js';
import type { User } from '../../../../types';
import { TRANSCODE_FORMATS, type UserRole } from './userForms.js';

const labelClass = 'block text-sm font-medium text-on-surface-variant';
const fieldClass = 'space-y-1';

interface FieldChange<T> {
  idPrefix: 'user' | 'edit';
  disabled?: boolean;
  onChange: (patch: Partial<T>) => void;
}

export function UserIdentityFields({ idPrefix, disabled, name, surname, email, onChange }: FieldChange<{ name: string; surname: string; email: string }> & { name: string; surname: string; email: string }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className={fieldClass}>
          <label htmlFor={`${idPrefix}-name`} className={labelClass}>Name</label>
          <Input
            id={`${idPrefix}-name`}
            placeholder="Name"
            value={name}
            disabled={disabled}
            onChange={(e) => onChange({ name: e.target.value })}
          />
        </div>
        <div className={fieldClass}>
          <label htmlFor={`${idPrefix}-surname`} className={labelClass}>Surname</label>
          <Input
            id={`${idPrefix}-surname`}
            placeholder="Surname"
            value={surname}
            disabled={disabled}
            onChange={(e) => onChange({ surname: e.target.value })}
          />
        </div>
      </div>
      <div className={fieldClass}>
        <label htmlFor={`${idPrefix}-email`} className={labelClass}>Email</label>
        <Input
          id={`${idPrefix}-email`}
          type="email"
          placeholder="Email"
          value={email}
          disabled={disabled}
          onChange={(e) => onChange({ email: e.target.value })}
        />
      </div>
    </>
  );
}

export function RoleSelectField({ id, value, disabled, onChange }: { id: string; value: UserRole; disabled?: boolean; onChange: (role: UserRole) => void }) {
  return (
    <div className={fieldClass}>
      <label htmlFor={id} className={labelClass}>Role</label>
      <Select value={value} onValueChange={(v) => onChange(v as UserRole)} disabled={disabled}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="user">User</SelectItem>
          <SelectItem value="administrator">Administrator</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

export function UserTranscodingFields({ idPrefix, disabled, transcodeFormat, maxBitrateKbps, onChange }: FieldChange<{ transcodeFormat: User['transcodeFormat'] | ''; maxBitrateKbps: string }> & { transcodeFormat: User['transcodeFormat'] | ''; maxBitrateKbps: string }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className={fieldClass}>
        <label htmlFor={`${idPrefix}-format`} className={labelClass}>Transcode format</label>
        {/* Radix Select items can't carry an empty value, so "Original
           format" rides the '__original' sentinel and maps to ''. */}
        <Select
          value={transcodeFormat || '__original'}
          disabled={disabled}
          onValueChange={(value) => onChange({ transcodeFormat: (value === '__original' ? '' : value) as User['transcodeFormat'] | '' })}
        >
          <SelectTrigger id={`${idPrefix}-format`} aria-label="Transcode format" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__original">Original format</SelectItem>
            {TRANSCODE_FORMATS.map((f) => (
              <SelectItem key={f} value={f}>
                {f.toUpperCase()}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className={fieldClass}>
        <label htmlFor={`${idPrefix}-bitrate`} className={labelClass}>Max bitrate</label>
        <Input
          id={`${idPrefix}-bitrate`}
          type="number"
          min={64}
          max={320}
          step={1}
          placeholder="Max bitrate (kbps) — optional"
          value={maxBitrateKbps}
          disabled={disabled}
          onChange={(e) => onChange({ maxBitrateKbps: e.target.value })}
        />
      </div>
    </div>
  );
}
