import { Button } from '../../../../components/ui/kit/Button.js';
import { Input } from '../../../../components/ui/kit/Input.js';
import { Dialog } from '../../../../components/ui/kit/Dialog.js';
import { type CreateForm } from './userForms.js';
import { StorageQuotaField } from './StorageQuotaField.js';
import { RoleSelectField, UserIdentityFields, UserTranscodingFields } from './UserProfileFields.js';

interface CreateUserModalProps {
  open: boolean;
  form: CreateForm;
  creating: boolean;
  error: string | null;
  onClose: () => void;
  onChange: (patch: Partial<CreateForm>) => void;
  onCreate: () => void;
}

export function CreateUserModal({ open, form, creating, error, onClose, onChange, onCreate }: CreateUserModalProps) {
  const footer = (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" onPress={onClose} isDisabled={creating}>
        Cancel
      </Button>
      <Button onPress={onCreate} isDisabled={creating || !form.username.trim() || !form.password}>
        Create User
      </Button>
    </div>
  );

  return (
    <Dialog   title="Add User" footer={footer} isOpen={open} onOpenChange={(nextOpen) => { if (!nextOpen) { (onClose)(); } }} >
      <div className="space-y-4">
        {error && <p className="text-sm text-error" role="alert">{error}</p>}
        <div className="space-y-1">
          <label htmlFor="user-username" className="block text-sm font-medium text-on-surface-variant">Username</label>
          <Input
            id="user-username"
            placeholder="Username"
            value={form.username}
            onChange={(e) => onChange({ username: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="user-password" className="block text-sm font-medium text-on-surface-variant">Password</label>
          <Input
            id="user-password"
            placeholder="Password"
            type="password"
            value={form.password}
            onChange={(e) => onChange({ password: e.target.value })}
          />
        </div>
        <UserIdentityFields
          idPrefix="user"
          name={form.name}
          surname={form.surname}
          email={form.email}
          disabled={creating}
          onChange={onChange}
        />
        <RoleSelectField
          id="user-role"
          value={form.role}
          onChange={(role) => onChange({ role })}
        />
        <UserTranscodingFields
          idPrefix="user"
          transcodeFormat={form.transcodeFormat}
          maxBitrateKbps={form.maxBitrateKbps}
          disabled={creating}
          onChange={onChange}
        />
        <StorageQuotaField
          id="user-storage-quota"
          value={form.storageQuotaGb}
          onChange={(v) => onChange({ storageQuotaGb: v })}
          disabled={creating}
        />
      </div>
    </Dialog>
  );
}
