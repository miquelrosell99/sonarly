import { Button } from '../../../../components/ui/button.js';
import { Input } from '../../../../components/ui/input.js';
import { Checkbox } from '../../../../components/ui/checkbox.js';
import { Modal } from '../../../../components/ui/Modal.js';
import type { User } from '../../../../types';
import { type EditForm } from './userForms.js';
import { UserLibrariesSection } from './UserLibrariesSection.js';
import { StorageQuotaField } from './StorageQuotaField.js';
import { RoleSelectField, UserIdentityFields, UserTranscodingFields } from './UserProfileFields.js';

interface EditUserModalProps {
  editingUser: User | null;
  editForm: EditForm;
  saving: boolean;
  error: string | null;
  canDemoteOrDeleteAdmin: boolean;
  selfId: string;
  onClose: () => void;
  onChange: React.Dispatch<React.SetStateAction<EditForm>>;
  onSave: () => void;
}

export function EditUserModal({
  editingUser,
  editForm,
  saving,
  error,
  canDemoteOrDeleteAdmin,
  selfId,
  onClose,
  onChange,
  onSave,
}: EditUserModalProps) {
  const footer = (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" onClick={onClose} disabled={saving}>
        Cancel
      </Button>
      <Button onClick={onSave} disabled={saving}>
        Save Changes
      </Button>
    </div>
  );

  return (
    <Modal
      open={!!editingUser}
      onClose={onClose}
      title={editingUser ? `Edit ${editingUser.username}` : 'Edit User'}
      footer={footer}
    >
      <div className="space-y-4">
        {error && <p className="text-sm text-error" role="alert">{error}</p>}
        <UserIdentityFields
          idPrefix="edit"
          name={editForm.name}
          surname={editForm.surname}
          email={editForm.email}
          disabled={saving}
          onChange={(patch) => onChange((prev) => ({ ...prev, ...patch }))}
        />
        <div className="space-y-1">
          <label htmlFor="edit-password" className="block text-sm font-medium text-on-surface-variant">New password</label>
          <Input
            id="edit-password"
            type="password"
            placeholder="Leave blank to keep current"
            value={editForm.password}
            onChange={(e) => onChange((prev) => ({ ...prev, password: e.target.value }))}
          />
        </div>
        <RoleSelectField
          id="edit-role"
          value={editForm.role}
          onChange={(role) => onChange((prev) => ({ ...prev, role }))}
          disabled={editingUser?.id === selfId || (editingUser?.isAdmin === true && !canDemoteOrDeleteAdmin)}
        />
        <UserTranscodingFields
          idPrefix="edit"
          transcodeFormat={editForm.transcodeFormat}
          maxBitrateKbps={editForm.maxBitrateKbps}
          disabled={saving}
          onChange={(patch) => onChange((prev) => ({ ...prev, ...patch }))}
        />
        <div className="flex flex-wrap items-center gap-4">
          <Checkbox
            label="Hide explicit"
            checked={editForm.hideExplicit}
            onCheckedChange={(checked) => onChange((prev) => ({ ...prev, hideExplicit: checked }))}
          />
          <Checkbox
            label="Blur titles"
            checked={editForm.blurExplicitTitles}
            onCheckedChange={(checked) => onChange((prev) => ({ ...prev, blurExplicitTitles: checked }))}
          />
          <Checkbox
            label="Blur covers"
            checked={editForm.blurExplicitCovers}
            onCheckedChange={(checked) => onChange((prev) => ({ ...prev, blurExplicitCovers: checked }))}
          />
        </div>

        <StorageQuotaField
          id="edit-storage-quota"
          value={editForm.storageQuotaGb}
          onChange={(v) => onChange((prev) => ({ ...prev, storageQuotaGb: v }))}
          disabled={saving}
        />

        {editingUser && <UserLibrariesSection userId={editingUser.id} />}
      </div>
    </Modal>
  );
}
