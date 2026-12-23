import { Button } from '../../../../components/ui/kit/Button.js';
import { Input } from '../../../../components/ui/kit/Input.js';
import { Checkbox } from '../../../../components/ui/kit/Checkbox.js';
import { Dialog } from '../../../../components/ui/kit/Dialog.js';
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
      <Button variant="ghost" onPress={onClose} isDisabled={saving}>
        Cancel
      </Button>
      <Button onPress={onSave} isDisabled={saving}>
        Save Changes
      </Button>
    </div>
  );

  return (
    <Dialog
      
      
      title={editingUser ? `Edit ${editingUser.username}` : 'Edit User'}
      footer={footer} isOpen={!!editingUser} onOpenChange={(nextOpen) => { if (!nextOpen) { (onClose)(); } }} >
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
            isSelected={editForm.hideExplicit}
            onChange={(checked) => onChange((prev) => ({ ...prev, hideExplicit: checked }))}
          />
          <Checkbox
            label="Blur titles"
            isSelected={editForm.blurExplicitTitles}
            onChange={(checked) => onChange((prev) => ({ ...prev, blurExplicitTitles: checked }))}
          />
          <Checkbox
            label="Blur covers"
            isSelected={editForm.blurExplicitCovers}
            onChange={(checked) => onChange((prev) => ({ ...prev, blurExplicitCovers: checked }))}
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
    </Dialog>
  );
}
