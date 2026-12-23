import type { User } from '../../../types';
import { Dialog } from '../../../components/ui/kit/Dialog.js';
import { ProfileForm } from './ProfileForm.js';

interface ProfileModalProps {
  user: User;
  onUserChange: (user: User) => void;
  onClose: () => void;
}

export function ProfileModal({ user, onUserChange, onClose }: ProfileModalProps) {
  return (
    <Dialog   title="Profile" className="max-w-md" isOpen={true} onOpenChange={(nextOpen) => { if (!nextOpen) { (onClose)(); } }} >
      <ProfileForm user={user} onUserChange={onUserChange} />
    </Dialog>
  );
}
